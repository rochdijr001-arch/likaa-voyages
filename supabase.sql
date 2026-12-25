-- À coller dans Supabase > SQL Editor > Run (une seule fois, sur un nouveau projet)

create extension if not exists btree_gist with schema extensions;

create table public.admins (user_id uuid primary key references auth.users on delete cascade);

create table public.cars (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 60),
  price numeric(10,3) not null check (price > 0),
  info text,
  image_url text not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.reservations (
  id uuid primary key default gen_random_uuid(),
  car_id uuid references public.cars on delete set null,
  car_name text not null,
  start_date date not null,
  end_date date not null,
  days int not null,
  price numeric(10,3) not null,
  total numeric(12,3) not null,
  client_name text not null check (length(client_name) between 1 and 80),
  client_phone text not null check (length(client_phone) between 8 and 24),
  place text check (length(place) <= 120),
  status text not null default 'pending' check (status in ('pending','confirmed','refused')),
  created_at timestamptz not null default now(),
  check (end_date > start_date),
  -- Deux réservations confirmées ne peuvent pas se chevaucher pour la même voiture.
  -- Le jour du retour, la voiture peut repartir.
  constraint pas_de_double_reservation exclude using gist
    (car_id with =, daterange(start_date, end_date, '[)') with &&) where (status = 'confirmed')
);

create table public.settings (id int primary key check (id = 1), phone text not null, email text not null);
insert into public.settings values (1, '+216 98 123 456', 'contact@likaavoyage.tn');

-- ---------- Fonctions ----------
create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.admins where user_id = auth.uid()) $$;

-- Dates déjà prises, sans aucune information sur les clients
create function public.busy_ranges() returns table (car_id uuid, start_date date, end_date date)
language sql stable security definer set search_path = '' as
$$ select r.car_id, r.start_date, r.end_date from public.reservations r
   where r.status = 'confirmed' and r.end_date >= current_date $$;

-- Demande d'un visiteur : le prix vient toujours de la table cars
create function public.create_reservation(p_car uuid, p_start date, p_end date, p_name text, p_phone text, p_place text)
returns void language plpgsql security definer set search_path = '' as $$
declare c public.cars;
begin
  select * into c from public.cars where id = p_car and active;
  if not found then raise exception 'Voiture introuvable'; end if;
  if p_start < current_date - 1 or p_end <= p_start then raise exception 'Dates incorrectes'; end if;
  insert into public.reservations (car_id, car_name, start_date, end_date, days, price, total, client_name, client_phone, place)
  values (c.id, c.name, p_start, p_end, p_end - p_start, c.price, c.price * (p_end - p_start), trim(p_name), trim(p_phone), p_place);
end $$;

grant execute on function public.is_admin(), public.busy_ranges(), public.create_reservation(uuid,date,date,text,text,text) to anon, authenticated;

-- ---------- Droits d'accès ----------
grant select on public.cars, public.settings to anon, authenticated;
grant insert, update, delete on public.cars, public.settings to authenticated;
grant select, update, delete on public.reservations to authenticated;

alter table public.admins enable row level security;        -- aucune règle : personne n'y accède depuis le site
alter table public.cars enable row level security;
alter table public.reservations enable row level security;
alter table public.settings enable row level security;

create policy "voir voitures" on public.cars for select using (active or public.is_admin());
create policy "admin voitures" on public.cars for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "voir reglages" on public.settings for select using (true);
create policy "admin reglages" on public.settings for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admin reservations" on public.reservations for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ---------- Images ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('car-images', 'car-images', true, 5242880, array['image/jpeg']);
create policy "admin images" on storage.objects for all to authenticated
  using (bucket_id = 'car-images' and public.is_admin()) with check (bucket_id = 'car-images' and public.is_admin());
