-- À coller dans Supabase > SQL Editor > Run (une seule fois, sur un nouveau projet)

create table public.admins (user_id uuid primary key references auth.users on delete cascade);

create table public.cars (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 60),
  info text,
  image_url text not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.settings (id int primary key check (id = 1), phone text not null, email text not null);
insert into public.settings values (1, '+216 98 123 456', 'contact@likaavoyage.tn');

-- ---------- Fonctions ----------
create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.admins where user_id = auth.uid()) $$;

grant execute on function public.is_admin() to anon, authenticated;

-- ---------- Droits d'accès ----------
grant select on public.cars, public.settings to anon, authenticated;
grant insert, update, delete on public.cars, public.settings to authenticated;

alter table public.admins enable row level security;        -- aucune règle : personne n'y accède depuis le site
alter table public.cars enable row level security;
alter table public.settings enable row level security;

create policy "voir voitures" on public.cars for select using (active or public.is_admin());
create policy "admin voitures" on public.cars for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "voir reglages" on public.settings for select using (true);
create policy "admin reglages" on public.settings for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ---------- Images ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('car-images', 'car-images', true, 5242880, array['image/jpeg']);
create policy "admin images" on storage.objects for all to authenticated
  using (bucket_id = 'car-images' and public.is_admin()) with check (bucket_id = 'car-images' and public.is_admin());
