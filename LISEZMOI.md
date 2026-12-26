# Likaa Voyages : mise en ligne

Site statique, sans build. Dans VS Code, ouvrez le dossier et lancez **Live Server** : il fonctionne tout de suite en mode démo.

- Site : `index.html`
- Admin : `index.html#admin`

## Brancher Supabase

1. Créez un nouveau projet sur supabase.com.
2. **SQL Editor** : collez tout `supabase.sql`, puis **Run**. Faites ensuite la même chose avec `tarifs.sql` (à lancer aussi si le site était déjà branché). Si le site était branché avant la suppression de la location, lancez aussi `vehicules.sql`.
3. **Authentication > Users > Add user** : créez le compte de l'admin (e-mail et mot de passe).
4. **SQL Editor** : donnez-lui les droits, avec son e-mail :

   ```sql
   insert into public.admins select id from auth.users where email = 'EMAIL_DE_L_ADMIN';
   ```

5. **Project Settings > API** : copiez l'URL et la clé publique (`anon` ou `publishable`) dans `js/config.js`. Jamais la clé `service_role`.
6. Mettez le dossier en ligne (Netlify, Vercel ou l'hébergement du client).
7. Dans `#admin`, onglet **Réglages**, mettez le vrai numéro WhatsApp, puis ajoutez les véhicules dans l'onglet **Véhicules**. Ajoutez les prix des transferts, excursions et circuits dans l'onglet **Tarifs**.

## Règles de calcul

- Transferts, excursions et circuits : prix fixe, prix × personnes ou prix × jours, selon l'unité du tarif. Sans tarif pour ce trajet exact, le site affiche « Sur devis ». L'aller et le retour sont deux tarifs différents.

## Changer la photo d'accueil

Remplacez `assets/hero.jpg` par la photo originale (1600 px de large ou plus).
