-- Einmal im Supabase SQL-Editor ausführen (ganzer Inhalt, dann "Run").
-- Jede Gruppe hat einen eigenen Code. Ohne den passenden Code sieht und ändert niemand etwas.

create table if not exists public.reviews (
  id text primary key,                 -- "<standId>:<authorId>"
  group_code text not null check (char_length(group_code) between 6 and 40),
  stand_id text not null,
  author_id text not null,
  author text not null check (char_length(author) between 1 and 30),
  scores smallint[] not null check (array_length(scores, 1) between 5 and 6),
  comment text not null default '' check (char_length(comment) <= 300),
  photos jsonb not null default '[]',
  updated_at timestamptz not null default now()
);
create index if not exists reviews_group_idx on public.reviews (group_code);

-- Neuere Supabase-Projekte geben neue Tabellen nicht automatisch für die App frei.
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.reviews to anon, authenticated;

-- Der Gruppencode kommt als HTTP-Header "x-group-code" von der App.
create or replace function public.request_group() returns text
language sql stable as $$
  select coalesce(current_setting('request.headers', true)::json ->> 'x-group-code', '')
$$;
grant execute on function public.request_group() to anon, authenticated;

alter table public.reviews enable row level security;
drop policy if exists "gruppe lesen" on public.reviews;
drop policy if exists "gruppe anlegen" on public.reviews;
drop policy if exists "gruppe ändern" on public.reviews;
drop policy if exists "gruppe löschen" on public.reviews;
create policy "gruppe lesen" on public.reviews for select using (group_code = public.request_group());
create policy "gruppe anlegen" on public.reviews for insert with check (group_code = public.request_group());
create policy "gruppe ändern" on public.reviews for update using (group_code = public.request_group()) with check (group_code = public.request_group());
create policy "gruppe löschen" on public.reviews for delete using (group_code = public.request_group());

-- Fotos: öffentlich abrufbar über ihre (nicht erratbare) Adresse, aber nicht auflistbar.
insert into storage.buckets (id, name, public) values ('photos', 'photos', true) on conflict (id) do nothing;
drop policy if exists "fotos hochladen" on storage.objects;
drop policy if exists "fotos ersetzen" on storage.objects;
create policy "fotos hochladen" on storage.objects for insert with check (bucket_id = 'photos');
create policy "fotos ersetzen" on storage.objects for update using (bucket_id = 'photos');

-- ───────────── Admin-Bereich (Stände bearbeiten, Events auslösen) ─────────────
-- Wer eine Gruppe als Erste:r einrichtet, legt einen Admin-Code fest. Gespeichert wird nur sein SHA-256-Hash.
-- Die App schickt den Code als Header "x-admin-key"; Schreibrechte auf Stände und Events gibt es nur damit.
create table if not exists public.groups (
  code text primary key check (char_length(code) between 6 and 40),
  admin_hash text not null,
  created_at timestamptz not null default now()
);
create table if not exists public.stands (
  group_code text not null,
  id text not null,
  position int not null default 0,
  name text not null check (char_length(name) between 1 and 60),
  place text not null default '' check (char_length(place) <= 60),
  wine text not null default '' check (char_length(wine) <= 80),
  description text not null default '' check (char_length(description) <= 500),
  image text not null default '',
  lng double precision not null,
  lat double precision not null,
  updated_at timestamptz not null default now(),
  primary key (group_code, id)
);
create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  group_code text not null,
  kind text not null check (kind in ('treffpunkt', 'countdown', 'runde', 'sieger', 'text')),
  title text not null check (char_length(title) between 1 and 80),
  body text not null default '' check (char_length(body) <= 300),
  stand_id text,
  ends_at timestamptz,
  created_by text not null default '',
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '2 hours'
);
create index if not exists events_group_idx on public.events (group_code, created_at desc);

grant insert on public.groups to anon, authenticated;
grant select, insert, update, delete on public.stands to anon, authenticated;
grant select, insert, update, delete on public.events to anon, authenticated;

create or replace function public.request_admin_hash() returns text
language sql stable as $$
  select encode(sha256(convert_to(coalesce(current_setting('request.headers', true)::json ->> 'x-admin-key', ''), 'UTF8')), 'hex')
$$;
-- security definer: darf die Tabelle groups lesen, die für die App selbst nicht lesbar ist.
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.groups g where g.code = public.request_group() and g.admin_hash = public.request_admin_hash())
$$;
create or replace function public.group_has_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.groups g where g.code = public.request_group())
$$;
grant execute on function public.request_admin_hash(), public.is_admin(), public.group_has_admin() to anon, authenticated;

alter table public.groups enable row level security;
alter table public.stands enable row level security;
alter table public.events enable row level security;
drop policy if exists "gruppe einrichten" on public.groups;
create policy "gruppe einrichten" on public.groups for insert
  with check (code = public.request_group() and admin_hash = public.request_admin_hash());
drop policy if exists "stände lesen" on public.stands;
drop policy if exists "stände admin" on public.stands;
create policy "stände lesen" on public.stands for select using (group_code = public.request_group());
create policy "stände admin" on public.stands for all
  using (group_code = public.request_group() and public.is_admin())
  with check (group_code = public.request_group() and public.is_admin());
