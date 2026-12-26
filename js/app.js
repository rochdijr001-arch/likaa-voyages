{
  const $ = id => document.getElementById(id);
  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const money = n => Number(n).toLocaleString("fr-FR", { maximumFractionDigits: 3 }) + " DT";
  const jours = n => n + (n > 1 ? " jours" : " jour");

  // ---- Dates (AAAA-MM-JJ, heure locale)
  const iso = d => [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, "0")).join("-");
  const today = () => iso(new Date());
  const fr = s => s.split("-").reverse().join("/");

  // ---- Téléphone : 8 chiffres = numéro tunisien, sinon indicatif obligatoire
  const intl = raw => {
    const s = String(raw).replace(/[^\d+]/g, ""), d = s.replace(/\D/g, "").replace(/^00/, "");
    if (/^\d{8}$/.test(s)) return "216" + d;
    return (/^(\+|00)/.test(s) || /^216\d{8}$/.test(d)) && d.length >= 9 && d.length <= 15 ? d : "";
  };
  const wa = (phone, text) => `https://wa.me/${intl(phone)}?text=${encodeURIComponent(text)}`;

  let store, cars = [], settings = {}, tariffs = [], editing = null, editingTarif = null, photo = null;

  let toastT;
  const toast = t => { $("toast").textContent = t; clearTimeout(toastT); toastT = setTimeout(() => $("toast").textContent = "", 6000); };
  const message = e =>
    e?.code === "23502" ? "La base demande encore un prix. Exécutez vehicules.sql dans Supabase (voir LISEZMOI)." :
    e?.code === "23505" ? "Un tarif existe déjà pour ce service et ce trajet." :
    e?.code === "PGRST205" ? "La table des tarifs n'existe pas encore. Exécutez tarifs.sql dans Supabase (voir LISEZMOI)." :
    /invalid login/i.test(e?.message) ? "E-mail ou mot de passe incorrect." :
    e?.message || "Erreur. Vérifiez votre connexion et réessayez.";

  // ================= SITE =================
  function renderSite() {
    const list = cars.filter(c => c.active);
    // Galerie vide : la section et son lien de menu disparaissent.
    $("vehicules").hidden = $("n-veh").hidden = !list.length;
    $("cars").innerHTML = list.map(c => `<article class="car"><img src="${esc(c.image_url)}" alt="${esc(c.name)}" loading="lazy"><div>
        <h3>${esc(c.name)}</h3>${c.info ? `<p class="info">${esc(c.info)}</p>` : ""}</div></article>`).join("");
    $("sample").hidden = !list.some(c => c.sample);
  }

  function renderContact() {
    document.querySelectorAll("[data-wa]").forEach(l => l.href = wa(settings.phone, l.dataset.wa));
    $("f-wa").textContent = settings.phone;
    $("f-mail").textContent = settings.email;
    $("f-mail").href = "mailto:" + settings.email;
  }

  // ---- Demande de transfert, excursion ou circuit
  const SERVICES = { transfert: "Transfert privé", excursion: "Excursion", circuit: "Circuit sur mesure" };
  const UNITES = { fixe: "prix fixe", personne: "par personne", jour: "par jour" };
  const AUTRE = "__autre", AUTRE_TXT = "Autre, à préciser";
  const personnes = n => n + (n > 1 ? " personnes" : " personne");
  const lieu = v => v === AUTRE ? AUTRE_TXT : v;
  const CHOISIR = '<option value="">Choisir</option>';
  const nombres = max => CHOISIR + Array.from({ length: max }, (_, i) => `<option>${i + 1}</option>`).join("");

  // Lieux toujours proposés, même sans tarif.
  const AEROPORTS = ["Aéroport Tunis-Carthage", "Aéroport Enfidha-Hammamet", "Aéroport Monastir", "Aéroport Djerba-Zarzis",
    "Aéroport Sfax-Thyna", "Aéroport Tozeur-Nefta", "Aéroport Tabarka"];
  const VILLES = ["Tunis", "La Marsa", "Sidi Bou Saïd", "Gammarth", "Bizerte", "Tabarka", "Nabeul", "Hammamet", "Yasmine Hammamet",
    "Sousse", "Port El Kantaoui", "Monastir", "Mahdia", "Kairouan", "El Jem", "Sfax", "Gabès", "Djerba", "Zarzis", "Tozeur", "Douz", "Tataouine"];
  const LIEUX = [...AEROPORTS, ...VILLES];
  // Comme dans la base, majuscules et minuscules ne comptent pas.
  const cle = v => String(v).trim().toLowerCase();
  const memeLieu = (a, b) => cle(a) === cle(b);
  // Saisie admin : « gabes » devient « Gabès » si le lieu est dans la liste.
  const sansAccent = v => cle(v).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ");
  const nomExact = v => LIEUX.find(l => sansAccent(l) === sansAccent(v)) || v.trim();

  const options = names => names.map(n => `<option value="${esc(n)}">${esc(n)}</option>`).join("");
  const groupe = (label, names) => names.length ? `<optgroup label="${esc(label)}">${options(names)}</optgroup>` : "";
  // Sans doublon, ni lieu déjà dans la liste fixe, triés.
  const autresLieux = names => [...new Map(names.filter(n => !LIEUX.some(l => memeLieu(l, n))).map(n => [cle(n), n])).values()]
    .sort((a, b) => a.localeCompare(b, "fr"));
  const tousLieux = (autres, sauf = "") => {
    const garde = names => names.filter(n => !memeLieu(n, sauf));
    return groupe("Aéroports", garde(AEROPORTS)) + groupe("Villes", garde(VILLES)) + options(garde(autresLieux(autres)));
  };
  // Le choix en cours est gardé s'il existe encore.
  function fillSelect(el, html) {
    const old = el.value;
    el.innerHTML = CHOISIR + html + `<option value="${AUTRE}">${esc(AUTRE_TXT)}</option>`;
    el.value = old;
    if (el.selectedIndex < 0) el.value = "";
  }
  // Transfert : tous les lieux des deux côtés. Excursion et circuit : destinations des tarifs pour ce départ.
  const surTarif = s => s === "excursion" || s === "circuit";
  function fillDest() {
    const s = $("d-besoin").value, origin = $("d-origine").value, rows = tariffs.filter(t => t.service === s);
    fillSelect($("d-dest"), surTarif(s)
      ? options([...new Map(rows.filter(t => memeLieu(t.origin, origin)).map(t => [cle(t.destination), t.destination])).values()].sort((a, b) => a.localeCompare(b, "fr")))
      : tousLieux(rows.flatMap(t => [t.origin, t.destination]), origin));
  }
  function fillPlaces() {
    const s = $("d-besoin").value, rows = tariffs.filter(t => t.service === s);
    fillSelect($("d-origine"), tousLieux(rows.flatMap(t => surTarif(s) ? [t.origin] : [t.origin, t.destination])));
    fillDest();
  }

  function renderDevis() {
    const service = $("d-besoin").value, origin = $("d-origine").value, dest = $("d-dest").value, date = $("d-date").value;
    const trajet = service && origin && dest;
    const t = trajet ? tariffs.find(x => x.service === service && memeLieu(x.origin, origin) && memeLieu(x.destination, dest)) : null;
    const avecJours = service === "circuit" || t?.unit === "jour";
    $("d-jours-l").hidden = !avecJours;
    const people = Number($("d-pers").value), days = avecJours ? Number($("d-jours").value) : 0;
    const qte = !t ? 0 : t.unit === "personne" ? people : t.unit === "jour" ? days : 1;
    const total = trajet && !t ? "Sur devis" : qte ? money(t.price * qte) : "–";
    const calc = !trajet ? "Choisissez votre trajet" : !t ? "Prix donné par l'agence" :
      t.unit === "fixe" ? "Prix fixe" : !qte ? `${money(t.price)} ${UNITES[t.unit]}` :
      `${money(t.price)} × ${t.unit === "jour" ? jours(days) : personnes(people)}`;
    $("d-total").textContent = total; $("d-calc").textContent = calc;
    const err =
      !service ? "Choisissez votre besoin." :
      !origin ? "Choisissez le lieu de départ." :
      !dest ? "Choisissez la destination." :
      !date ? "Choisissez la date souhaitée." :
      date < today() ? "La date souhaitée est déjà passée." :
      !people ? "Choisissez le nombre de personnes." :
      avecJours && !days ? "Choisissez le nombre de jours." :
      !intl(settings.phone) ? "Le numéro de l'agence n'est pas chargé. Vérifiez votre connexion, puis rechargez la page." : "";
    $("d-send").href = err ? "#dates" : wa(settings.phone, [
      "Bonjour, je souhaite faire une demande.", "",
      `Besoin : *${SERVICES[service]}*`, `Lieu de départ : ${lieu(origin)}`, `Destination : ${lieu(dest)}`,
      `Date souhaitée : ${fr(date)}`, `Personnes : ${people}`, ...(avecJours ? [`Nombre de jours : ${days}`] : []),
      `Prix : ${t && t.unit !== "fixe" ? calc + " = " : ""}*${total}*`, "",
      "Merci de me confirmer la disponibilité."
    ].join("\n"));
    return err;
  }
  $("dates").oninput = e => {
    if (e.target.id === "d-besoin") fillPlaces();
    if (e.target.id === "d-origine") fillDest();
    $("dates-err").textContent = "";
    renderDevis();
  };
  $("dates").onsubmit = e => { e.preventDefault(); $("d-send").click(); };
  $("d-send").onclick = e => {
    const err = renderDevis();
    $("dates-err").textContent = err;
    if (err) e.preventDefault();
  };

  // ================= ADMIN =================
  const errIn = (id, f) => async e => {
    e.preventDefault();
    const b = e.submitter; $(id).textContent = ""; if (b) b.disabled = true;
    try { await f(); } catch (x) { $(id).textContent = message(x); } finally { if (b) b.disabled = false; }
  };
  // Suppression en deux clics
  const sure = b => {
    if (b.dataset.sure) return true;
    const t = b.textContent; b.dataset.sure = 1; b.textContent = "Confirmer la suppression";
    setTimeout(() => { delete b.dataset.sure; b.textContent = t; }, 4000);
    return false;
  };

  async function openAdmin() {
    const ok = await store.isAdmin();
    $("demo").hidden = !store.demo;
    $("login").hidden = ok; $("panel").hidden = !ok; $("logout").hidden = !ok || store.demo;
    if (!ok) return false;
    $("s-phone").value = settings.phone; $("s-mail").value = settings.email;
    await reloadCars(); await reloadTarifs();
    return true;
  }
  $("login").onsubmit = errIn("l-err", async () => {
    await store.login($("l-mail").value.trim(), $("l-pass").value);
    $("l-pass").value = "";
    if (!await openAdmin()) { await store.logout(); throw new Error("Ce compte n'est pas administrateur."); }
  });
  $("logout").onclick = async () => { await store.logout(); await reloadCars(); openAdmin(); };

  document.querySelectorAll("[data-tab]").forEach(b => b.onclick = () => {
    document.querySelectorAll("[data-tab]").forEach(x => { x.setAttribute("aria-selected", x === b); $(x.dataset.tab).hidden = x !== b; });
  });

  // -- Véhicules
  async function reloadCars() {
    cars = await store.cars();
    renderSite();
    $("c-list").innerHTML = cars.length ? cars.map(c => `<article class="ligne"><img src="${esc(c.image_url)}" alt="">
      <div><h3>${esc(c.name)}</h3><p>${esc(c.info)}${c.active ? "" : `${c.info ? ", " : ""}masqué`}</p></div>
      <div class="acts"><button class="lien" data-edit="${esc(c.id)}">Modifier</button><button class="lien" data-del="${esc(c.id)}">Supprimer</button></div></article>`).join("")
      : "<p>Aucun véhicule. Ajoutez le premier avec le formulaire.</p>";
  }
  // Réduit la photo avant l'envoi (les photos de téléphone pèsent plusieurs Mo).
  async function shrink(file) {
    const url = URL.createObjectURL(file);
    try {
      const im = new Image(); im.src = url;
      await im.decode().catch(() => { throw new Error("Image illisible. Utilisez une photo JPG, PNG ou WebP."); });
      const k = Math.min(1, (store.demo ? 900 : 1400) / Math.max(im.naturalWidth, im.naturalHeight)), cv = document.createElement("canvas");
      cv.width = Math.round(im.naturalWidth * k); cv.height = Math.round(im.naturalHeight * k);
      const x = cv.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, cv.width, cv.height); x.drawImage(im, 0, 0, cv.width, cv.height);
      return await new Promise(ok => cv.toBlob(ok, "image/jpeg", .82));
    } finally { URL.revokeObjectURL(url); }
  }
  const preview = src => { $("c-prev").hidden = !src; $("c-hint").textContent = src ? "Changer l'image" : "Choisir une image, ou la déposer ici"; if (src) $("c-prev").src = src; };
  async function pick(file) {
    if (!file) return;
    $("c-err").textContent = "";
    try { photo = await shrink(file); preview(URL.createObjectURL(photo)); } catch (x) { $("c-err").textContent = message(x); }
  }
  $("c-file").onchange = e => { pick(e.target.files[0]); e.target.value = ""; };
  $("c-drop").ondragover = e => { e.preventDefault(); $("c-drop").classList.add("on"); };
  $("c-drop").ondragleave = () => $("c-drop").classList.remove("on");
  $("c-drop").ondrop = e => { e.preventDefault(); $("c-drop").classList.remove("on"); pick(e.dataTransfer.files[0]); };

  function carForm(car) {
    editing = car; photo = null; $("c-form").reset(); $("c-err").textContent = ""; preview(car?.image_url);
    $("c-titre").textContent = car ? "Modifier le véhicule" : "Ajouter un véhicule";
    $("c-save").textContent = car ? "Enregistrer" : "Ajouter le véhicule";
    $("c-cancel").hidden = !car;
    if (car) { $("c-name").value = car.name; $("c-info").value = car.info || ""; $("c-active").checked = car.active; }
  }
  $("c-cancel").onclick = () => carForm(null);
  $("c-form").onsubmit = errIn("c-err", async () => {
    const name = $("c-name").value.trim();
    if (!photo && !editing) throw new Error("Ajoutez une image du véhicule.");
    if (!name) throw new Error("Écrivez le nom du véhicule.");
    const was = editing;
    await store.saveCar({ ...(editing || {}), name, info: $("c-info").value.trim(), active: $("c-active").checked }, photo);
    carForm(null); await reloadCars();
    toast(was ? "Véhicule modifié." : "Véhicule ajouté au site.");
  });
  $("c-list").onclick = async e => {
    const b = e.target.closest("button"); if (!b) return;
    const car = cars.find(c => c.id === (b.dataset.edit || b.dataset.del));
    if (b.dataset.edit) { carForm(car); $("c-form").scrollIntoView({ block: "nearest" }); $("c-name").focus({ preventScroll: true }); }
    else if (sure(b)) try { await store.deleteCar(car); if (editing?.id === car.id) carForm(null); await reloadCars(); toast("Véhicule supprimé."); } catch (x) { toast(message(x)); }
  };

  // -- Tarifs
  // Une erreur s'affiche dans l'onglet sans bloquer le reste de l'admin.
  async function reloadTarifs() {
    try { tariffs = await store.tariffs(); }
    catch (x) { console.error("Tarifs non chargés", x); $("ta-list").innerHTML = `<p class="err">${esc(message(x))}</p>`; return; }
    fillPlaces(); renderDevis();
    $("ta-list").innerHTML = tariffs.length ? tariffs.map(t => `<article class="ligne tarif">
      <div><h3>${esc(t.origin)} → ${esc(t.destination)}</h3><p>${esc(SERVICES[t.service])}, <b>${money(t.price)}</b> ${esc(UNITES[t.unit])}</p></div>
      <div class="acts"><button class="lien" data-edit="${esc(t.id)}">Modifier</button><button class="lien" data-del="${esc(t.id)}">Supprimer</button></div></article>`).join("")
      : "<p>Aucun tarif. Sans tarif, le site affiche « Sur devis ».</p>";
  }
  // Suggestions : les mêmes lieux que sur le site.
  const suggestions = document.createElement("datalist");
  suggestions.id = "ta-lieux"; suggestions.innerHTML = options(LIEUX);
  $("ta-form").append(suggestions);
  for (const id of ["ta-origine", "ta-dest"]) $(id).setAttribute("list", suggestions.id);

  function tarifForm(t) {
    editingTarif = t; $("ta-form").reset(); $("ta-err").textContent = "";
    $("ta-titre").textContent = t ? "Modifier le tarif" : "Ajouter un tarif";
    $("ta-save").textContent = t ? "Enregistrer" : "Ajouter le tarif";
    $("ta-cancel").hidden = !t;
    if (t) { $("ta-service").value = t.service; $("ta-origine").value = t.origin; $("ta-dest").value = t.destination; $("ta-prix").value = t.price; $("ta-unite").value = t.unit; }
  }
  $("ta-cancel").onclick = () => tarifForm(null);
  $("ta-form").onsubmit = errIn("ta-err", async () => {
    const was = editingTarif, price = Number($("ta-prix").value);
    const row = { service: $("ta-service").value, origin: nomExact($("ta-origine").value), destination: nomExact($("ta-dest").value), price, unit: $("ta-unite").value };
    if (!row.origin) throw new Error("Écrivez le lieu de départ.");
    if (!row.destination) throw new Error("Écrivez la destination.");
    if (!(price > 0)) throw new Error("Écrivez un prix supérieur à 0.");
    await store.saveTariff(was ? { ...row, id: was.id } : row);
    tarifForm(null); await reloadTarifs();
    toast(was ? "Tarif modifié." : "Tarif ajouté au site.");
  });
  $("ta-list").onclick = async e => {
    const b = e.target.closest("button"); if (!b) return;
    const t = tariffs.find(x => String(x.id) === (b.dataset.edit || b.dataset.del));
    if (b.dataset.edit) { tarifForm(t); $("ta-form").scrollIntoView({ block: "nearest" }); $("ta-origine").focus({ preventScroll: true }); }
    else if (sure(b)) try { await store.deleteTariff(t.id); if (editingTarif?.id === t.id) tarifForm(null); await reloadTarifs(); toast("Tarif supprimé."); } catch (x) { toast(message(x)); }
  };

  // -- Réglages
  $("s-form").onsubmit = errIn("s-err", async () => {
    const s = { phone: $("s-phone").value.trim(), email: $("s-mail").value.trim() };
    if (!intl(s.phone)) throw new Error("Numéro incorrect : 8 chiffres pour la Tunisie, sinon avec l'indicatif.");
    await store.saveSettings(s); settings = s; renderContact(); renderDevis(); toast("Réglages enregistrés.");
  });

  // ================= DÉMARRAGE =================
  function route() {
    const adm = location.hash === "#admin", was = !$("admin").hidden;
    $("admin").hidden = !adm; $("site").hidden = adm;
    if (adm) { scrollTo(0, 0); openAdmin().catch(x => toast(message(x))); }
    else if (was) (document.getElementById(location.hash.slice(1)) || document.body).scrollIntoView();
  }
  (async () => {
    $("an").textContent = new Date().getFullYear();
    $("d-date").min = today();
    $("d-pers").innerHTML = nombres(30); $("d-jours").innerHTML = nombres(15);
    fillPlaces(); renderDevis();
    try {
      store = await window.storeReady;
      // Chargés à part : sans tarifs, le site marche et affiche « Sur devis ».
      store.tariffs().then(t => { tariffs = t; fillPlaces(); renderDevis(); }).catch(x => console.error("Tarifs non chargés", x));
      [cars, settings] = await Promise.all([
        store.cars().catch(x => { console.error("Véhicules non chargés", x); return []; }), store.settings()]);
      renderContact(); renderSite(); renderDevis(); route(); addEventListener("hashchange", route);
    } catch (x) {
      console.error(x);
      toast("Impossible de charger le site. Vérifiez votre connexion, puis rechargez la page.");
    }
  })();
}
