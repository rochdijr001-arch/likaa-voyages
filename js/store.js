// Accès aux données. Deux versions avec les mêmes fonctions :
// Supabase si config.js est rempli, sinon démo dans le navigateur.
{
  const DEFAULTS = { phone: "+216 98 123 456", email: "contact@likaavoyage.tn" };

  function demoStore() {
    const KEY = "likaa-demo";
    let mem = {
      settings: DEFAULTS,
      reservations: [],
      cars: [
        ["citadine", "Citadine", 90, "5 places, boîte manuelle"],
        ["berline", "Berline", 130, "5 places, boîte automatique"],
        ["suv", "SUV", 180, "5 places, boîte automatique"],
        ["minibus", "Minibus", 250, "8 places, boîte manuelle"]
      ].map(([id, name, price, info]) => ({ id, name, price, info, image_url: `assets/${id}.svg`, active: true, sample: true }))
    };
    try { mem = JSON.parse(localStorage.getItem(KEY)) || mem; } catch { /* stockage indisponible */ }
    const commit = next => {
      try { localStorage.setItem(KEY, JSON.stringify(next)); }
      catch (e) { if (e.name === "QuotaExceededError") throw new Error("Le stockage de la démo est plein. Supprimez une voiture ou branchez Supabase."); }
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
      busy: async () => mem.reservations.filter(r => r.status === "confirmed"),
      saveCar: async (car, blob) => {
        const c = { ...car, id: car.id || uid(), sample: false };
        if (blob) c.image_url = await toDataUrl(blob);
        const known = mem.cars.some(x => x.id === c.id);
        commit({ ...mem, cars: known ? mem.cars.map(x => x.id === c.id ? c : x) : [c, ...mem.cars] });
      },
      deleteCar: async car => commit({ ...mem, cars: mem.cars.filter(x => x.id !== car.id) }),
      reserve: async r => commit({ ...mem, reservations: [{ ...r, id: uid(), status: "pending" }, ...mem.reservations] }),
      reservations: async () => mem.reservations,
      setStatus: async (id, status) => commit({ ...mem, reservations: mem.reservations.map(r => r.id === id ? { ...r, status } : r) }),
      deleteReservation: async id => commit({ ...mem, reservations: mem.reservations.filter(r => r.id !== id) })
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
      busy: () => run(sb.rpc("busy_ranges")),
      saveCar: async (car, blob) => {
        const { id, name, price, info, active } = car;
        const row = { name, price, info, active, image_url: car.image_url };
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
      // Le prix est recalculé côté serveur à partir du prix de la voiture.
      reserve: r => run(sb.rpc("create_reservation", { p_car: r.car_id, p_start: r.start_date, p_end: r.end_date, p_name: r.client_name, p_phone: r.client_phone, p_place: r.place })),
      reservations: () => run(sb.from("reservations").select("*").order("created_at", { ascending: false })),
      setStatus: (id, status) => run(sb.from("reservations").update({ status }).eq("id", id).select().single()),
      deleteReservation: id => run(sb.from("reservations").delete().eq("id", id).select().single())
    };
  }

  const c = window.CONFIG || {};
  window.storeReady = c.SUPABASE_URL && c.SUPABASE_ANON_KEY ? supabaseStore(c) : Promise.resolve(demoStore());
}
