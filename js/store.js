// Accès aux données. Deux versions avec les mêmes fonctions :
// Supabase si config.js est rempli, sinon démo dans le navigateur.
{
  const DEFAULTS = { phone: "+216 98 123 456", email: "contact@likaavoyage.tn" };

  function demoStore() {
    const KEY = "likaa-demo";
    let mem = {
      settings: DEFAULTS,
      cars: [
        ["citadine", "Citadine", "5 places, boîte manuelle"],
        ["berline", "Berline", "5 places, boîte automatique"],
        ["suv", "SUV", "5 places, boîte automatique"],
        ["minibus", "Minibus", "8 places, boîte manuelle"]
      ].map(([id, name, info]) => ({ id, name, info, image_url: `assets/${id}.svg`, active: true, sample: true }))
    };
    try { mem = JSON.parse(localStorage.getItem(KEY)) || mem; } catch { /* stockage indisponible */ }
    const commit = next => {
      try { localStorage.setItem(KEY, JSON.stringify(next)); }
      catch (e) { if (e.name === "QuotaExceededError") throw new Error("Le stockage de la démo est plein. Supprimez un véhicule ou branchez Supabase."); }
      mem = next;
    };
    const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    const toDataUrl = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(blob); });
    return {
      demo: true,
      isAdmin: async () => true,
      cars: async () => mem.cars,
      settings: async () => mem.settings,
      saveSettings: async s => commit({ ...mem, settings: s }),
      saveCar: async (car, blob) => {
        const c = { ...car, id: car.id || uid(), sample: false };
        if (blob) c.image_url = await toDataUrl(blob);
        const known = mem.cars.some(x => x.id === c.id);
        commit({ ...mem, cars: known ? mem.cars.map(x => x.id === c.id ? c : x) : [c, ...mem.cars] });
      },
      deleteCar: async car => commit({ ...mem, cars: mem.cars.filter(x => x.id !== car.id) }),
      tariffs: async () => mem.tariffs || [],
      saveTariff: async t => {
        const all = mem.tariffs || [], row = { ...t, id: t.id || uid() };
        const key = x => [x.service, x.origin, x.destination].join("|").toLowerCase();
        if (all.some(x => x.id !== row.id && key(x) === key(row))) throw Object.assign(new Error(), { code: "23505" });
        commit({ ...mem, tariffs: [...all.filter(x => x.id !== row.id), row] });
      },
      deleteTariff: async id => commit({ ...mem, tariffs: (mem.tariffs || []).filter(x => x.id !== id) })
    };
  }

  async function supabaseStore({ SUPABASE_URL, SUPABASE_ANON_KEY }) {
    const { createClient } = await import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm");
    const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    const run = async q => { const { data, error } = await q; if (error) throw error; return data; };
    // Supprime le fichier d'une ancienne image ; un échec ici ne bloque rien.
    const dropImage = async url => { const n = url?.split("/car-images/")[1]; if (n) await sb.storage.from("car-images").remove([n]); };
    return {
      demo: false,
      login: (email, password) => run(sb.auth.signInWithPassword({ email, password })),
      logout: () => sb.auth.signOut(),
      isAdmin: async () => {
        const { data } = await sb.auth.getSession();
        return data.session ? await run(sb.rpc("is_admin")) : false;
      },
      cars: () => run(sb.from("cars").select("*").order("created_at", { ascending: false })),
      settings: async () => (await run(sb.from("settings").select("phone,email").eq("id", 1).maybeSingle())) || DEFAULTS,
      saveSettings: s => run(sb.from("settings").upsert({ id: 1, ...s })),
      saveCar: async (car, blob) => {
        const { id, name, info, active } = car;
        const row = { name, info, active, image_url: car.image_url };
        if (blob) {
          const file = crypto.randomUUID() + ".jpg";
          await run(sb.storage.from("car-images").upload(file, blob, { contentType: "image/jpeg" }));
          row.image_url = sb.storage.from("car-images").getPublicUrl(file).data.publicUrl;
        }
        // .single() : une écriture refusée par les règles d'accès devient une vraie erreur
        await run((id ? sb.from("cars").update(row).eq("id", id) : sb.from("cars").insert(row)).select().single());
        if (blob && id) await dropImage(car.image_url);
      },
      deleteCar: async car => { await run(sb.from("cars").delete().eq("id", car.id).select().single()); await dropImage(car.image_url); },
      tariffs: () => run(sb.from("tariffs").select("id,service,origin,destination,price,unit").order("service").order("origin").order("destination")),
      saveTariff: ({ id, ...row }) => run((id ? sb.from("tariffs").update(row).eq("id", id) : sb.from("tariffs").insert(row)).select().single()),
      deleteTariff: id => run(sb.from("tariffs").delete().eq("id", id).select().single())
    };
  }

  const c = window.CONFIG || {};
  window.storeReady = c.SUPABASE_URL && c.SUPABASE_ANON_KEY ? supabaseStore(c) : Promise.resolve(demoStore());
}
