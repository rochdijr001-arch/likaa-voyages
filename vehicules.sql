-- À coller dans Supabase > SQL Editor > Run
-- Seulement pour un projet créé quand le site louait des voitures à la journée.
-- Le prix n'est plus demandé pour un véhicule. Aucune donnée n'est supprimée.

alter table public.cars alter column price drop not null;
