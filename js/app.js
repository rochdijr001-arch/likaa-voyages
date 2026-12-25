{
  const $ = id => document.getElementById(id);
  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const money = n => Number(n).toLocaleString("fr-FR", { maximumFractionDigits: 3 }) + " DT";
  const jours = n => n + (n > 1 ? " jours" : " jour");

  // ---- Dates (AAAA-MM-JJ, heure locale)
  const iso = d => [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, "0")).join("-");
  const plus = (s, n) => { const [y, m, d] = s.split("-").map(Number); return iso(new Date(y, m - 1, d + n)); };
  const today = () => iso(new Date());
  const nbDays = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
  const fr = s => s.split("-").reverse().join("/");
  const dateError = (a, b) =>
    !a || !b ? "Choisissez les deux dates." :
    a < today() ? "La date de départ est déjà passée." :
    b <= a ? "La date de retour doit être après la date de départ." : "";

  // ---- Téléphone : 8 chiffres = numéro tunisien, sinon indicatif obligatoire
  const intl = raw => {
    const s = String(raw).replace(/[^\d+]/g, ""), d = s.replace(/\D/g, "").replace(/^00/, "");
    if (/^\d{8}$/.test(s)) return "216" + d;
    return (/^(\+|00)/.test(s) || /^216\d{8}$/.test(d)) && d.length >= 9 && d.length <= 15 ? d : "";
  };
  const wa = (phone, text) => `https://wa.me/${intl(phone)}?text=${encodeURIComponent(text)}`;

  let store, cars = [], busy = [], resas = [], settings = {}, current = null, editing = null, photo = null;

  let toastT;
  const toast = t => { $("toast").textContent = t; clearTimeout(toastT); toastT = setTimeout(() => $("toast").textContent = "", 6000); };
  const message = e =>
    e?.code === "23P01" ? "Cette voiture est déjà confirmée sur ces dates." :
    /invalid login/i.test(e?.message) ? "E-mail ou mot de passe incorrect." :
    e?.message || "Erreur. Vérifiez votre connexion et réessayez.";
  const overlap = (r, a, b) => r.start_date < b && r.end_date > a;
  const isBusy = (car, a, b) => busy.some(r => r.car_id === car.id && overlap(r, a, b));

  // ================= SITE =================
  function renderSite() {
    const a = $("start").value, b = $("end").value, err = dateError(a, b), n = err ? 0 : nbDays(a, b);
    $("dates-err").textContent = err;
    $("nbj").textContent = n ? jours(n) : "–";
    $("periode").textContent = n ? `Du ${fr(a)} au ${fr(b)}` : "";
    const list = cars.filter(c => c.active);
    $("cars").innerHTML = list.length ? list.map(c => {
      const pris = n && isBusy(c, a, b);
      return `<article class="car"><img src="${esc(c.image_url)}" alt="${esc(c.name)}" loading="lazy"><div>
        <h3>${esc(c.name)}</h3>${c.info ? `<p class="info">${esc(c.info)}</p>` : ""}
        <p class="prix"><strong>${money(n ? c.price * n : c.price)}</strong><span>${n ? `${money(c.price)} × ${jours(n)}` : "par jour"}</span></p>
        <button class="btn" data-car="${esc(c.id)}" ${pris ? "disabled" : ""}>${pris ? "Déjà réservée à ces dates" : "Réserver"}</button></div></article>`;
    }).join("") : "<p>Aucune voiture disponible pour le moment. Contactez l'agence sur WhatsApp.</p>";
    $("sample").hidden = !list.some(c => c.sample);
  }

  function renderContact() {
    document.querySelectorAll("[data-wa]").forEach(l => l.href = wa(settings.phone, l.dataset.wa));
    $("f-wa").textContent = settings.phone;
    $("f-mail").textContent = settings.email;
    $("f-mail").href = "mailto:" + settings.email;
  }

  // Un changement de départ repousse le retour si besoin.
  const syncDates = (s, e) => {
    if (!s.value) return;
    e.min = plus(s.value, 1);
    if (e.value && e.value <= s.value) e.value = plus(s.value, 1);
  };
  $("start").oninput = () => { syncDates($("start"), $("end")); renderSite(); };
  $("end").oninput = renderSite;
  $("dates").onsubmit = e => { e.preventDefault(); if (!$("dates-err").textContent) $("voitures").scrollIntoView(); };

  $("cars").onclick = e => {
    const id = e.target.closest("[data-car]")?.dataset.car;
    current = cars.find(c => c.id === id);
    if (!current) return;
    $("r-img").src = current.image_url; $("r-img").alt = current.name;
    $("r-nom").textContent = current.name;
    $("r-start").value = $("start").value; $("r-end").value = $("end").value;
    $("r-err").textContent = "";
    syncDates($("r-start"), $("r-end"));
    renderResa();
    $("resa").showModal();
  };

  function renderResa() {
    const a = $("r-start").value, b = $("r-end").value, ok = !dateError(a, b), n = ok ? nbDays(a, b) : 0;
    $("r-calc").textContent = ok ? `${money(current.price)} × ${jours(n)}` : "Choisissez vos dates";
    $("r-total").textContent = ok ? money(current.price * n) : "–";
    const r = { car_id: current.id, car_name: current.name, start_date: a, end_date: b, days: n, price: current.price, total: current.price * n,
      client_name: $("r-client").value.trim(), client_phone: $("r-tel").value.trim(), place: $("r-lieu").value.trim() };
    if (ok) $("r-send").href = wa(settings.phone, [
      "Bonjour, je souhaite réserver une voiture.", "",
      `Voiture : *${r.car_name}*`, `Départ : ${fr(a)}`, `Retour : ${fr(b)}`,
      `Prix : ${money(r.price)} × ${jours(n)} = *${money(r.total)}*`, "",
      `Nom : ${r.client_name}`, `Téléphone : ${r.client_phone}`, r.place ? `Lieu de prise en charge : ${r.place}\n` : "",
      "Merci de me confirmer la réservation."
    ].join("\n").replace(/\n{3,}/g, "\n\n"));
    return r;
  }
  $("r-form").oninput = e => {
    if (e.target.id === "r-start") syncDates($("r-start"), $("r-end"));
    $("r-err").textContent = "";
    renderResa();
  };
  $("r-form").onsubmit = e => { e.preventDefault(); $("r-send").click(); };
  $("r-x").onclick = () => $("resa").close();
  $("resa").onclick = e => { if (e.target === $("resa")) $("resa").close(); };

  // Le lien s'ouvre normalement (pas de popup bloquée) et la demande est enregistrée en même temps.
  $("r-send").onclick = e => {
    const r = renderResa();
    const err = dateError(r.start_date, r.end_date) ||
      (isBusy(current, r.start_date, r.end_date) && "Cette voiture est déjà réservée à ces dates.") ||
      (!r.client_name && "Écrivez votre nom.") ||
      (!intl(r.client_phone) && "Numéro incorrect : 8 chiffres pour la Tunisie, sinon avec l'indicatif (+33…).");
    if (err) { e.preventDefault(); $("r-err").textContent = err; return; }
    store.reserve(r).catch(x => console.error("Réservation non enregistrée", x));
    $("start").value = r.start_date; $("end").value = r.end_date;
    syncDates($("start"), $("end")); renderSite();
    $("resa").close();
    toast("Appuyez sur Envoyer dans WhatsApp : l'agence vous répondra pour confirmer.");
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
    await reloadCars(); await reloadResas();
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
    if (b.dataset.tab === "t-resa") reloadResas().catch(x => toast(message(x)));
  });

  // -- Voitures
  async function reloadCars() {
    cars = await store.cars();
    renderSite();
    $("c-list").innerHTML = cars.length ? cars.map(c => `<article class="ligne"><img src="${esc(c.image_url)}" alt="">
      <div><h3>${esc(c.name)}</h3><p>${money(c.price)} par jour${c.active ? "" : ", masquée"}</p></div>
      <div class="acts"><button class="lien" data-edit="${esc(c.id)}">Modifier</button><button class="lien" data-del="${esc(c.id)}">Supprimer</button></div></article>`).join("")
      : "<p>Aucune voiture. Ajoutez la première avec le formulaire.</p>";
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
    $("c-titre").textContent = car ? "Modifier la voiture" : "Ajouter une voiture";
    $("c-save").textContent = car ? "Enregistrer" : "Ajouter la voiture";
    $("c-cancel").hidden = !car;
    if (car) { $("c-name").value = car.name; $("c-price").value = car.price; $("c-info").value = car.info || ""; $("c-active").checked = car.active; }
  }
  $("c-cancel").onclick = () => carForm(null);
  $("c-form").onsubmit = errIn("c-err", async () => {
    const name = $("c-name").value.trim(), price = Number($("c-price").value);
    if (!photo && !editing) throw new Error("Ajoutez une image de la voiture.");
    if (!name) throw new Error("Écrivez le nom de la voiture.");
    if (!(price > 0)) throw new Error("Écrivez un prix par jour supérieur à 0.");
    const was = editing;
    await store.saveCar({ ...(editing || {}), name, price, info: $("c-info").value.trim(), active: $("c-active").checked }, photo);
    carForm(null); await reloadCars();
    toast(was ? "Voiture modifiée." : "Voiture ajoutée au site.");
  });
  $("c-list").onclick = async e => {
    const b = e.target.closest("button"); if (!b) return;
    const car = cars.find(c => c.id === (b.dataset.edit || b.dataset.del));
    if (b.dataset.edit) { carForm(car); $("c-form").scrollIntoView({ block: "nearest" }); $("c-name").focus({ preventScroll: true }); }
    else if (sure(b)) try { await store.deleteCar(car); if (editing?.id === car.id) carForm(null); await reloadCars(); toast("Voiture supprimée."); } catch (x) { toast(message(x)); }
  };

  // -- Réservations
  const ETAT = { pending: "En attente", confirmed: "Confirmée", refused: "Refusée" };
  const reply = (r, ok) => wa(r.client_phone, ok
    ? `Bonjour ${r.client_name}, votre réservation est confirmée.\n\nVoiture : *${r.car_name}*\nDépart : ${fr(r.start_date)}\nRetour : ${fr(r.end_date)}\nTotal : *${money(r.total)}* (${jours(r.days)})\n\nLikaa Voyages`
    : `Bonjour ${r.client_name}, la voiture ${r.car_name} n'est malheureusement pas disponible du ${fr(r.start_date)} au ${fr(r.end_date)}. Souhaitez-vous d'autres dates ou une autre voiture ?\n\nLikaa Voyages`);
  async function reloadResas() {
    [resas, busy] = await Promise.all([store.reservations(), store.busy()]);
    renderSite();
    $("n-att").textContent = resas.filter(r => r.status === "pending").length || "";
    $("r-list").innerHTML = resas.length ? resas.map(r => `<article class="ligne resa">
      <div><span class="etat ${esc(r.status)}">${ETAT[r.status] || ""}</span><h3>${esc(r.car_name)}</h3><p>Du ${esc(fr(r.start_date))} au ${esc(fr(r.end_date))}<br><b>${money(r.total)}</b> pour ${jours(Number(r.days))}</p></div>
      <div><p><b>${esc(r.client_name)}</b><br>${esc(r.client_phone)}${r.place ? "<br>" + esc(r.place) : ""}</p></div>
      <div class="acts">${r.status === "pending"
        ? `<a class="btn" data-st="confirmed" data-id="${esc(r.id)}" href="${esc(reply(r, true))}" target="_blank" rel="noopener">Confirmer sur WhatsApp</a><a class="lien" style="display:flex;align-items:center" data-st="refused" data-id="${esc(r.id)}" href="${esc(reply(r, false))}" target="_blank" rel="noopener">Refuser</a>`
        : `${r.status === "confirmed" ? `<button class="lien" data-st="refused" data-id="${esc(r.id)}">Annuler la réservation</button>` : ""}<button class="lien" data-del="${esc(r.id)}">Supprimer</button>`}</div></article>`).join("")
      : "<p>Aucune réservation. Les demandes envoyées depuis le site apparaîtront ici.</p>";
  }
  $("r-list").onclick = async e => {
    const b = e.target.closest("[data-st],[data-del]"); if (!b) return;
    const r = resas.find(x => x.id === (b.dataset.id || b.dataset.del));
    if (b.dataset.st === "confirmed" && isBusy({ id: r.car_id }, r.start_date, r.end_date)) {
      e.preventDefault(); return toast("Cette voiture est déjà confirmée sur ces dates.");
    }
    try {
      if (b.dataset.del) { if (!sure(b)) return; await store.deleteReservation(r.id); }
      else await store.setStatus(r.id, b.dataset.st);
      await reloadResas();
    } catch (x) { toast(message(x)); }
  };
  $("refresh").onclick = () => reloadResas().then(() => toast("Liste à jour."), x => toast(message(x)));

  // -- Réglages
  $("s-form").onsubmit = errIn("s-err", async () => {
    const s = { phone: $("s-phone").value.trim(), email: $("s-mail").value.trim() };
    if (!intl(s.phone)) throw new Error("Numéro incorrect : 8 chiffres pour la Tunisie, sinon avec l'indicatif.");
    await store.saveSettings(s); settings = s; renderContact(); toast("Réglages enregistrés.");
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
    $("start").min = $("r-start").min = today();
    $("start").value = plus(today(), 1); $("end").value = plus(today(), 4);
    syncDates($("start"), $("end"));
    try {
      store = await window.storeReady;
      [cars, settings, busy] = await Promise.all([store.cars(), store.settings(), store.busy()]);
      renderContact(); renderSite(); route(); addEventListener("hashchange", route);
    } catch (x) {
      console.error(x);
      $("cars").innerHTML = "<p>Impossible de charger les voitures. Vérifiez votre connexion, puis rechargez la page.</p>";
    }
  })();
}
