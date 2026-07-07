-- userprofiles: app-level, per-user data linked 1:1 to auth.users.
-- Identities live in auth.users (managed by Supabase); this table holds our own
-- columns (nickname) and is auto-populated by a trigger when a user signs up.

create table public.userprofiles (
  id uuid primary key references auth.users (id) on delete cascade,
  -- Bound the length: nickname is user-controlled (via signup metadata and the
  -- update policy below), so cap it to stop storage-abuse / junk values. The
  -- signup trigger clamps to the same limit so it can never violate this.
  nickname text check (nickname is null or char_length(nickname) <= 50),
  created_at timestamptz not null default now()
);

alter table public.userprofiles enable row level security;

-- Users may read/update only their own profile. Inserts are done by the signup
-- trigger below (security definer), so there is no user-facing insert policy.
create policy "Users can read their own profile"
  on public.userprofiles for select
  using (auth.uid() = id);

create policy "Users can update their own profile"
  on public.userprofiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Table privileges. RLS decides *which rows* a role sees; GRANTs decide whether the
-- role may touch the table at all — both are required. PostgREST connects as `anon`
-- / `authenticated`, and tables created by a migration (owner: `postgres`) do NOT
-- inherit DML grants for those roles, so without this every request is "permission
-- denied" *before* RLS is even evaluated.
--
-- This is user-private data, so we grant ONLY `authenticated` (the sole role whose
-- requests can ever satisfy the `auth.uid() = id` policies), and only the operations
-- the policies allow (select + update — inserts come from the signup trigger). We
-- deliberately do NOT grant `anon`: an unauthenticated request should be rejected at
-- the privilege layer, not merely filtered to zero rows by RLS. That's defense in
-- depth — if a future policy is ever mis-written (e.g. `using (true)`), the missing
-- anon grant still keeps the table off the public internet.
grant select, update on public.userprofiles to authenticated;

-- Belt-and-suspenders: some Supabase default-privilege setups grant DML to `anon`.
-- Revoke explicitly so anon is denied regardless of environment defaults.
revoke all on public.userprofiles from anon;

-- Auto-create a profile on signup. Nickname = first initial of first_name +
-- full last_name, stored lowercase (e.g. "John Smith" -> "jsmith"). Robust to
-- missing metadata: trims/normalizes inputs and falls back (last name only ->
-- first initial only -> email local-part) so the nickname is never empty.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  first_name text := nullif(trim(new.raw_user_meta_data ->> 'first_name'), '');
  last_name  text := nullif(trim(new.raw_user_meta_data ->> 'last_name'), '');
  computed   text;
begin
  computed := nullif(
    coalesce(left(first_name, 1), '') || coalesce(last_name, ''),
    ''
  );

  insert into public.userprofiles (id, nickname)
  values (
    new.id,
    -- Clamp to 50 chars to respect the nickname CHECK constraint even when the
    -- source metadata (a very long last_name) or email local-part is oversized.
    left(lower(coalesce(computed, split_part(coalesce(new.email, ''), '@', 1))), 50)
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

-- (Re)create the trigger idempotently so the migration is safe to re-run.
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
