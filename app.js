/* Démo Résidence Léane : façade cliquable du bâtiment A.
   Étages tracés sur la perspective côté rue (image d'origine 3000 x 2000),
   d'une ligne de balcon à la suivante. Le 5e est dans la toiture mansardée. */
(function () {
  var ETAGES = [
    { n: 5, nom: "5e étage", court: "5e", pts: [[1000, 312], [2335, 51], [2335, 334], [1000, 510]] },
    { n: 4, nom: "4e étage", court: "4e", pts: [[1000, 510], [2335, 334], [2335, 599], [1000, 727]] },
    { n: 3, nom: "3e étage", court: "3e", pts: [[1000, 727], [2335, 599], [2335, 880], [1000, 937]] },
    { n: 2, nom: "2e étage", court: "2e", pts: [[1000, 937], [2335, 880], [2335, 1148], [1000, 1154]] },
    { n: 1, nom: "1er étage", court: "1er", pts: [[1000, 1154], [2335, 1148], [2335, 1441], [1000, 1383]] },
    { n: 0, nom: "Rez-de-chaussée", court: "RDC", pts: [[1000, 1383], [2335, 1441], [2335, 1836], [1000, 1658]] }
  ];
  var NS = "http://www.w3.org/2000/svg";
  var LOTS = window.LOTS || [];
  var $ = function (id) { return document.getElementById(id); };
  var svg = $("facade-svg"), bulle = $("bulle"), choisi = null;
  var CALME = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  function pluriel(n, mot) { return n + " " + mot + (n > 1 ? "s" : ""); }

  function m2(v) { return v.toFixed(2).replace(".", ",") + " m²"; }
  function lotsDe(n, fusion) { return LOTS.filter(function (l) { return l.etage === n && !!l.fusion === !!fusion; }); }
  function dispo(n) { return lotsDe(n).filter(function (l) { return l.statut === "Disponible"; }).length; }
  function classeStatut(s) { return s === "Disponible" ? "dispo" : s === "Réservé" ? "reserve" : s === "Vendu" ? "vendu" : "demande"; }
  function exterieurs(l) {
    return l.exterieurs.map(function (e) { return e[0].replace(/\s\d$/, "") + " " + m2(e[1]); }).join(" + ");
  }

  /* Bandes d'étage sur la façade */
  ETAGES.forEach(function (e) {
    var p = document.createElementNS(NS, "polygon");
    p.setAttribute("points", e.pts.map(function (q) { return q.join(","); }).join(" "));
    p.setAttribute("class", "bande");
    p.setAttribute("tabindex", "0");
    p.setAttribute("role", "button");
    p.setAttribute("aria-label", e.nom + ", " + pluriel(lotsDe(e.n).length, "logement"));
    p.dataset.n = e.n;
    p.addEventListener("mouseenter", function (ev) { montrerBulle(e, ev); });
    p.addEventListener("mousemove", function (ev) { placerBulle(ev); });
    p.addEventListener("mouseleave", function () { bulle.hidden = true; });
    p.addEventListener("click", function () { choisir(e.n, false); ouvrir3D(e); });
    p.addEventListener("keydown", function (ev) { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); choisir(e.n, false); ouvrir3D(e); } });
    svg.appendChild(p);
  });

  /* Boutons d'étage (utiles au téléphone) */
  var nav = $("etages");
  ETAGES.forEach(function (e) {
    var b = document.createElement("button");
    b.type = "button";
    b.className = "etages__bouton";
    b.dataset.n = e.n;
    b.innerHTML = "<span>" + e.court + "</span><small>" + dispo(e.n) + " dispo.</small>";
    b.addEventListener("click", function () { choisir(e.n, false); ouvrir3D(e); });
    nav.appendChild(b);
  });

  /* Passage à la 3D : la façade zoome sur l'étage, puis la maquette prend le relais */
  var cadre = document.querySelector(".facade__cadre"), zoom = document.getElementById("facade-zoom");
  function ouvrir3D(e) {
    // la 3D n'est pas prête (module ou réseau lent) : le clic montre quand même les logements de l'étage
    if (!window.__leane || !window.gsap) { choisir(e.n, true); return; }
    var cx = 0, cy = 0;
    e.pts.forEach(function (q) { cx += q[0] / 4; cy += q[1] / 4; });
    bulle.hidden = true;
    zoom.style.transformOrigin = (cx / 30).toFixed(2) + "% " + (cy / 20).toFixed(2) + "%";
    cadre.scrollIntoView({ block: "center", behavior: CALME ? "auto" : "smooth" });
    if (CALME) { window.__leane.ouvrir(e.n); return; }
    window.gsap.timeline()
      .to(zoom, { scale: 3.4, duration: 1.0, ease: "power2.in" })
      .to(zoom, { filter: "blur(6px)", duration: 0.5 }, 0.6)
      .add(function () { window.__leane.ouvrir(e.n); }, 0.75)
      .set(zoom, { scale: 1, filter: "none" }, 2.2);
  }
  var bq = document.getElementById("ouvrir-quartier");
  [bq, document.getElementById("ouvrir-quartier-2")].forEach(function (b) { if (b) b.addEventListener("click", function () { if (window.__leane) window.__leane.quartier(); }); });
  document.addEventListener("vue3d:fermee", function () { window.gsap.set(zoom, { scale: 1, filter: "none" }); });

  function montrerBulle(e, ev) {
    var n = lotsDe(e.n).length;
    bulle.innerHTML = "<strong>" + e.nom + "</strong><span>" + pluriel(n, "logement") + " · " + pluriel(dispo(e.n), "disponible") + "</span>";
    bulle.hidden = false;
    placerBulle(ev);
  }
  function placerBulle(ev) {
    var r = svg.getBoundingClientRect();
    var x = ev.clientX - r.left, y = ev.clientY - r.top;
    bulle.style.left = Math.min(Math.max(x, 90), r.width - 90) + "px";
    bulle.style.top = Math.max(y - 16, 40) + "px";
  }

  function carte(l) {
    var b = document.createElement("button");
    b.type = "button";
    b.className = "lot lot--" + classeStatut(l.statut);
    b.innerHTML =
      '<span class="lot__haut"><span class="lot__id">' + l.id + '</span><span class="lot__type">' + l.type + "</span></span>" +
      '<span class="lot__surface">' + m2(l.hab) + "</span>" +
      '<span class="lot__ext">' + exterieurs(l) + "</span>" +
      '<span class="lot__statut"><i class="pastille pastille--' + classeStatut(l.statut) + '"></i>' + l.statut + "</span>";
    b.addEventListener("click", function () { ouvrir(l); });
    return b;
  }

  function choisir(n, defiler) {
    choisi = n;
    var e = ETAGES.filter(function (x) { return x.n === n; })[0];
    [].forEach.call(svg.querySelectorAll(".bande"), function (p) { p.classList.toggle("bande--choisie", +p.dataset.n === n); });
    [].forEach.call(nav.children, function (b) { b.setAttribute("aria-pressed", +b.dataset.n === n ? "true" : "false"); });
    var ls = lotsDe(n);
    $("etage-sur").textContent = "Bâtiment A · " + pluriel(ls.length, "logement") + " · " + pluriel(dispo(n), "disponible");
    $("etage-titre").textContent = e.nom;
    var box = $("lots"); box.innerHTML = "";
    ls.forEach(function (l) { box.appendChild(carte(l)); });
    var vs = lotsDe(n, true), vbox = $("lots-variantes");
    vbox.innerHTML = "";
    vs.forEach(function (l) { vbox.appendChild(carte(l)); });
    $("variantes").hidden = vs.length === 0;
    if (defiler) $("etage").scrollIntoView({ behavior: CALME ? "auto" : "smooth", block: "start" });
  }

  /* Fiche d'un lot */
  var fiche = $("fiche");
  function ouvrir(l) {
    var e = ETAGES.filter(function (x) { return x.n === l.etage; })[0];
    $("fiche-etage").textContent = "Bâtiment A · " + e.nom + (l.fusion ? " · configuration sur mesure" : "");
    $("fiche-titre").textContent = "Lot " + l.id + " · " + l.type;
    var st = $("fiche-statut");
    st.className = "fiche__statut fiche__statut--" + classeStatut(l.statut);
    st.textContent = l.statut + (l.fusion || l.reel ? "" : " (fictif)");
    $("fiche-hab").textContent = m2(l.hab);
    $("fiche-prix").textContent = window.prixTexte ? window.prixTexte(l) : "Sur demande";
    $("fiche-ext").textContent = exterieurs(l);
    var img = $("fiche-plan");
    img.src = "assets/plans/" + l.img + ".jpg";
    img.alt = "Plan de vente du lot " + l.id;
    $("fiche-plan-lien").href = img.src;
    var tb = $("fiche-pieces"); tb.innerHTML = "";
    l.pieces.filter(function (p) { return !/^vmc/i.test(p[0]); }).forEach(function (p) {
      var tr = document.createElement("tr");
      tr.innerHTML = "<th>" + p[0] + "</th><td>" + m2(p[1]) + "</td>";
      tb.appendChild(tr);
    });
    if (fiche.showModal) fiche.showModal(); else fiche.setAttribute("open", "");
  }
  $("fiche-fermer").addEventListener("click", function () { fiche.close(); });
  fiche.addEventListener("click", function (ev) { if (ev.target === fiche) fiche.close(); });

  // l'espace promoteur a changé un statut ou un prix : on rafraîchit la liste et les compteurs
  document.addEventListener("lots:maj", function () {
    [].forEach.call(nav.children, function (b) { b.querySelector("small").textContent = dispo(+b.dataset.n) + " dispo."; });
    if (choisi !== null) choisir(choisi, false);
  });
  window.__fiche = ouvrir;   // pour plus.js (recherche, comparateur, lien direct vers un lot)
  choisir(1, false);
})();
