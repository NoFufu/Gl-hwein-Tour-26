-- ───────────── Herzen für Fotos ─────────────
-- Einmal im Supabase SQL-Editor ausführen (ganzer Inhalt, dann "Run"). Kann gefahrlos mehrmals laufen.
-- Ohne diese Tabelle zeigt die App einfach keine Herzen. Bewertungen, Ranking und Fotos bleiben unberührt.
create or replace function public.request_member() returns text
language sql stable as $$
  select coalesce(current_setting('request.headers', true)::json ->> 'x-member-id', '')
$$;
grant execute on function public.request_member() to anon, authenticated;

create table if not exists public.photo_likes (
  group_code text not null check (char_length(group_code) between 6 and 40),
  photo_id text not null check (char_length(photo_id) between 1 and 100),
  member_id text not null check (char_length(member_id) between 1 and 80),
  created_at timestamptz not null default now(),
  primary key (group_code, photo_id, member_id)
);
grant select, insert, delete on public.photo_likes to anon, authenticated;
alter table public.photo_likes enable row level security;
drop policy if exists "herzen lesen" on public.photo_likes;
drop policy if exists "herz setzen" on public.photo_likes;
drop policy if exists "herz wegnehmen" on public.photo_likes;
create policy "herzen lesen" on public.photo_likes for select using (group_code = public.request_group());
-- Jeder setzt nur sein eigenes Herz. Wegnehmen: das eigene, oder der Admin (z. B. beim Rauswerfen).
create policy "herz setzen" on public.photo_likes for insert
  with check (group_code = public.request_group() and member_id = public.request_member());
create policy "herz wegnehmen" on public.photo_likes for delete
  using (group_code = public.request_group() and (member_id = public.request_member() or public.is_admin()));
