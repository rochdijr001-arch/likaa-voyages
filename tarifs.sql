-- À coller dans Supabase > SQL Editor > Run (après supabase.sql ; peut être relancé sans perdre les tarifs)

create table if not exists public.tariffs (
  id uuid primary key default gen_random_uuid(),
  service text not null check (service in ('transfert','excursion','circuit')),
  origin text not null check (length(origin) between 1 and 80),
  destination text not null check (length(destination) between 1 and 80),
  price numeric(10,3) not null check (price > 0),
  unit text not null default 'fixe' check (unit in ('fixe','personne','jour'))
);

-- Un seul tarif par service et par trajet
create unique index if not exists tariffs_trajet on public.tariffs (service, lower(origin), lower(destination));

grant select on public.tariffs to anon, authenticated;
grant insert, update, delete on public.tariffs to authenticated;

alter table public.tariffs enable row level security;
drop policy if exists "voir tarifs" on public.tariffs;
create policy "voir tarifs" on public.tariffs for select using (true);
drop policy if exists "admin tarifs" on public.tariffs;
create policy "admin tarifs" on public.tariffs for all to authenticated using (public.is_admin()) with check (public.is_admin());
