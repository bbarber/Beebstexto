-- The daily secret word. One row per date; clients may only ever read the row
-- for the current date (enforced by RLS below), so future answers stay hidden
-- even though the anon key ships in the browser bundle.
create table public.secrets (
  id uuid primary key default gen_random_uuid(),
  word text not null,
  secret_date date not null unique,
  created_at timestamptz not null default now()
);

alter table public.secrets enable row level security;

-- Read-only, and only today's row. No insert/update/delete policies: rows are
-- managed by migrations (postgres role bypasses RLS), never by clients.
create policy "Anyone can read today's secret"
  on public.secrets for select
  using (secret_date = current_date);

-- RLS picks the rows; grants allow the operation at all. Select-only for both
-- API roles — no DML grants, matching the policies above.
grant select on public.secrets to anon, authenticated;

-- Belt-and-suspenders: some Supabase default-privilege setups grant DML to the
-- API roles. Revoke explicitly so writes are denied regardless of environment
-- defaults (rows are managed by migrations only).
revoke insert, update, delete on public.secrets from anon, authenticated;

-- service_role (backend/admin key, never shipped to browsers) manages rows in
-- integration tests and any future admin tooling. It bypasses RLS by design
-- but still needs table privileges.
grant select, insert, update, delete on public.secrets to service_role;

insert into public.secrets (word, secret_date) values
  ('lantern', '2026-07-07'),
  ('meadow', '2026-07-08'),
  ('harbor', '2026-07-09'),
  ('velvet', '2026-07-10'),
  ('ember', '2026-07-11'),
  ('orchard', '2026-07-12'),
  ('quiver', '2026-07-13'),
  ('marble', '2026-07-14'),
  ('canyon', '2026-07-15'),
  ('thimble', '2026-07-16');