drop policy if exists "events lesen" on public.events;
drop policy if exists "events admin" on public.events;
create policy "events lesen" on public.events for select using (group_code = public.request_group());
create policy "events admin" on public.events for all
  using (group_code = public.request_group() and public.is_admin())
  with check (group_code = public.request_group() and public.is_admin());

-- ───────────── Nasenmeister (Ehrentitel, ohne Sonderrechte) ─────────────
create table if not exists public.group_meta (
  group_code text primary key,
  nasenmeister_id text,
  nasenmeister_name text,
  updated_at timestamptz not null default now()
);
grant select, insert, update on public.group_meta to anon, authenticated;
alter table public.group_meta enable row level security;
drop policy if exists "meta lesen" on public.group_meta;
drop policy if exists "meta admin" on public.group_meta;
create policy "meta lesen" on public.group_meta for select using (group_code = public.request_group());
create policy "meta admin" on public.group_meta for all
  using (group_code = public.request_group() and public.is_admin())
  with check (group_code = public.request_group() and public.is_admin());
alter table public.events drop constraint if exists events_kind_check;
alter table public.events add constraint events_kind_check check (kind in ('treffpunkt', 'countdown', 'runde', 'sieger', 'text', 'nasenmeister'));

-- ───────────── Nasenmeister darf eigene Events schicken (nur Art "nase") ─────────────
-- Die App schickt die Geräte-ID als Header "x-member-id". Unter Freunden reicht das als Schutz.
alter table public.events drop constraint if exists events_kind_check;
alter table public.events add constraint events_kind_check check (kind in ('treffpunkt', 'countdown', 'runde', 'sieger', 'text', 'nasenmeister', 'nase'));
create or replace function public.request_member() returns text
language sql stable as $$
  select coalesce(current_setting('request.headers', true)::json ->> 'x-member-id', '')
$$;
create or replace function public.is_nasenmeister() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.group_meta m where m.group_code = public.request_group()
    and m.nasenmeister_id is not null and m.nasenmeister_id = public.request_member())
$$;
grant execute on function public.request_member(), public.is_nasenmeister() to anon, authenticated;
drop policy if exists "events nase" on public.events;
create policy "events nase" on public.events for insert
  with check (group_code = public.request_group() and kind = 'nase' and public.is_nasenmeister());

-- ───────────── Löschen: eigene Bewertungen ja, fremde nur als Admin ─────────────
-- Vorher durfte jedes Gruppenmitglied jede Bewertung löschen. Jetzt nur noch die eigene (Geräte-ID im Header
-- "x-member-id") oder als Admin. Gruppe zurücksetzen im Admin-Tab braucht genau diese Regel plus die Admin-Regeln oben.
drop policy if exists "gruppe löschen" on public.reviews;
create policy "gruppe löschen" on public.reviews for delete
  using (group_code = public.request_group() and (author_id = public.request_member() or public.is_admin()));

-- ───────────── Alle Gruppen verwalten (nur Levi) ─────────────
-- Einmal im Supabase SQL-Editor ausführen. Steht auch am Ende von schema.sql.
-- Nur wer in LEVI-TOUR26 mit dem Admin-Code angemeldet ist, darf alle Gruppen sehen und fremde Gruppen löschen.
create or replace function public.is_owner() returns boolean
language sql stable security definer set search_path = public as $$
  select public.request_group() = 'LEVI-TOUR26' and public.is_admin()
$$;

create or replace function public.owner_list_groups()
returns table (code text, created_at timestamptz, reviews bigint, people bigint, last_activity timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_owner() then raise exception 'Nur für Levis Admin-Code.' using errcode = '42501'; end if;
  return query
    with codes as (
      select g.code from public.groups g
      union select r.group_code from public.reviews r
      union select s.group_code from public.stands s
      union select e.group_code from public.events e
    )
    select c.code,
      (select g.created_at from public.groups g where g.code = c.code),
      (select count(*) from public.reviews r where r.group_code = c.code),
      (select count(distinct r.author_id) from public.reviews r where r.group_code = c.code),
      greatest(
        (select g.created_at from public.groups g where g.code = c.code),
        (select max(r.updated_at) from public.reviews r where r.group_code = c.code),
        (select max(e.created_at) from public.events e where e.group_code = c.code))
    from codes c
    where c.code not in ('KEEPALIVE')
    order by 5 desc nulls last;
end $$;

-- Löscht eine Gruppe mit allem: Bewertungen, Stände, Events, Nasenmeister und den Eintrag in groups.
-- Fotos bleiben im Speicher "photos" liegen (Supabase erlaubt dort kein Löschen per SQL), sind aber nirgends mehr verlinkt.
create or replace function public.owner_delete_group(target text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_owner() then raise exception 'Nur für Levis Admin-Code.' using errcode = '42501'; end if;
  if target = 'LEVI-TOUR26' then raise exception 'Deine eigene Runde löschst du nicht hier.'; end if;
  delete from public.reviews where group_code = target;
  delete from public.stands where group_code = target;
  delete from public.events where group_code = target;
  delete from public.group_meta where group_code = target;
  delete from public.groups where code = target;
end $$;

revoke all on function public.owner_list_groups(), public.owner_delete_group(text) from public;
grant execute on function public.is_owner(), public.owner_list_groups(), public.owner_delete_group(text) to anon, authenticated;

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
