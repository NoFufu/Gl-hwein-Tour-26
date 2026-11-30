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
