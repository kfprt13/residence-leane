/* Fonctions reprises de la démo « Résidence Les Allées » : recherche par critères, comparateur, demande par lot,
   fiche PDF, lien direct vers un lot, et dans l'espace promoteur : indicateurs, demandes reçues, exports CSV.
   Ce fichier s'ajoute aux autres sans les modifier : il crée lui-même ses blocs dans la page.
   Publié sur claude.ai, les demandes vont dans la base de la page (collection « demandes ») ; en local, dans ce navigateur. */
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var LOTS = window.LOTS || [];
  var NOMS = ["Rez-de-chaussée", "1er étage", "2e étage", "3e étage", "4e étage", "5e étage"];
  var NB = " ";
  function el(tag, attrs, html) { var e = document.createElement(tag); for (var k in attrs || {}) e.setAttribute(k, attrs[k]); if (html != null) e.innerHTML = html; return e; }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function m2(v) { return v.toFixed(2).replace(".", ",") + NB + "m²"; }
  function euros(v) { return v ? String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, NB) + NB + "€" : "Sur demande"; }
  function lot(id) { var c = String(id).replace(/[^A-Za-z0-9]/g, ""); return LOTS.filter(function (l) { return l.id.replace(/[^A-Za-z0-9]/g, "") === c; })[0]; }
  function cls(s) { return s === "Disponible" ? "dispo" : s === "Réservé" ? "reserve" : s === "Vendu" ? "vendu" : "demande"; }
  function exts(l) { return (l.exterieurs || []).map(function (e) { return e[0].replace(/\s\d$/, "") + " " + m2(e[1]); }).join(" + ") || "Aucun"; }
  function typesExt(l) { return (l.exterieurs || []).map(function (e) { return e[0].replace(/\s\d$/, "").toLowerCase(); }); }
  function ouvrirFiche(l) { if (window.__fiche) window.__fiche(l); }
  function modale(d) { if (d.showModal) d.showModal(); else d.setAttribute("open", ""); }
  function calme() { return window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches; }

  /* ---------- Base (publiée) ou navigateur (local) ---------- */
  var DB = null, PEUT = true, pret = Promise.resolve();
  if (window.claude && window.claude.use) {
    pret = Promise.all([window.claude.use("db"), window.claude.use("user")]).then(function (r) {
      DB = r[0]; PEUT = false;
      return Promise.resolve(r[1] ? r[1].canEdit() : false).then(function (v) { PEUT = !!v; });
    }).catch(function () { DB = null; PEUT = true; });
  }
  function lireLocal() { try { return JSON.parse(localStorage.getItem("leane-demandes") || "[]"); } catch (e) { return []; } }
  function ecrireLocal(t) { try { localStorage.setItem("leane-demandes", JSON.stringify(t)); } catch (e) {} }
  function telecharger(nom, texte, type) {
    var blob = new Blob([texte], { type: type || "text/csv;charset=utf-8" });
    function lien() { var a = el("a", { href: URL.createObjectURL(blob), download: nom }); document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500); }
    if (window.claude && window.claude.use) {
      return window.claude.use("downloads").then(function (d) { if (d) return d.save({ filename: nom, data: blob }); lien(); }).catch(function () {});
    }
    lien(); return Promise.resolve();
  }

  /* ---------- Demande par lot ---------- */
  var dlg = el("dialog", { "class": "plus-dialogue", id: "demande", "aria-labelledby": "demande-titre" },
    '<button type="button" class="fiche__fermer" data-fermer aria-label="Fermer">×</button>' +
    '<form id="demande-form" novalidate>' +
    '<p class="etiquette" id="demande-sur"></p><h3 id="demande-titre">Votre demande</h3>' +
    '<label>Vous souhaitez<select name="motif"><option>Être rappelé</option><option>Recevoir le plan par e-mail</option><option>Visiter le bureau de vente</option><option>Être prévenu si le lot se libère</option></select></label>' +
    '<label>Nom et prénom<input name="nom" autocomplete="name" required></label>' +
    '<label>E-mail<input name="email" type="email" autocomplete="email" inputmode="email" required></label>' +
    '<label>Téléphone<input name="tel" type="tel" autocomplete="tel" inputmode="tel"></label>' +
    '<label>Message (facultatif)<textarea name="message" rows="3"></textarea></label>' +
    '<label class="plus-piege" aria-hidden="true">Ne pas remplir<input name="site" tabindex="-1" autocomplete="off"></label>' +
    '<label class="plus-case"><input type="checkbox" name="accord" required><span>J’accepte que ces informations servent à me recontacter au sujet de ce logement.</span></label>' +
    '<p class="plus-erreur" id="demande-erreur" role="alert"></p>' +
    '<button type="submit" class="bouton bouton--plein">Envoyer la demande</button>' +
    '<p class="fiche__note">Démonstration' + NB + ': la demande est enregistrée dans l’espace promoteur de cette maquette. Rien n’est transmis à Mendes Promotion.</p>' +
    '</form><div id="demande-merci" hidden><p class="etiquette">C’est noté</p><h3>Merci, votre demande est enregistrée.</h3><p>Dans la version en service, le conseiller du programme la reçoit aussitôt et vous rappelle.</p><button type="button" class="bouton" data-fermer>Fermer</button></div>');
  document.body.appendChild(dlg);
  var lotDemande = null;
  function demander(l) {
    lotDemande = l;
    $("demande-sur").textContent = l ? "Lot " + l.id + " · " + l.type + " · " + NOMS[l.etage] : "Résidence Léane";
    var f = $("demande-form"); f.reset(); f.hidden = false; $("demande-merci").hidden = true; $("demande-erreur").textContent = "";
    $("demande-merci").querySelector("h3").textContent = "Merci, votre demande est enregistrée.";
    $("demande-merci").querySelector("p:not(.etiquette)").textContent = "Dans la version en service, le conseiller du programme la reçoit aussitôt et vous rappelle.";
    if (l && l.statut === "Réservé") f.motif.value = "Être prévenu si le lot se libère";
    modale(dlg); f.nom.focus();
  }
  dlg.addEventListener("click", function (e) { if (e.target === dlg || e.target.closest("[data-fermer]")) dlg.close(); });
  $("demande-form").addEventListener("submit", function (e) {
    e.preventDefault();
    var f = e.target, err = $("demande-erreur");
    if (f.site.value) { dlg.close(); return; }                       // champ piège rempli : un robot
    var nom = f.nom.value.trim(), email = f.email.value.trim();
    if (nom.length < 2) { err.textContent = "Indiquez votre nom."; f.nom.focus(); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { err.textContent = "Vérifiez l’adresse e-mail."; f.email.focus(); return; }
    if (!f.accord.checked) { err.textContent = "Cochez la case d’accord pour envoyer."; f.accord.focus(); return; }
    var doc = { lot: lotDemande ? lotDemande.id : "", motif: f.motif.value, nom: nom.slice(0, 120), email: email.slice(0, 160), tel: f.tel.value.trim().slice(0, 40), message: f.message.value.trim().slice(0, 800), date: new Date().toISOString(), traitee: false };
    var bouton = f.querySelector("[type=submit]"); bouton.disabled = true; err.textContent = "";
    pret.then(function () {
      if (DB) return DB.collection("demandes").doc("d" + Date.now() + Math.random().toString(36).slice(2, 7)).set(doc);
      var t = lireLocal(); doc.id = "d" + Date.now(); t.push(doc); ecrireLocal(t);
    }).then(function () {
      f.hidden = true; $("demande-merci").hidden = false; $("demande-merci").querySelector("button").focus();
      document.dispatchEvent(new CustomEvent("demandes:maj"));
    }).catch(function () {
      // page ouverte en lecture seule (lien partagé) : on le dit, sans faire croire que la demande est partie
      f.hidden = true; var m = $("demande-merci"); m.hidden = false;
      m.querySelector("h3").textContent = "Démonstration en lecture seule";
      m.querySelector("p:not(.etiquette)").textContent = "Avec ce lien, la demande n’est pas enregistrée. Dans la version en service, elle arrive aussitôt dans l’espace promoteur, onglet «\u00a0Demandes\u00a0».";
      m.querySelector("button").focus();
    })
      .then(function () { bouton.disabled = false; });
  });
  function libelleDemande(l) { return l.statut === "Réservé" ? "Être prévenu" : "Être rappelé"; }

  /* ---------- Comparateur ---------- */
  var cmp = [];
  var barre = el("div", { "class": "plus-cmp", id: "cmp-barre", hidden: "" }, '<span id="cmp-texte"></span><button type="button" class="v-bouton" id="cmp-voir">Comparer</button><button type="button" class="v-bouton" id="cmp-vider">Vider</button>');
  document.body.appendChild(barre);
  var dcmp = el("dialog", { "class": "plus-dialogue plus-dialogue--large", id: "comparateur", "aria-labelledby": "cmp-titre" },
    '<button type="button" class="fiche__fermer" data-fermer aria-label="Fermer">×</button><p class="etiquette">Bâtiment A</p><h3 id="cmp-titre">Comparer les logements</h3><div class="plus-defile"><table class="plus-table" id="cmp-table"></table></div><p class="fiche__note">Surfaces indicatives · démonstration non contractuelle</p>');
  document.body.appendChild(dcmp);
  dcmp.addEventListener("click", function (e) { if (e.target === dcmp || e.target.closest("[data-fermer]")) dcmp.close(); });
  function dansCmp(l) { return cmp.indexOf(l.id) >= 0; }
  function basculerCmp(l) {
    var i = cmp.indexOf(l.id);
    if (i >= 0) cmp.splice(i, 1); else { if (cmp.length >= 3) cmp.shift(); cmp.push(l.id); }
    majCmp();
  }
  function majCmp() {
    barre.hidden = cmp.length === 0;
    $("cmp-texte").textContent = cmp.length + " logement" + (cmp.length > 1 ? "s" : "") + " à comparer" + NB + ": " + cmp.join(", ");
    $("cmp-voir").disabled = cmp.length < 2;
    $("cmp-voir").textContent = cmp.length < 2 ? "Ajoutez-en un autre" : "Comparer";
    [].forEach.call(document.querySelectorAll("[data-cmp]"), function (b) { var on = cmp.indexOf(b.dataset.cmp) >= 0; b.setAttribute("aria-pressed", on ? "true" : "false"); b.textContent = on ? "Retirer de la comparaison" : "Comparer"; });
    if (dcmp.open) tableCmp();
  }
  function tableCmp() {
    var ls = cmp.map(lot).filter(Boolean);
    var pm = ls.map(function (l) { return l.prix ? l.prix / l.hab : 0; }), bas = Math.min.apply(null, pm.filter(Boolean).concat([Infinity]));
    function ligne(t, f) { return "<tr><th>" + t + "</th>" + ls.map(function (l, i) { return "<td>" + f(l, i) + "</td>"; }).join("") + "</tr>"; }
    $("cmp-table").innerHTML =
      "<thead><tr><th></th>" + ls.map(function (l) { return "<th>Lot " + l.id + "</th>"; }).join("") + "</tr></thead><tbody>" +
      ligne("Type", function (l) { return l.type; }) +
      ligne("Étage", function (l) { return NOMS[l.etage]; }) +
      ligne("Surface habitable", function (l) { return m2(l.hab); }) +
      ligne("Chambres", function (l) { return l.chambres || 0; }) +
      ligne("Extérieur", function (l) { return exts(l); }) +
      ligne("Statut", function (l) { return '<i class="pastille pastille--' + cls(l.statut) + '"></i>' + l.statut; }) +
      ligne("Prix", function (l) { return euros(l.prix); }) +
      ligne("Prix au m²", function (l, i) { return pm[i] ? euros(pm[i]) + (pm[i] === bas && pm.filter(Boolean).length > 1 ? ' <small class="plus-bas">le plus bas</small>' : "") : "–"; }) +
      ligne("", function (l) { return '<button type="button" class="v-bouton" data-voir="' + l.id + '">Voir la fiche</button> <button type="button" class="v-bouton" data-retirer="' + l.id + '">Retirer</button>'; }) + "</tbody>";
  }
  $("cmp-voir").addEventListener("click", function () { tableCmp(); modale(dcmp); });
  $("cmp-vider").addEventListener("click", function () { cmp = []; majCmp(); });
  $("cmp-table").addEventListener("click", function (e) {
    var r = e.target.closest("[data-retirer]"), v = e.target.closest("[data-voir]");
    if (r) { basculerCmp(lot(r.dataset.retirer)); if (cmp.length < 2) dcmp.close(); }
    if (v) { dcmp.close(); ouvrirFiche(lot(v.dataset.voir)); }
  });

  /* ---------- Boutons ajoutés à la fiche et au panneau 3D ---------- */
  function actions(l, compact) {
    var d = el("div", { "class": "plus-actions" + (compact ? " plus-actions--compact" : "") });
    if (l.statut !== "Vendu") { var b = el("button", { type: "button", "class": "bouton" }, libelleDemande(l)); b.addEventListener("click", function () { demander(l); }); d.appendChild(b); }
    if (!l.fusion) { var c = el("button", { type: "button", "class": "bouton", "data-cmp": l.id, "aria-pressed": dansCmp(l) ? "true" : "false" }, dansCmp(l) ? "Retirer de la comparaison" : "Comparer"); c.addEventListener("click", function () { basculerCmp(l); }); d.appendChild(c); }
    if (!compact) { var p = el("button", { type: "button", "class": "bouton" }, "Télécharger la fiche PDF"); p.addEventListener("click", function () { fichePdf(l, p); }); d.appendChild(p); }
    return d;
  }
  var ficheTitre = $("fiche-titre");
  function majFiche() {
    var m = /Lot\s+(.+?)\s+·/.exec(ficheTitre.textContent || ""), l = m && lot(m[1]);
    var vieux = $("fiche").querySelector(".plus-actions"); if (vieux) vieux.remove();
    if (!l) return;
    var a = actions(l, false), note = $("fiche").querySelector(".fiche__note");
    note.parentNode.insertBefore(a, note);
    if (history.replaceState) history.replaceState(null, "", "#lot-" + l.id.replace(/\s/g, ""));
  }
  if (ficheTitre) new MutationObserver(majFiche).observe(ficheTitre, { childList: true, characterData: true, subtree: true });
  $("fiche").addEventListener("close", function () { if (history.replaceState && /^#lot-/.test(location.hash)) history.replaceState(null, "", location.pathname + location.search); });
  var panneau = $("v-panneau");
  if (panneau) new MutationObserver(function () {
    var h = panneau.querySelector("h3"), m = h && /Lot\s+(.+?)\s+·/.exec(h.textContent), l = m && lot(m[1]);
    if (!l || panneau.querySelector(".plus-actions")) return;
    panneau.appendChild(actions(l, true));
  }).observe(panneau, { childList: true });

  /* ---------- Recherche par critères ---------- */
  var F = { types: [], ext: "", surf: 0, budget: 0, dispo: false };
  var sec = el("section", { "class": "plus-recherche", id: "recherche", "aria-labelledby": "rech-titre" },
    '<div class="plus-recherche__tete"><div><p class="etiquette">Recherche</p><h2 id="rech-titre">Trouver <em>votre logement</em></h2></div><p class="plus-compte" id="rech-compte" aria-live="polite"></p></div>' +
    '<div class="plus-filtres">' +
    '<fieldset><legend>Typologie</legend><div class="plus-puces" id="rech-types"></div></fieldset>' +
    '<label>Extérieur<select id="rech-ext"><option value="">Indifférent</option><option value="balcon">Balcon</option><option value="terrasse">Terrasse</option><option value="loggia">Loggia</option><option value="jardin">Jardin</option></select></label>' +
    '<label>Surface minimale<select id="rech-surf"><option value="0">Indifférente</option><option value="40">40 m²</option><option value="60">60 m²</option><option value="80">80 m²</option><option value="100">100 m²</option></select></label>' +
    '<label id="rech-budget-bloc" hidden>Budget maximal<select id="rech-budget"></select></label>' +
    '<label class="plus-case"><input type="checkbox" id="rech-dispo"><span>Disponibles seulement</span></label>' +
    '<button type="button" class="v-bouton" id="rech-effacer">Effacer</button></div>' +
    '<div class="plus-resultats" id="rech-resultats"></div>');
  var ancre = $("etage");
  if (ancre) ancre.parentNode.insertBefore(sec, ancre);
  var types = []; LOTS.forEach(function (l) { if (!l.fusion && types.indexOf(l.type) < 0) types.push(l.type); }); types.sort();
  types.forEach(function (t) { var b = el("button", { type: "button", "aria-pressed": "false", "data-type": t }, t); $("rech-types").appendChild(b); });
  function actif() { return F.types.length || F.ext || F.surf || F.budget || F.dispo; }
  function convient(l) {
    if (l.fusion) return false;
    if (F.types.length && F.types.indexOf(l.type) < 0) return false;
    if (F.ext && typesExt(l).indexOf(F.ext) < 0) return false;
    if (F.surf && l.hab < F.surf) return false;
    if (F.budget && !(l.prix && l.prix <= F.budget)) return false;
    if (F.dispo && l.statut !== "Disponible") return false;
    return true;
  }
  function majBudget() {
    var prix = LOTS.filter(function (l) { return !l.fusion && l.prix; }).map(function (l) { return l.prix; });
    $("rech-budget-bloc").hidden = prix.length === 0;
    if (!prix.length) { F.budget = 0; return; }
    var max = Math.max.apply(null, prix), min = Math.min.apply(null, prix), pas = max > 600000 ? 100000 : 50000, h = '<option value="0">Indifférent</option>';
    for (var v = Math.ceil(min / pas) * pas; v < max + pas; v += pas) h += '<option value="' + v + '"' + (v === F.budget ? " selected" : "") + ">" + euros(v) + "</option>";
    $("rech-budget").innerHTML = h;
  }
  function majRecherche() {
    var res = LOTS.filter(convient), box = $("rech-resultats"), tot = LOTS.filter(function (l) { return !l.fusion; }).length;
    $("rech-compte").textContent = actif() ? res.length + " logement" + (res.length > 1 ? "s" : "") + " sur " + tot : tot + " logements dans le bâtiment A";
    $("rech-effacer").hidden = !actif();
    [].forEach.call(document.querySelectorAll("#etages [data-n]"), function (b) { b.classList.toggle("sans-resultat", !!actif() && !res.some(function (l) { return l.etage === +b.dataset.n; })); });
    if (!actif()) { box.innerHTML = ""; return; }
    if (!res.length) { box.innerHTML = '<p class="plus-vide">Aucun logement ne correspond. Retirez un critère pour élargir la recherche.</p>'; return; }
    box.innerHTML = "";
    res.forEach(function (l) {
      var r = el("div", { "class": "plus-ligne" });
      var b = el("button", { type: "button", "class": "plus-ligne__lot" }, '<span class="p-lot__id">' + l.id + '</span><span class="p-lot__type">' + l.type + "</span><span>" + NOMS[l.etage] + "</span><span>" + m2(l.hab) + '</span><span class="plus-ligne__ext">' + exts(l) + '</span><span><i class="pastille pastille--' + cls(l.statut) + '"></i>' + l.statut + "</span><span>" + euros(l.prix) + "</span>");
      b.addEventListener("click", function () { ouvrirFiche(l); });
      var c = el("button", { type: "button", "class": "v-bouton", "data-cmp": l.id, "aria-pressed": dansCmp(l) ? "true" : "false" }, dansCmp(l) ? "Retirer de la comparaison" : "Comparer");
      c.addEventListener("click", function () { basculerCmp(l); });
      r.appendChild(b); r.appendChild(c); box.appendChild(r);
    });
  }
  $("rech-types").addEventListener("click", function (e) {
    var b = e.target.closest("[data-type]"); if (!b) return;
    var i = F.types.indexOf(b.dataset.type); if (i >= 0) F.types.splice(i, 1); else F.types.push(b.dataset.type);
    b.setAttribute("aria-pressed", i >= 0 ? "false" : "true"); majRecherche();
  });
  $("rech-ext").addEventListener("change", function (e) { F.ext = e.target.value; majRecherche(); });
  $("rech-surf").addEventListener("change", function (e) { F.surf = +e.target.value; majRecherche(); });
  $("rech-budget").addEventListener("change", function (e) { F.budget = +e.target.value; majRecherche(); });
  $("rech-dispo").addEventListener("change", function (e) { F.dispo = e.target.checked; majRecherche(); });
  $("rech-effacer").addEventListener("click", function () {
    F = { types: [], ext: "", surf: 0, budget: 0, dispo: false };
    [].forEach.call($("rech-types").children, function (b) { b.setAttribute("aria-pressed", "false"); });
    $("rech-ext").value = ""; $("rech-surf").value = "0"; $("rech-budget").value = "0"; $("rech-dispo").checked = false; majRecherche();
  });

  /* ---------- Fiche PDF ---------- */
  function charger(src) { return new Promise(function (ok, ko) { var s = el("script", { src: src }); s.onload = ok; s.onerror = ko; document.head.appendChild(s); }); }
  function image(src) { return new Promise(function (ok, ko) { var i = new Image(); i.onload = function () { var c = document.createElement("canvas"); c.width = i.naturalWidth; c.height = i.naturalHeight; c.getContext("2d").drawImage(i, 0, 0); try { ok({ data: c.toDataURL("image/jpeg", 0.9), w: c.width, h: c.height }); } catch (e) { ko(e); } }; i.onerror = ko; i.src = src; }); }
  function fichePdf(l, bouton) {
    var avant = bouton.textContent; bouton.disabled = true; bouton.textContent = "Préparation…";
    var lib = window.jspdf ? Promise.resolve() : charger("https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js");
    return lib.then(function () { return image("assets/plans/" + l.img + ".jpg").catch(function () { return null; }); }).then(function (im) {
      var doc = new window.jspdf.jsPDF({ unit: "mm", format: "a4" }), W = 210, y = 18;
      doc.setFont("times", "normal"); doc.setFontSize(22); doc.text("Résidence Léane", 15, y);
      doc.setFontSize(10); doc.setFont("helvetica", "normal"); doc.setTextColor(120); doc.text("8 bis-10 boulevard du Midi · Le Raincy", 15, y + 6);
      doc.setTextColor(0); doc.setFontSize(16); doc.setFont("times", "normal"); doc.text("Lot " + l.id + " · " + l.type + " · " + NOMS[l.etage], 15, y + 17);
      doc.setDrawColor(201, 169, 110); doc.setLineWidth(0.5); doc.line(15, y + 20, W - 15, y + 20);
      y += 28;
      if (im) { var w = W - 30, h = Math.min(w * im.h / im.w, 125), w2 = h * im.w / im.h; doc.addImage(im.data, "JPEG", 15 + (w - w2) / 2, y, w2, h); y += h + 8; }
      doc.setFont("helvetica", "normal"); doc.setFontSize(11);
      [["Surface habitable", m2(l.hab)], ["Extérieur", exts(l)], ["Statut", l.statut + (l.reel ? "" : " (fictif)")], ["Prix", euros(l.prix)]].forEach(function (r) { doc.setTextColor(120); doc.text(r[0], 15, y); doc.setTextColor(0); doc.text(String(r[1]).replace(/ /g, " "), 70, y); y += 6; });
      y += 3; doc.setFontSize(10);
      (l.pieces || []).filter(function (p) { return !/^vmc/i.test(p[0]); }).forEach(function (p) { if (y > 275) return; doc.setTextColor(60); doc.text(p[0], 15, y); doc.text(m2(p[1]).replace(/ /g, " "), 100, y, { align: "right" }); y += 5; });
      doc.setFontSize(8); doc.setTextColor(130);
      doc.text("Document de démonstration non contractuel, préparé par Maquette Vive. Plan et surfaces : Mendes Promotion (24/11/2025), surfaces indicatives.", 15, 288, { maxWidth: W - 30 });
      return telecharger("Residence-Leane-lot-" + l.id.replace(/\s/g, "") + ".pdf", doc.output("arraybuffer"), "application/pdf");
    }).catch(function () { bouton.textContent = "PDF indisponible"; avant = "Télécharger la fiche PDF"; return new Promise(function (r) { setTimeout(r, 1800); }); })
      .then(function () { bouton.disabled = false; bouton.textContent = avant; });
  }

  /* ---------- Espace promoteur : indicateurs, demandes, exports ---------- */
  var boite = document.querySelector("#admin .admin__boite");
  if (boite) {
    var ind = el("div", { "class": "plus-indic", id: "plus-indic" });
    boite.insertBefore(ind, boite.querySelector(".admin__table"));
    var outils = el("div", { "class": "plus-outils" }, '<button type="button" class="v-bouton" id="exp-lots">Exporter les lots (CSV)</button><button type="button" class="v-bouton" id="prix-ex">Remplir avec des prix d’exemple</button><span id="prix-ex-etat" aria-live="polite"></span>');
    boite.appendChild(outils);
    var dem = el("div", { "class": "plus-demandes" }, '<div class="admin__barre"><div><p class="etiquette">Contacts</p><h3 id="dem-titre">Demandes reçues</h3></div><button type="button" class="v-bouton" id="exp-dem">Exporter les demandes (CSV)</button></div><p class="admin__mode" id="dem-mode"></p><div class="admin__table"><table><thead><tr><th>Date</th><th>Lot</th><th>Demande</th><th>Nom</th><th>Contact</th><th>Message</th><th>Traitée</th></tr></thead><tbody id="dem-corps"></tbody></table></div>');
    boite.appendChild(dem);
  }
  var DEMANDES = [];
  function indicateurs() {
    if (!$("plus-indic")) return;
    var ls = LOTS.filter(function (l) { return !l.fusion; }), pris = ls.filter(function (l) { return l.statut !== "Disponible"; });
    var mont = pris.reduce(function (s, l) { return s + (l.prix || 0); }, 0), stock = ls.filter(function (l) { return l.statut === "Disponible"; }).reduce(function (s, l) { return s + (l.prix || 0); }, 0);
    $("plus-indic").innerHTML = "<span><strong>" + Math.round(100 * pris.length / Math.max(1, ls.length)) + NB + "%</strong> commercialisé</span><span><strong>" + (mont ? euros(mont) : "–") + "</strong> réservé ou vendu</span><span><strong>" + (stock ? euros(stock) : "–") + "</strong> encore à vendre</span><span><strong>" + DEMANDES.filter(function (d) { return !d.traitee; }).length + "</strong> demande(s) à traiter</span>";
  }
  function rendreDemandes() {
    var c = $("dem-corps"); if (!c) return;
    $("dem-mode").textContent = DB ? (PEUT ? "" : "Seuls le propriétaire et les éditeurs de la page voient les demandes.") : "Mode local : les demandes sont gardées dans ce navigateur seulement.";
    var t = DEMANDES.slice().sort(function (a, b) { return a.date < b.date ? 1 : -1; });
    c.innerHTML = t.length ? "" : '<tr><td colspan="7">Aucune demande pour l’instant. Elles arrivent ici dès qu’un visiteur remplit le formulaire d’un logement.</td></tr>';
    t.forEach(function (d) {
      var j = new Date(d.date), tr = el("tr", { "data-id": d.id });
      tr.innerHTML = "<td>" + (isNaN(j) ? "" : j.toLocaleDateString("fr-FR") + " " + j.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })) + "</td><th>" + esc(d.lot) + "</th><td>" + esc(d.motif) + "</td><td>" + esc(d.nom) + "</td><td>" + esc(d.email) + (d.tel ? "<br>" + esc(d.tel) : "") + "</td><td>" + esc(d.message) + '</td><td><input type="checkbox" aria-label="Demande de ' + esc(d.nom) + ' traitée"' + (d.traitee ? " checked" : "") + (PEUT ? "" : " disabled") + "></td>";
      c.appendChild(tr);
    });
    indicateurs();
  }
  function chargerDemandes() {
    return pret.then(function () {
      if (!DB) { DEMANDES = lireLocal(); rendreDemandes(); return; }
      if (!PEUT) { DEMANDES = []; rendreDemandes(); return; }
      if (chargerDemandes.fait) return; chargerDemandes.fait = true;
      DB.collection("demandes").onSnapshot(function (s) { DEMANDES = s.docs.map(function (x) { var d = x.data() || {}; d.id = x.id; return d; }); rendreDemandes(); }, function () { rendreDemandes(); });
    });
  }
  if ($("dem-corps")) $("dem-corps").addEventListener("change", function (e) {
    var tr = e.target.closest("tr[data-id]"); if (!tr) return;
    var d = DEMANDES.filter(function (x) { return x.id === tr.dataset.id; })[0]; if (!d) return;
    d.traitee = e.target.checked;
    if (DB) DB.doc("demandes/" + d.id).update({ traitee: d.traitee }).catch(function () { e.target.checked = !d.traitee; d.traitee = !d.traitee; });
    else ecrireLocal(DEMANDES);
    indicateurs();
  });
  function csv(lignes) { return "﻿" + lignes.map(function (r) { return r.map(function (v) { v = String(v == null ? "" : v).replace(/ /g, " "); if (/^[=+\-@]/.test(v)) v = "'" + v; return /[";\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(";"); }).join("\r\n"); }
  if ($("exp-lots")) $("exp-lots").addEventListener("click", function () {
    telecharger("residence-leane-lots.csv", csv([["Lot", "Étage", "Type", "Surface habitable (m²)", "Extérieur", "Statut", "Prix (€)"]].concat(LOTS.filter(function (l) { return !l.fusion; }).map(function (l) { return [l.id, NOMS[l.etage], l.type, String(l.hab).replace(".", ","), exts(l), l.statut, l.prix || ""]; }))));
  });
  if ($("exp-dem")) $("exp-dem").addEventListener("click", function () {
    telecharger("residence-leane-demandes.csv", csv([["Date", "Lot", "Demande", "Nom", "E-mail", "Téléphone", "Message", "Traitée"]].concat(DEMANDES.map(function (d) { return [d.date, d.lot, d.motif, d.nom, d.email, d.tel, d.message, d.traitee ? "oui" : "non"]; }))));
  });
  // Prix d'exemple : pour montrer le budget, le comparateur et les indicateurs sans attendre la grille du promoteur
  if ($("prix-ex")) $("prix-ex").addEventListener("click", function () {
    var A = window.__admin || {}, etat = $("prix-ex-etat");
    if (!A.ecrire) { etat.textContent = "Indisponible."; return; }
    if (A.peut && !A.peut()) { etat.textContent = "Réservé au propriétaire et aux éditeurs."; return; }
    var p = Promise.resolve(), n = 0;
    LOTS.filter(function (l) { return !l.fusion && !l.prix; }).forEach(function (l) {
      var m2p = 6400 + 130 * l.etage + (l.hab < 45 ? 500 : l.hab > 80 ? -350 : 0);
      l.prix = Math.round((l.hab * m2p + (l.ext || 0) * 900) / 1000) * 1000; n++;
      p = p.then(function () { return A.ecrire(l); });
    });
    etat.textContent = n ? "Enregistrement…" : "Tous les lots ont déjà un prix.";
    p.then(function () { if (n) etat.textContent = n + " prix d’exemple enregistrés (fictifs, modifiables ligne par ligne)."; if (A.rendre) A.rendre(); }).catch(function () { etat.textContent = "Non enregistré. Réessayez."; });
  });
  var lienAdmin = $("admin-lien");
  if (lienAdmin) lienAdmin.addEventListener("click", function () { chargerDemandes(); });
  document.addEventListener("demandes:maj", function () { if (!DB) { DEMANDES = lireLocal(); rendreDemandes(); } });
  document.addEventListener("lots:maj", function () { majBudget(); majRecherche(); indicateurs(); if (dcmp.open) tableCmp(); });

  /* ---------- Lien direct vers un lot : …/#lot-A101 ---------- */
  function depuisLien() { var m = /^#lot-([A-Za-z0-9]+)/.exec(location.hash), l = m && lot(m[1]); if (l) ouvrirFiche(l); if (location.hash === "#admin" && window.__admin) { window.__admin.ouvrir(); chargerDemandes(); } }
  window.addEventListener("hashchange", depuisLien);

  // hauteur du bandeau « démonstration », pour que les écrans plein cadre s'ouvrent juste dessous
  function bandeau() { var b = document.querySelector(".bandeau-demo"); document.documentElement.style.setProperty("--bandeau", (b ? b.offsetHeight : 0) + "px"); window.dispatchEvent(new Event("leane:bandeau")); }
  bandeau(); window.addEventListener("resize", bandeau); if (document.fonts && document.fonts.ready) document.fonts.ready.then(bandeau);
  majBudget(); majRecherche(); majCmp(); chargerDemandes();
  setTimeout(depuisLien, 300);
  window.__plus = { demander: demander, comparer: basculerCmp, filtres: function () { return F; }, demandes: function () { return DEMANDES; }, pdf: fichePdf };
})();

/* Photos réalistes pendant la visite 3D : dans une pièce, on ouvre sa photo réaliste,
   puis on passe directement à la photo de la pièce suivante. */
window.visiteReelle = (function () {
  var PHOTOS = {
    "A 203": [
      { piece: "Pièce principale", nom: "Pièce principale", txt: "<b>20,44 m²</b> · cuisine ouverte", img: "assets/reel-A203-1.jpg", mini: "assets/reel-A203-1-mini.jpg" },
      { piece: "Pièce principale", nom: "Séjour", txt: "Baie vitrée sur la loggia", img: "assets/reel-A203-2.jpg", mini: "assets/reel-A203-2-mini.jpg" },
      { piece: "Loggia", nom: "Loggia", txt: "<b>6,03 m²</b> · plein air", img: "assets/reel-A203-6.jpg", mini: "assets/reel-A203-6-mini.jpg" },
      { piece: "Chambre", nom: "Chambre", txt: "<b>12,97 m²</b>", img: "assets/reel-A203-3.jpg", mini: "assets/reel-A203-3-mini.jpg" },
      { piece: "Chambre", nom: "Chambre", txt: "Grande fenêtre et rideaux", img: "assets/reel-A203-4.jpg", mini: "assets/reel-A203-4-mini.jpg" },
      { piece: "Sdb", nom: "Salle de bains", txt: "<b>4,98 m²</b> · baignoire", img: "assets/reel-A203-5.jpg", mini: "assets/reel-A203-5-mini.jpg" }
    ]
  };
  var liste = null, n = 0, regard = 50, face = "a", opts = {}, charge = {};
  function $(i) { return document.getElementById(i); }
  function precharger(id) { (PHOTOS[id] || []).forEach(function (p) { if (!charge[p.img]) { charge[p.img] = new Image(); charge[p.img].src = p.img; } }); }
  function premiere(id, piece) { var l = PHOTOS[id] || []; for (var i = 0; i < l.length; i++) if (l[i].piece === piece) return i; return -1; }
  function montrer(i, direct) {
    n = Math.max(0, Math.min(liste.length - 1, i)); regard = 50;
    var p = liste[n], cache = face === "a" ? "b" : "a", img = $("vr-img-" + cache), autre = $("vr-img-" + face);
    img.src = p.img; img.alt = p.nom + " en image réaliste"; img.style.objectPosition = "50% 50%";
    img.classList.add("vue"); autre.classList.remove("vue"); face = cache;
    $("vr-piece").innerHTML = '<span class="etiquette">' + p.nom + "</span>" + p.txt;
    $("vr-compte").textContent = (n + 1) + " / " + liste.length;
    $("vr-prec").disabled = n === 0; $("vr-suiv").disabled = n === liste.length - 1;
    $("vr-suivante").textContent = n === liste.length - 1 ? "Revoir depuis le début" : "Pièce suivante";
    if (opts.allerA && !direct) opts.allerA(p.piece);       // la visite 3D suit, derrière la photo
  }
  function ouvrir(id, piece, o) {
    if (!PHOTOS[id]) return false;
    liste = PHOTOS[id]; opts = o || {}; precharger(id);
    var i = premiere(id, piece); if (i < 0) i = 0;
    var vr = $("vr"); vr.classList.remove("a-bouge");
    $("vr-img-a").classList.remove("vue"); $("vr-img-b").classList.remove("vue");
    montrer(i, true);
    vr.hidden = false; void vr.offsetWidth; vr.classList.add("ouvert");
    setTimeout(function () { $("vr-suivante").focus(); }, 60);
    return true;
  }
  function fermer() {
    if (!liste) return; liste = null;
    var vr = $("vr"); vr.classList.remove("ouvert");
    setTimeout(function () { if (!liste) vr.hidden = true; }, 600);
    if (opts.ferme) opts.ferme();
  }
  function init() {
    if (init.fait || !$("vr")) return; init.fait = true;
    var cadre = $("vr-cadre"), x0 = null, r0 = 50;
    cadre.addEventListener("pointerdown", function (e) { x0 = e.clientX; r0 = regard; cadre.setPointerCapture(e.pointerId); });
    cadre.addEventListener("pointermove", function (e) {
      if (x0 == null) return;
      regard = Math.max(0, Math.min(100, r0 - (e.clientX - x0) / cadre.clientWidth * 120));
      $("vr-img-" + face).style.objectPosition = regard + "% 50%";
      if (Math.abs(e.clientX - x0) > 8) $("vr").classList.add("a-bouge");
    });
    ["pointerup", "pointercancel"].forEach(function (k) { cadre.addEventListener(k, function () { x0 = null; }); });
    $("vr-prec").addEventListener("click", function () { montrer(n - 1); });
    $("vr-suiv").addEventListener("click", function () { montrer(n + 1); });
    $("vr-suivante").addEventListener("click", function () { montrer(n < liste.length - 1 ? n + 1 : 0); });
    $("vr-quitter").addEventListener("click", fermer);
    $("vr").addEventListener("keydown", function (e) {
      if (/^Arrow|Escape/.test(e.key)) { e.stopPropagation(); e.preventDefault(); }
      if (e.key === "ArrowRight") montrer(n + 1);
      if (e.key === "ArrowLeft") montrer(n - 1);
      if (e.key === "Escape") fermer();
    });
  }
  if (document.readyState !== "loading") init(); else document.addEventListener("DOMContentLoaded", init);
  return {
    dispo: function (id) { return !!PHOTOS[id]; },
    aPhoto: function (id, piece) { return premiere(id, piece) >= 0; },
    mini: function (id, piece) { var i = premiere(id, piece); return i < 0 ? null : PHOTOS[id][i].mini; },
    precharger: precharger, ouvrir: ouvrir, fermer: fermer,
    ouvert: function () { return !!liste; }
  };
})();

/* Plan de vente : s'ouvre dans une visionneuse de la page (un nouvel onglet ne marche pas dans l'artefact).
   Molette ou boutons pour zoomer, glisser pour se déplacer, double-clic pour zoomer sur un point. */
(function () {
  var dlg = null, img, z = 1, x = 0, y = 0, prise = null;
  function poser() { img.style.transform = "translate(" + x + "px," + y + "px) scale(" + z + ")"; }
  function zoomer(k, cx, cy) {
    var r = img.parentNode.getBoundingClientRect(), nz = Math.max(1, Math.min(6, z * k));
    cx = cx == null ? r.width / 2 : cx - r.left; cy = cy == null ? r.height / 2 : cy - r.top;
    var ox = cx - r.width / 2, oy = cy - r.height / 2;
    x = ox - (ox - x) * nz / z; y = oy - (oy - y) * nz / z; z = nz;
    if (z === 1) { x = 0; y = 0; }
    poser();
  }
  function creer() {
    dlg = document.createElement("dialog");
    dlg.className = "plan-visio"; dlg.setAttribute("aria-labelledby", "plan-visio-titre");
    dlg.innerHTML = '<div class="plan-visio__tete"><p class="etiquette" id="plan-visio-titre"></p>' +
      '<div class="plan-visio__outils"><button type="button" class="v-bouton" data-z="0.8" aria-label="Dézoomer">−</button>' +
      '<button type="button" class="v-bouton" data-z="1.25" aria-label="Zoomer">+</button>' +
      '<button type="button" class="v-bouton" data-fermer>Fermer</button></div></div>' +
      '<div class="plan-visio__cadre"><img alt=""></div>' +
      '<p class="plan-visio__note">Plan de vente non contractuel · surfaces indicatives · molette ou boutons pour zoomer, glisser pour se déplacer</p>';
    document.body.appendChild(dlg);
    img = dlg.querySelector("img");
    var cadre = dlg.querySelector(".plan-visio__cadre");
    dlg.addEventListener("click", function (e) {
      var b = e.target.closest("button"); if (!b) return;
      if (b.hasAttribute("data-fermer")) dlg.close(); else zoomer(+b.dataset.z);
    });
    cadre.addEventListener("wheel", function (e) { e.preventDefault(); zoomer(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX, e.clientY); }, { passive: false });
    cadre.addEventListener("dblclick", function (e) { zoomer(z > 1.5 ? 1 / z : 2.5, e.clientX, e.clientY); });
    cadre.addEventListener("pointerdown", function (e) { prise = [e.clientX - x, e.clientY - y]; cadre.setPointerCapture(e.pointerId); });
    cadre.addEventListener("pointermove", function (e) { if (!prise || z === 1) return; x = e.clientX - prise[0]; y = e.clientY - prise[1]; poser(); });
    ["pointerup", "pointercancel"].forEach(function (k) { cadre.addEventListener(k, function () { prise = null; }); });
  }
  window.ouvrirPlan = function (src, titre) {
    if (!dlg) creer();
    z = 1; x = 0; y = 0; poser();
    img.src = src; img.alt = titre || "Plan de vente";
    dlg.querySelector("#plan-visio-titre").textContent = titre || "Plan de vente";
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute("open", "");
  };
  // tous les liens vers un plan de vente passent par la visionneuse
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest('a[href*="assets/plans/"]'); if (!a) return;
    e.preventDefault();
    var m = a.getAttribute("href").match(/([A-Z]\d+)\.jpg/);
    window.ouvrirPlan(a.getAttribute("href"), m ? "Plan de vente · lot " + m[1].replace(/^([A-Z])/, "$1 ") : "Plan de vente");
  }, true);
})();

/* Accueil : la maquette (intro + façade cliquable) apparaît au fil du défilement, après le bandeau de bienvenue */
(function () {
  var cibles = [].slice.call(document.querySelectorAll("#maquette .intro, #maquette .facade"));
  if (!cibles.length || (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches)) return;
  cibles.forEach(function (el) { el.classList.add("apparait"); });
  var prevu = false;
  function poser() {
    prevu = false;
    var h = window.innerHeight;
    cibles.forEach(function (el) {
      var r = el.getBoundingClientRect(), p = Math.max(0, Math.min(1, (h - r.top) / (h * 0.55)));
      var e = 1 - Math.pow(1 - p, 3);
      el.style.opacity = e; el.style.transform = "translateY(" + ((1 - e) * 60).toFixed(1) + "px) scale(" + (0.96 + 0.04 * e).toFixed(3) + ")";
    });
  }
  window.addEventListener("scroll", function () { if (!prevu) { prevu = true; requestAnimationFrame(poser); } }, { passive: true });
  window.addEventListener("resize", poser);
  poser();
})();

/* Accueil : le croquis de la résidence se dessine trait par trait, et le titre s'écrit lettre après lettre
   (chaque lettre tracée à la plume puis remplie d'encre). Démarre quand la police manuscrite est chargée. */
(function () {
  var b = document.getElementById("bienvenue"); if (!b) return;
  if ("scrollRestoration" in history) history.scrollRestoration = "manual";      // on arrive toujours sur l'écran noir
  if (!location.hash) window.scrollTo(0, 0);
  var calme = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  var svg = document.getElementById("plume"), cro = document.getElementById("croquis"), NS = "http://www.w3.org/2000/svg";
  var croquisPret = fetch("assets/croquis-leane.svg").then(function (r) { return r.ok ? r.text() : ""; }).then(function (t) {
    if (!t) return;
    cro.innerHTML = t;
    var ps = cro.querySelectorAll("path"), n = ps.length, D = 5.2;                 // tout le croquis en 5 s environ
    [].forEach.call(ps, function (p, i) { p.style.setProperty("--t", (0.2 + D * i / n).toFixed(3) + "s"); });
  }).catch(function () {});
  function ligne(txt, y, taille, or, t0) {
    var tmp = document.createElementNS(NS, "text");
    tmp.setAttribute("x", 600); tmp.setAttribute("y", y); tmp.setAttribute("text-anchor", "middle"); tmp.setAttribute("font-size", taille);
    tmp.style.visibility = "hidden"; tmp.textContent = txt; svg.appendChild(tmp);
    var t = t0, k = 0;
    for (var i = 0; i < txt.length; i++) {
      if (txt[i] === " ") { t += 0.12; continue; }
      var pos = tmp.getStartPositionOfChar(i);
      var e = document.createElementNS(NS, "text");
      e.setAttribute("x", pos.x.toFixed(1)); e.setAttribute("y", y); e.setAttribute("font-size", taille);
      if (or) e.setAttribute("class", "or");
      e.textContent = txt[i]; e.style.setProperty("--t", t.toFixed(2) + "s");
      svg.appendChild(e); t += 0.13; k++;
    }
    svg.removeChild(tmp);
    return t;
  }
  var parti = false;
  function ecrire() {
    if (parti) return; parti = true;
    var fin = ligne("Bienvenue dans la", 130, 118, false, 0.5);
    fin = ligne("Résidence Léane", 290, 138, true, fin + 0.25);
    croquisPret.then(function () { cro.classList.add("dessine"); });
    requestAnimationFrame(function () { [].forEach.call(svg.querySelectorAll("text"), function (e) { e.classList.add("trace"); }); });
    setTimeout(function () { b.classList.add("fini"); }, calme ? 0 : Math.max(fin + 0.8, 5.6) * 1000);
  }
  if (document.fonts && document.fonts.load) document.fonts.load('118px "Pinyon Script"').then(ecrire, ecrire);
  setTimeout(ecrire, 1800);
})();
