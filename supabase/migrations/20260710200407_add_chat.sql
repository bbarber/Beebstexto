-- Chat: a single global room, gated by a per-user flag.
--
-- userprofiles.can_chat (default false) is the gate: only flagged users may read
-- or write chat_messages. The flag is admin-granted (dashboard / service_role),
-- never self-service.

alter table public.userprofiles
  add column can_chat boolean not null default false;

-- The existing UPDATE grant on userprofiles is table-wide, which would let users
-- flip their own can_chat through the "update their own profile" RLS policy.
-- Narrow it to column-level: authenticated may update ONLY nickname. can_chat
-- changes are then rejected at the privilege layer (before RLS), and only the
-- dashboard/service_role can grant chat access.
revoke update on public.userprofiles from authenticated;
grant update (nickname) on public.userprofiles to authenticated;

-- service_role (backend/admin key, never shipped to browsers) is how chat
-- access is granted: it may read profiles and update the flag.
grant select, update (can_chat) on public.userprofiles to service_role;

-- Helper for policies: does the calling user have chat access? SECURITY DEFINER
-- so the lookup doesn't depend on userprofiles RLS from inside another table's
-- policy; STABLE so the planner can cache it per-statement.
create or replace function public.user_can_chat()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select can_chat from public.userprofiles where id = (select auth.uid())),
    false
  );
$$;

revoke all on function public.user_can_chat() from public;
grant execute on function public.user_can_chat() to authenticated;

-- The messages. nickname is snapshotted at send time by a trigger because
-- userprofiles RLS only lets users read their own profile, so readers could
-- not join to resolve other senders' names.
create table public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  nickname text,
  content text not null check (char_length(content) between 1 and 500),
  created_at timestamptz not null default now()
);

create index chat_messages_created_at_idx on public.chat_messages (created_at desc);

alter table public.chat_messages enable row level security;

-- Both directions of the gate: unflagged users see nothing and can send nothing.
create policy "Chat-enabled users can read messages"
  on public.chat_messages for select
  using (public.user_can_chat());

create policy "Chat-enabled users can send messages as themselves"
  on public.chat_messages for insert
  with check (auth.uid() = user_id and public.user_can_chat());

-- Grants: authenticated only (see create_userprofiles for the rationale — anon
-- must be rejected at the privilege layer, not merely filtered by RLS). No
-- update/delete grant: messages are immutable in v1.
grant select, insert on public.chat_messages to authenticated;
revoke all on public.chat_messages from anon;

-- Moderation surface: service_role may read and remove messages.
grant select, delete on public.chat_messages to service_role;

-- Snapshot the sender's nickname server-side, overwriting anything the client
-- supplied so nicknames can't be spoofed.
create or replace function public.set_chat_message_nickname()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  select nickname into new.nickname
  from public.userprofiles
  where id = new.user_id;
  return new;
end;
$$;

drop trigger if exists set_nickname_on_chat_message on public.chat_messages;
create trigger set_nickname_on_chat_message
  before insert on public.chat_messages
  for each row execute function public.set_chat_message_nickname();

-- Realtime: publish inserts on chat_messages. Realtime (WALRUS) re-checks the
-- SELECT policy per subscriber, so unflagged users receive no events.
alter publication supabase_realtime add table public.chat_messages;
