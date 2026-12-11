/* Espace promoteur : statut et prix de chaque lot, modifiables sans toucher au site.
   Publié sur claude.ai : les valeurs vont dans la base de la page (collection « lots »), visibles par tous
   les visiteurs, modifiables par le propriétaire et les éditeurs. En local : enregistrées dans ce navigateur. */
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var LOTS = window.LOTS || [], DB = null, PEUT = false, LOCAL = false, filtre = "tous";
  var STATUTS = ["Disponible", "Réservé", "Vendu"], NOMS = ["Rez-de-chaussée", "1er étage", "2e étage", "3e étage", "4e étage", "5e étage"];
  var cle = function (id) { return id.replace(/[^A-Za-z0-9]/g, ""); };
  function m2(v) { return v.toFixed(2).replace(".", ",") + " m²"; }
  function euros(v) { return v ? String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, " ") + " €" : ""; }
  window.prixTexte = function (l) { return l && l.prix ? euros(l.prix) : "Sur demande"; };

  function appliquer(donnees) {      // donnees : { A101: { statut, prix } }
    var change = false;
    LOTS.forEach(function (l) {
      var d = donnees[cle(l.id)]; if (!d) return;
      if (d.statut && STATUTS.indexOf(d.statut) >= 0 && d.statut !== l.statut) { l.statut = d.statut; change = true; }
      var p = +d.prix || 0;
      if (p !== (l.prix || 0)) { l.prix = p; change = true; }
      l.reel = true;
    });
    document.dispatchEvent(new CustomEvent("lots:maj"));
    return change;
  }
  function lireLocal() { try { return JSON.parse(localStorage.getItem("leane-lots") || "{}"); } catch (e) { return {}; } }
  function ecrire(l) {
    var doc = { lot: l.id, statut: l.statut, prix: l.prix || 0, maj: new Date().toISOString() };
    l.reel = true;
    document.dispatchEvent(new CustomEvent("lots:maj"));
    if (DB) return DB.doc("lots/" + cle(l.id)).set(doc);
    var tout = lireLocal(); tout[cle(l.id)] = doc;
    try { localStorage.setItem("leane-lots", JSON.stringify(tout)); } catch (e) {}
    return Promise.resolve();
  }

  function rendre() {
    var corps = $("admin-corps"); if (!corps) return;
    var compte = { Disponible: 0, "Réservé": 0, Vendu: 0 };
    LOTS.forEach(function (l) { if (!l.fusion && compte[l.statut] !== undefined) compte[l.statut]++; });
    $("admin-bilan").innerHTML = STATUTS.map(function (s) { return "<span><strong>" + compte[s] + "</strong> " + s.toLowerCase() + (compte[s] > 1 ? "s" : "") + "</span>"; }).join("");
    $("admin-mode").textContent = DB ? (PEUT ? "Vos changements sont enregistrés et visibles tout de suite par les visiteurs." : "Lecture seule : seuls le propriétaire et les éditeurs de la page peuvent modifier.")
      : "Mode local : les changements sont gardés dans ce navigateur seulement.";
    var h = "";
    LOTS.filter(function (l) { return !l.fusion && (filtre === "tous" || l.statut === filtre); }).forEach(function (l) {
      h += '<tr data-lot="' + l.id + '"><th>' + l.id + "</th><td>" + NOMS[l.etage] + "</td><td>" + l.type + "</td><td>" + m2(l.hab) + "</td><td>" +
        '<select aria-label="Statut du lot ' + l.id + '"' + (PEUT ? "" : " disabled") + ">" + STATUTS.map(function (s) { return "<option" + (s === l.statut ? " selected" : "") + ">" + s + "</option>"; }).join("") + "</select></td><td>" +
        '<input type="number" inputmode="numeric" min="0" step="1000" placeholder="Sur demande" aria-label="Prix du lot ' + l.id + '" value="' + (l.prix || "") + '"' + (PEUT ? "" : " disabled") + '> €</td><td class="admin-ok" aria-live="polite"></td></tr>';
    });
    corps.innerHTML = h || '<tr><td colspan="7">Aucun lot dans ce filtre.</td></tr>';
  }
  function surChange(e) {
    var tr = e.target.closest("tr[data-lot]"); if (!tr || !PEUT) return;
    var l = LOTS.filter(function (x) { return x.id === tr.dataset.lot; })[0]; if (!l) return;
    l.statut = tr.querySelector("select").value;
    l.prix = Math.max(0, +tr.querySelector("input").value || 0);
    var ok = tr.querySelector(".admin-ok"); ok.classList.remove("admin-ok--erreur"); ok.textContent = "Enregistrement…";
    ecrire(l).then(function () { ok.textContent = "Enregistré"; setTimeout(function () { ok.textContent = ""; }, 1800); majBilan(); })
      .catch(function () { ok.classList.add("admin-ok--erreur"); ok.textContent = "Non enregistré. Réessayez."; });
  }
  function majBilan() {
    var compte = { Disponible: 0, "Réservé": 0, Vendu: 0 };
    LOTS.forEach(function (l) { if (!l.fusion && compte[l.statut] !== undefined) compte[l.statut]++; });
    $("admin-bilan").innerHTML = STATUTS.map(function (s) { return "<span><strong>" + compte[s] + "</strong> " + s.toLowerCase() + (compte[s] > 1 ? "s" : "") + "</span>"; }).join("");
  }
  // pendant que l'espace promoteur est ouvert, la page derrière n'est plus atteignable au clavier
  var ouvreur = null;
  function fond(inerte) { [].forEach.call(document.querySelectorAll(".bandeau-demo, .entete, main, .pied"), function (el) { el.inert = inerte; }); }
  function ouvrir() {
    if ($("admin").hidden) ouvreur = document.activeElement;
    $("admin").hidden = false; document.body.classList.add("admin-ouvert"); fond(true); rendre(); $("admin-fermer").focus();
  }
  function fermer() {
    if ($("admin").hidden) return;
    $("admin").hidden = true; document.body.classList.remove("admin-ouvert"); fond(false);
    if (ouvreur && ouvreur.focus) ouvreur.focus();
    ouvreur = null;
  }

  $("admin-lien").addEventListener("click", function (e) { e.preventDefault(); ouvrir(); });
  if ($("admin-lien-2")) $("admin-lien-2").addEventListener("click", ouvrir);
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !$("admin").hidden) fermer(); });
  $("admin-fermer").addEventListener("click", fermer);
  $("admin-corps").addEventListener("change", surChange);
  [].forEach.call(document.querySelectorAll("[data-filtre]"), function (b) {
    b.addEventListener("click", function () {
      filtre = b.dataset.filtre;
      [].forEach.call(document.querySelectorAll("[data-filtre]"), function (x) { x.setAttribute("aria-pressed", x === b ? "true" : "false"); });
      rendre();
    });
  });

  function local() { LOCAL = true; PEUT = true; appliquer(lireLocal()); rendre(); }
  var api = window.claude;
  if (!api || !api.use) { local(); window.__admin = { ouvrir: ouvrir, fermer: fermer, ecrire: ecrire, rendre: rendre, peut: function () { return PEUT; } }; return; }
  Promise.all([api.use("db"), api.use("user")]).then(function (r) {
    DB = r[0]; var U = r[1];
    if (!DB) { local(); return; }
    Promise.resolve(U ? U.canEdit() : false).then(function (v) { PEUT = !!v; rendre(); }).catch(function () {});
    var attente = setTimeout(function () { $("admin-mode").textContent = "La base ne répond pas encore : les valeurs affichées sont celles par défaut."; }, 10000);
    DB.collection("lots").onSnapshot(function (snap) {
      clearTimeout(attente);
      var d = {}; snap.docs.forEach(function (x) { d[x.id] = x.data() || {}; });
      appliquer(d);
      if (!$("admin").hidden && !document.activeElement.closest("#admin-corps")) rendre();
    }, function () { clearTimeout(attente); rendre(); });
  }).catch(local);
  window.__admin = { ouvrir: ouvrir, fermer: fermer, ecrire: ecrire, rendre: rendre, peut: function () { return PEUT; } };
})();
