/* « Découvrir le quartier » : plan du vrai quartier (OpenStreetMap), nord en haut, lieux utiles à pied.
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
  var Q = null, cat = "transport", prete = false;
  function charger() {
    if (Q) return Promise.resolve(Q);
    var lire = function (u) { return fetch(u).then(function (r) { if (!r.ok) throw new Error(u); return r.json(); }); };
    return Promise.all([lire("donnees/quartier.json"), lire("donnees/etage1.json")])
      .then(function (r) { Q = r[0]; Q.emprise = r[1].emprise; return Q; });
  }
  function dessiner() {
    var N = Q.nord, E = [-N[1], N[0]];
    var c = [0, 0]; Q.emprise.forEach(function (p) { c[0] += p[0] / Q.emprise.length; c[1] += p[1] / Q.emprise.length; });
    var T = function (p) { var x = p[0] - c[0], z = p[1] - c[1]; return [(x * E[0] + z * E[1]), -(x * N[0] + z * N[1])]; };
    var pts = function (l) { return l.map(function (p) { var q = T(p); return q[0].toFixed(1) + "," + q[1].toFixed(1); }).join(" "); };
    var ext = 0; Q.batiments.concat(Q.parcs).forEach(function (b) { b.p.forEach(function (p) { var q = T(p); ext = Math.max(ext, Math.abs(q[0]), Math.abs(q[1])); }); });
    // plan cadré sur ce qui est relevé autour de la résidence ; textes et pictos gardent leur taille à l'écran
    var R = Q.R = Math.max(120, Math.ceil(ext + 12)), k = R / 330;
    var s = '<svg viewBox="' + [-R, -R, 2 * R, 2 * R].join(" ") + '" role="img" aria-label="Plan du quartier, nord en haut">';
    s += '<rect x="' + -R + '" y="' + -R + '" width="' + 2 * R + '" height="' + 2 * R + '" class="c-fond"/>';
    Q.parcs.forEach(function (p) { s += '<polygon class="c-parc" points="' + pts(p.p) + '"/>'; });
    Q.rues.forEach(function (r) { s += '<polyline class="c-rue" stroke-width="' + r.w + '" points="' + pts(r.l) + '"/>'; });
    Q.rails.forEach(function (l) { s += '<polyline class="c-rail" points="' + pts(l) + '"/>'; });
    Q.batiments.forEach(function (b) { s += '<polygon class="c-bat" points="' + pts(b.p) + '"/>'; });
    var noms = {};
    Q.rues.forEach(function (r) {
      if (!r.n || noms[r.n] || r.w < 6 || r.l.length < 2) return;
      var a = T(r.l[0]), b = T(r.l[r.l.length - 1]), m = T(r.l[Math.floor(r.l.length / 2)]);
      if (Math.abs(m[0]) > R - 40 * k || Math.abs(m[1]) > R - 20 * k || Math.hypot(b[0] - a[0], b[1] - a[1]) < 70 * k) return;
      noms[r.n] = 1;
      var ang = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI; if (ang > 90) ang -= 180; if (ang < -90) ang += 180;
      s += '<text class="c-nom" transform="translate(' + m[0].toFixed(1) + "," + m[1].toFixed(1) + ") rotate(" + ang.toFixed(1) + ") scale(" + k + ')" text-anchor="middle" dy="-5">' + r.n.replace(/&/g, "&amp;") + "</text>";
    });
    s += '<polygon class="c-res" points="' + pts(Q.emprise) + '"/>';
    s += '<g id="c-points"></g>';
    s += '<g transform="translate(' + (R - 34 * k) + "," + (-R + 40 * k) + ') scale(' + k + ')"><path class="c-nord" d="M0 -18 L7 10 L0 5 L-7 10 Z"/><text class="c-nordt" text-anchor="middle" y="26">N</text></g>';
    s += '<g transform="translate(' + (R - 20 * k - 50) + "," + (R - 22 * k) + ')"><path class="c-echelle" d="M0 0 H50" style="stroke-width:' + (2 * k).toFixed(2) + '"/><text class="c-nordt" transform="scale(' + k + ')" x="' + (25 / k).toFixed(1) + '" y="-6" text-anchor="middle">50 m</text></g>';
    s += "</svg>";
    $("carte-plan").innerHTML = s;
    Q._T = T;
  }
  function lieuxDe(id) {
    var c = CATS.filter(function (x) { return x.id === id; })[0], vus = {};
    return Q.lieux.filter(function (l) { if (!c.re.test(l.t) || vus[l.n]) return false; vus[l.n] = 1; return true; }).slice(0, 8);
  }
  function rendre() {
    // les boutons de catégorie ne sont créés qu'une fois : le focus clavier reste en place
    var cats = $("carte-cats");
    if (!cats.children.length) cats.innerHTML = CATS.map(function (c) { return '<button type="button" data-cat="' + c.id + '">' + c.nom + "</button>"; }).join("");
    [].forEach.call(cats.children, function (b) { b.setAttribute("aria-pressed", b.dataset.cat === cat ? "true" : "false"); });
    var ls = lieuxDe(cat), R = Q.R, k = R / 330, h = "", p = "";
    ls.forEach(function (l, i) {
      var q = Q._T([l.x, l.z]), dehors = Math.abs(q[0]) > R - 12 * k || Math.abs(q[1]) > R - 12 * k;
      if (dehors) { var f = (R - 14 * k) / Math.max(Math.abs(q[0]), Math.abs(q[1])); q = [q[0] * f, q[1] * f]; }
      p += '<g class="c-point' + (dehors ? " c-point--bord" : "") + '" transform="translate(' + q[0].toFixed(1) + "," + q[1].toFixed(1) + ') scale(' + k + ')"><circle r="11"/><text text-anchor="middle" dy="0.35em">' + (i + 1) + "</text></g>";
      h += "<li><span class=\"c-num\">" + (i + 1) + "</span><span>" + l.n + "</span><strong>" + l.min + " min</strong></li>";
    });
    $("c-points").innerHTML = p;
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
