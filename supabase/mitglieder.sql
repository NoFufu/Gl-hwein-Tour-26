-- ───────────── Mitglieder: wer ist in der Gruppe (auch ohne Bewertung) ─────────────
-- Einmal im Supabase SQL-Editor ausführen. Ohne diese Tabelle zeigt der Tab „Gruppe“ wie bisher nur, wer schon bewertet hat.
-- Jedes Handy trägt sich beim Öffnen der App selbst ein (Geräte-ID aus dem Header "x-member-id").
-- Kann gefahrlos mehrmals ausgeführt werden.
create or replace function public.request_member() returns text
language sql stable as $$
  select coalesce(current_setting('request.headers', true)::json ->> 'x-member-id', '')
$$;
grant execute on function public.request_member() to anon, authenticated;

create table if not exists public.group_members (
  group_code text not null check (char_length(group_code) between 6 and 40),
  member_id text not null check (char_length(member_id) between 1 and 80),
  name text not null default '' check (char_length(name) <= 40),
  joined_at timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  primary key (group_code, member_id)
);
grant select, insert, update, delete on public.group_members to anon, authenticated;
alter table public.group_members enable row level security;
drop policy if exists "mitglieder lesen" on public.group_members;
drop policy if exists "mitglied eintragen" on public.group_members;
drop policy if exists "mitglied ändern" on public.group_members;
drop policy if exists "mitglied löschen" on public.group_members;
create policy "mitglieder lesen" on public.group_members for select using (group_code = public.request_group());
-- Eintragen und Namen ändern: nur sich selbst, oder der Admin (Namen korrigieren).
create policy "mitglied eintragen" on public.group_members for insert
  with check (group_code = public.request_group() and member_id = public.request_member());
create policy "mitglied ändern" on public.group_members for update
  using (group_code = public.request_group() and (member_id = public.request_member() or public.is_admin()))
  with check (group_code = public.request_group());
create policy "mitglied löschen" on public.group_members for delete
  using (group_code = public.request_group() and (member_id = public.request_member() or public.is_admin()));

-- Wer schon bewertet hat, steht sofort in der Liste (mit dem Namen der letzten Bewertung).
insert into public.group_members (group_code, member_id, name, joined_at, last_seen)
select distinct on (r.group_code, r.author_id) r.group_code, r.author_id, left(r.author, 40), r.updated_at, r.updated_at
from public.reviews r
where r.author_id <> ''
order by r.group_code, r.author_id, r.updated_at desc
on conflict (group_code, member_id) do nothing;
