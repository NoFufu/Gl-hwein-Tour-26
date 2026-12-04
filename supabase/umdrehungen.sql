-- Einmal im Supabase SQL-Editor ausführen (ganzer Inhalt, dann "Run").
-- Neues 6. Kriterium „Umdrehungen“: Bewertungen dürfen jetzt 5 (alt) oder 6 Werte haben.
-- Ändert keine vorhandenen Bewertungen.
do $$
declare c text;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.reviews'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%scores%'
  loop
    execute format('alter table public.reviews drop constraint %I', c);
  end loop;
end $$;
alter table public.reviews add constraint reviews_scores_check check (array_length(scores, 1) between 5 and 6);
