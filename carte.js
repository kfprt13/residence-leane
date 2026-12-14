/* « Découvrir le quartier » : plan du vrai quartier (bâtiments et rues IGN BD TOPO sur 1,5 km, lieux OpenStreetMap), nord en haut.
   On zoome à la molette ou en pinçant, on se déplace en faisant glisser.
   Les temps de marche sont estimés : distance à vol d'oiseau majorée de 30 %, à 4,5 km/h. */
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var CATS = [
    { id: "transport", nom: "Transports", re: /^(gare|station|halt)$/ },
    { id: "ecole", nom: "Écoles", re: /^(school|college|kindergarten)$/ },
    { id: "commerce", nom: "Commerces", re: /^(supermarket|bakery|convenience|marketplace)$/ },
    { id: "sante", nom: "Santé", re: /^(pharmacy|doctors)$/ },
    { id: "service", nom: "Services", re: /^(bank|post_office|townhall)$/ },
    { id: "resto", nom: "Restaurants et cafés", re: /^(restaurant|cafe)$/ }
  ];
  var Q = null, P = null, cat = "transport", prete = false;
  // vue courante : centre (cx, cy) et demi-largeur R, en mètres (nord en haut)
  var V = { cx: 0, cy: 0, R: 300 }, RMIN = 70, RMAX = 760, RDEP = 300;
  function charger() {
    if (Q) return Promise.resolve(Q);
    var lire = function (u) { return fetch(u).then(function (r) { if (!r.ok) throw new Error(u); return r.json(); }); };
    return Promise.all([lire("donnees/quartier.json"), lire("donnees/etage1.json"), lire("donnees/plan-quartier.json")])
      .then(function (r) { Q = r[0]; Q.emprise = r[1].emprise; P = r[2]; return Q; });
  }
  function dessiner() {
    var N = Q.nord, E = [-N[1], N[0]];
    var c = [0, 0]; Q.emprise.forEach(function (p) { c[0] += p[0] / Q.emprise.length; c[1] += p[1] / Q.emprise.length; });
    var T = function (p) { var x = p[0] - c[0], z = p[1] - c[1]; return [(x * E[0] + z * E[1]), -(x * N[0] + z * N[1])]; };
    var pts = function (l) { return l.map(function (p) { var q = T(p); return q[0].toFixed(1) + "," + q[1].toFixed(1); }).join(" "); };
    var plat = function (f) { var l = []; for (var i = 0; i < f.length; i += 2) l.push([f[i], f[i + 1]]); return l; };
    var s = '<svg id="c-svg" role="img" aria-label="Plan du quartier, nord en haut">';
    s += '<rect x="-2000" y="-2000" width="4000" height="4000" class="c-fond"/>';
    P.parcs.forEach(function (p) { s += '<polygon class="c-parc" points="' + pts(p) + '"/>'; });
    P.rues.forEach(function (r) { s += '<polyline class="c-rue" stroke-width="' + r.w + '" points="' + pts(r.l) + '"/>'; });
    P.rails.forEach(function (l) { s += '<polyline class="c-rail" points="' + pts(l) + '"/>'; });
    s += '<g class="c-bats">';
    P.batiments.forEach(function (b) { s += '<polygon class="c-bat" points="' + pts(plat(b)) + '"/>'; });
    s += "</g>";
    // un nom par rue, posé sur son plus long tronçon
    var parNom = {};
    P.rues.forEach(function (r) {
      if (!r.n || r.w < 5 || r.l.length < 2) return;
      var a = T(r.l[0]), b = T(r.l[r.l.length - 1]), L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (!parNom[r.n] || parNom[r.n].L < L) parNom[r.n] = { a: a, b: b, m: T(r.l[Math.floor(r.l.length / 2)]), L: L };
    });
    s += '<g id="c-noms">';
    Object.keys(parNom).forEach(function (n) {
      var o = parNom[n], ang = Math.atan2(o.b[1] - o.a[1], o.b[0] - o.a[0]) * 180 / Math.PI; if (ang > 90) ang -= 180; if (ang < -90) ang += 180;
      var m = [(o.a[0] + o.b[0]) / 2, (o.a[1] + o.b[1]) / 2];
      s += '<text class="c-nom" data-l="' + o.L.toFixed(0) + '" data-t="translate(' + m[0].toFixed(1) + "," + m[1].toFixed(1) + ") rotate(" + ang.toFixed(1) + ')" text-anchor="middle" dy="-5">' + n.replace(/&/g, "&amp;") + "</text>";
    });
    s += "</g>";
    s += '<polygon class="c-res" points="' + pts(Q.emprise) + '"/>';
    s += '<g id="c-points"></g>';
    s += "</svg>";
    s += '<div class="c-boussole" aria-hidden="true"><svg viewBox="-12 -22 24 52"><path class="c-nord" d="M0 -18 L7 10 L0 5 L-7 10 Z"/><text class="c-nordt" text-anchor="middle" y="26">N</text></svg></div>';
    s += '<div class="c-echelle-html" aria-hidden="true"><span id="c-ech-txt">100 m</span><i id="c-ech-barre"></i></div>';
    s += '<div class="c-zoom"><button type="button" data-z="0.7" aria-label="Rapprocher">+</button><button type="button" data-z="1.43" aria-label="Éloigner">−</button><button type="button" data-z="0" aria-label="Recentrer sur la résidence">◎</button></div>';
    $("carte-plan").innerHTML = s;
    Q._T = T;
    brancherZoom();
    vue();
  }
  // applique la vue : cadre du plan, taille des textes et des pastilles constante à l'écran
  function vue() {
    var svg = $("c-svg"); if (!svg) return;
    V.R = Math.max(RMIN, Math.min(RMAX, V.R));
    var lim = RMAX - V.R * 0.3; V.cx = Math.max(-lim, Math.min(lim, V.cx)); V.cy = Math.max(-lim, Math.min(lim, V.cy));
    svg.setAttribute("viewBox", [V.cx - V.R, V.cy - V.R, 2 * V.R, 2 * V.R].map(function (v) { return v.toFixed(1); }).join(" "));
    var k = V.R / 330;
    [].forEach.call($("c-noms").children, function (t) {
      var vis = +t.dataset.l / k > 90;
      t.style.display = vis ? "" : "none";
      if (vis) t.setAttribute("transform", t.dataset.t + " scale(" + k.toFixed(3) + ")");
    });
    var px = svg.getBoundingClientRect().width || 600, mPx = 2 * V.R / px;
    var cible = 110 * mPx, pas = [10, 20, 50, 100, 200, 500].filter(function (x) { return x <= cible; }).pop() || 10;
    $("c-ech-txt").textContent = pas + " m"; $("c-ech-barre").style.width = (pas / mPx).toFixed(0) + "px";
    if (Q) rendrePoints();
  }
  function brancherZoom() {
    var svg = $("c-svg"), plan = $("carte-plan"), ptrs = {}, dep = null;
    var versMonde = function (x, y) { var r = svg.getBoundingClientRect(); return [V.cx - V.R + (x - r.left) / r.width * 2 * V.R, V.cy - V.R + (y - r.top) / r.height * 2 * V.R]; };
    var zoomer = function (f, x, y) {
      var avant = x == null ? [V.cx, V.cy] : versMonde(x, y);
      V.R *= f; V.R = Math.max(RMIN, Math.min(RMAX, V.R));
      if (x != null) { var apres = versMonde(x, y); V.cx += avant[0] - apres[0]; V.cy += avant[1] - apres[1]; }
      vue();
    };
    svg.addEventListener("wheel", function (e) { e.preventDefault(); zoomer(Math.exp(e.deltaY * 0.0015), e.clientX, e.clientY); }, { passive: false });
    svg.addEventListener("pointerdown", function (e) {
      ptrs[e.pointerId] = [e.clientX, e.clientY]; try { svg.setPointerCapture(e.pointerId); } catch (_) {}
      dep = null;
    });
    svg.addEventListener("pointermove", function (e) {
      if (!ptrs[e.pointerId]) return;
      var ids = Object.keys(ptrs), r = svg.getBoundingClientRect(), mpx = 2 * V.R / r.width;
      if (ids.length === 1) {
        var p0 = ptrs[e.pointerId]; V.cx -= (e.clientX - p0[0]) * mpx; V.cy -= (e.clientY - p0[1]) * mpx;
        ptrs[e.pointerId] = [e.clientX, e.clientY]; vue();
      } else if (ids.length === 2) {
        ptrs[e.pointerId] = [e.clientX, e.clientY];
        var a = ptrs[ids[0]], b = ptrs[ids[1]], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (dep) zoomer(dep / d, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
        dep = d;
      }
    });
    var fin = function (e) { delete ptrs[e.pointerId]; dep = null; };
    svg.addEventListener("pointerup", fin); svg.addEventListener("pointercancel", fin);
    plan.querySelector(".c-zoom").addEventListener("click", function (e) {
      var b = e.target.closest("[data-z]"); if (!b) return;
      if (+b.dataset.z === 0) { V.cx = 0; V.cy = 0; V.R = RDEP; vue(); } else zoomer(+b.dataset.z);
    });
    window.addEventListener("resize", function () { if (!$("carte").hidden) vue(); });
  }
  function lieuxDe(id) {
    var c = CATS.filter(function (x) { return x.id === id; })[0], vus = {};
    return Q.lieux.filter(function (l) { if (!c.re.test(l.t) || vus[l.n]) return false; vus[l.n] = 1; return true; }).slice(0, 8);
  }
  // pastilles numérotées ; un lieu hors du cadre reste sur le bord, en pointillé
  function rendrePoints() {
    var g = $("c-points"); if (!g) return;
    var k = V.R / 330, p = "", m = 14 * k;
    lieuxDe(cat).forEach(function (l, i) {
      var q = Q._T([l.x, l.z]), dx = q[0] - V.cx, dy = q[1] - V.cy, lim = V.R - m, dehors = Math.abs(dx) > lim || Math.abs(dy) > lim;
      if (dehors) { var f = lim / Math.max(Math.abs(dx), Math.abs(dy)); q = [V.cx + dx * f, V.cy + dy * f]; }
      p += '<g class="c-point' + (dehors ? " c-point--bord" : "") + '" transform="translate(' + q[0].toFixed(1) + "," + q[1].toFixed(1) + ") scale(" + k.toFixed(3) + ')"><circle r="11"/><text text-anchor="middle" dy="0.35em">' + (i + 1) + "</text></g>";
    });
    g.innerHTML = p;
  }
  function rendre() {
    // les boutons de catégorie ne sont créés qu'une fois : le focus clavier reste en place
    var cats = $("carte-cats");
    if (!cats.children.length) cats.innerHTML = CATS.map(function (c) { return '<button type="button" data-cat="' + c.id + '">' + c.nom + "</button>"; }).join("");
    [].forEach.call(cats.children, function (b) { b.setAttribute("aria-pressed", b.dataset.cat === cat ? "true" : "false"); });
    var h = "";
    lieuxDe(cat).forEach(function (l, i) { h += "<li><span class=\"c-num\">" + (i + 1) + "</span><span>" + l.n + "</span><strong>" + l.min + " min</strong></li>"; });
    rendrePoints();
    $("carte-liste").innerHTML = h || '<li class="carte__vide">Aucun lieu relevé dans cette catégorie.</li>';
  }
  // pendant que le plan est ouvert, la page derrière n'est plus atteignable au clavier
  var ouvreur = null;
  function fond(inerte) { [].forEach.call(document.querySelectorAll(".bandeau-demo, .entete, main, .pied"), function (el) { el.inert = inerte; }); }
  function ouvrir() {
    if ($("carte").hidden) ouvreur = document.activeElement;
    $("carte").hidden = false; document.body.classList.add("admin-ouvert"); fond(true);
    $("carte-fermer").focus();
    charger().then(function () { if (!prete) { dessiner(); prete = true; } rendre(); })
      .catch(function () { $("carte-liste").innerHTML = '<li class="carte__vide">Le plan n’a pas pu se charger. Fermez, puis rouvrez-le.</li>'; });
  }
  function fermer() {
    if ($("carte").hidden) return;
    $("carte").hidden = true; document.body.classList.remove("admin-ouvert"); fond(false);
    if (ouvreur && ouvreur.focus) ouvreur.focus();
    ouvreur = null;
  }
  $("carte-cats").addEventListener("click", function (e) { var b = e.target.closest("[data-cat]"); if (b) { cat = b.dataset.cat; rendre(); } });
  $("carte-fermer").addEventListener("click", fermer);
  [].forEach.call(document.querySelectorAll("[data-ouvrir-carte]"), function (b) { b.addEventListener("click", ouvrir); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !$("carte").hidden) fermer(); });
  window.__carte = { ouvrir: ouvrir, fermer: fermer };
})();
