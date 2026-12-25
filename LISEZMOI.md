# Likaa Voyages : mise en ligne

Site statique, sans build. Dans VS Code, ouvrez le dossier et lancez **Live Server** : il fonctionne tout de suite en mode démo.

- Site : `index.html`
- Admin : `index.html#admin`

## Brancher Supabase

1. Créez un nouveau projet sur supabase.com.
2. **SQL Editor** : collez tout `supabase.sql`, puis **Run**.
3. **Authentication > Users > Add user** : créez le compte de l'admin (e-mail et mot de passe).
4. **SQL Editor** : donnez-lui les droits, avec son e-mail :

   ```sql
   insert into public.admins select id from auth.users where email = 'EMAIL_DE_L_ADMIN';
   ```

5. **Project Settings > API** : copiez l'URL et la clé publique (`anon` ou `publishable`) dans `js/config.js`. Jamais la clé `service_role`.
6. Mettez le dossier en ligne (Netlify, Vercel ou l'hébergement du client).
7. Dans `#admin`, onglet **Réglages**, mettez le vrai numéro WhatsApp, puis ajoutez les voitures.

## Règles de calcul

- Total = prix par jour × nombre de jours entre le départ et le retour. Du 10 au 13 : 3 jours.
- Une réservation **confirmée** bloque la voiture à ces dates. Une demande en attente ne bloque rien.
- Le jour du retour, la voiture peut repartir avec un autre client.

## Changer la photo d'accueil

Remplacez `assets/hero.jpg` par la photo originale (1600 px de large ou plus).
