-- ───────────── „Jetzt hier“: aktueller Stand der Gruppe ─────────────
-- Einmal im Supabase SQL-Editor ausführen. Ohne diese Tabelle funktioniert „Jetzt hier“ wie bisher nur live.
create table if not exists public.group_here (
  group_code text primary key check (char_length(group_code) between 6 and 40),
  stand_id text not null check (char_length(stand_id) between 1 and 80),
  by_name text not null default '' check (char_length(by_name) <= 30),
  updated_at timestamptz not null default now()
);
grant select, insert, update on public.group_here to anon, authenticated;
alter table public.group_here enable row level security;
drop policy if exists "hier lesen" on public.group_here;
drop policy if exists "hier anlegen" on public.group_here;
drop policy if exists "hier ändern" on public.group_here;
create policy "hier lesen" on public.group_here for select using (group_code = public.request_group());
create policy "hier anlegen" on public.group_here for insert with check (group_code = public.request_group());
create policy "hier ändern" on public.group_here for update using (group_code = public.request_group()) with check (group_code = public.request_group());
