/* Quartier de la Résidence Léane au style de la démo des Allées : vraies rues d'OpenStreetMap habillées
   (enrobé, trottoirs dallés, bordures, marquages), voitures garées et qui roulent, passants, arbres d'alignement,
   lampadaires, et bâtiments voisins en volumes blancs transparents. Objets repris de demo-promoteur/rue3d.js.
   Repère : celui des plans (x, z), sol du quartier à y = 0 dans le groupe rendu. */
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
var SW = 0.12;                      // hauteur des trottoirs

function rnd(seed) { var s = seed || 9; return function () { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }
function cv(n) { var c = document.createElement("canvas"); c.width = c.height = n; return c; }
function tex(c, rep) { var t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }
function enrobe() {
  var n = 512, c = cv(n), g = c.getContext("2d"), r = rnd(3);
  g.fillStyle = "#2A2D33"; g.fillRect(0, 0, n, n);
  for (var i = 0; i < 70000; i++) { var v = r(); g.fillStyle = v > 0.55 ? "rgba(255,255,255," + 0.12 * r() + ")" : "rgba(0,0,0," + 0.2 * r() + ")"; g.fillRect(r() * n, r() * n, 1 + r() * 1.5, 1 + r() * 1.5); }
  return tex(c);
}
function dallage(base, k, seed) {
  var n = 512, c = cv(n), g = c.getContext("2d"), r = rnd(seed), s = n / k;
  for (var j = 0; j < k; j++) for (var i = 0; i < k; i++) {
    var t = (r() - 0.5) * 12; g.fillStyle = "rgb(" + (base[0] + t) + "," + (base[1] + t) + "," + (base[2] + t) + ")"; g.fillRect(i * s, j * s, s, s);
  }
  for (var d = 0; d < 20000; d++) { g.fillStyle = "rgba(0,0,0," + 0.06 * r() + ")"; g.fillRect(r() * n, r() * n, 1.5, 1.5); }
  g.strokeStyle = "rgba(60,60,60,.45)"; g.lineWidth = 2;
  for (var a = 0; a <= k; a++) { g.beginPath(); g.moveTo(a * s, 0); g.lineTo(a * s, n); g.stroke(); g.beginPath(); g.moveTo(0, a * s); g.lineTo(n, a * s); g.stroke(); }
  return tex(c);
}
function pelouse() {
  var n = 256, c = cv(n), g = c.getContext("2d"), r = rnd(17);
  g.fillStyle = "#3E5A34"; g.fillRect(0, 0, n, n);
  for (var i = 0; i < 20000; i++) { g.fillStyle = r() > 0.5 ? "rgba(120,160,80," + 0.25 * r() + ")" : "rgba(10,30,10," + 0.25 * r() + ")"; g.fillRect(r() * n, r() * n, 1, 2); }
  return tex(c);
}

/* ---------- Assemblage par matière ---------- */
function Builder(M) {
  var acc = {};
  // UV en mètres (vue de dessus) pour les sols
  function planUV(geo, tile) {
    var p = geo.attributes.position, uv = geo.attributes.uv;
    for (var i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / tile, p.getZ(i) / tile);
  }
  return {
    add: function (key, geo, tile) { if (tile) planUV(geo, tile); var g = geo.index ? geo.toNonIndexed() : geo; (acc[key] = acc[key] || []).push(g); },
    box: function (key, x0, x1, y0, y1, z0, z1, tile) {
      var g = new THREE.BoxGeometry(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0));
      g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
      this.add(key, g, tile);
    },
    flush: function (group) {
      Object.keys(acc).forEach(function (k) {
        var m = new THREE.Mesh(mergeGeometries(acc[k]), M[k]);
        m.castShadow = !M[k].userData.noShadow; m.receiveShadow = true;
        group.add(m);
      });
      acc = {};
    }
  };
}

/* ---------- Objets ---------- */
var tmp = new THREE.Object3D();
function placed(geo, x, y, z, ry) {
  tmp.position.set(x, y, z); tmp.rotation.set(0, ry || 0, 0); tmp.updateMatrix();
  return geo.clone().applyMatrix4(tmp.matrix);
}
// Voiture : silhouette de berline extrudée (capot, pare-brise, pavillon, coffre), passages de roue,
// jantes, peinture vernie, phares et feux. Longueur 4,40 m, largeur 1,78 m.
var CAR = null;
function carParts() {
  if (CAR) return CAR;
  var Wd = 1.78, parts = [];
  var ext = function (pts, depth, holes, bevel) {
    var sh = new THREE.Shape(); sh.moveTo(pts[0][0], pts[0][1]);
    for (var i = 1; i < pts.length; i++) sh.lineTo(pts[i][0], pts[i][1]);
    (holes || []).forEach(function (h) { var p = new THREE.Path(); p.absarc(h[0], h[1], h[2], 0, Math.PI * 2, true); sh.holes.push(p); });
    var g = new THREE.ExtrudeGeometry(sh, { depth: depth, bevelEnabled: !!bevel, bevelThickness: 0.05, bevelSize: 0.04, bevelSegments: 2, curveSegments: 10 });
    g.translate(0, 0, -depth / 2);
    return g;
  };
  var arch = [[1.38, 0.34, 0.41], [-1.38, 0.34, 0.41]];
  // caisse basse jusqu'à la ceinture de caisse, avec les passages de roue
  parts.push(["paint", ext([[-2.12, 0.3], [-2.22, 0.45], [-2.2, 0.66], [-2.05, 0.86], [-1.6, 0.95], [1.1, 0.97], [1.9, 0.86], [2.18, 0.7],
    [2.22, 0.45], [2.1, 0.3]], Wd - 0.1, arch, true)]);
  // vitrages (habitacle) un peu en retrait, puis pavillon peint
  parts.push(["carGlass", ext([[-1.58, 0.95], [-0.98, 1.35], [0.42, 1.38], [1.08, 0.98]], Wd - 0.26)]);
  parts.push(["paint", ext([[-0.98, 1.34], [0.43, 1.37], [0.4, 1.43], [-0.95, 1.41]], Wd - 0.22, null, true)]);
  var pillar = new THREE.BoxGeometry(0.09, 0.42, Wd - 0.24); pillar.translate(-0.28, 1.16, 0); parts.push(["paint", pillar]);
  // dessous sombre (on ne voit pas à travers les passages de roue)
  var under = new THREE.BoxGeometry(3.7, 0.36, Wd - 0.5); under.translate(0, 0.42, 0); parts.push(["tire", under]);
  // roues : pneu et jante
  [[1.38, 1], [1.38, -1], [-1.38, 1], [-1.38, -1]].forEach(function (w) {
    var t = new THREE.CylinderGeometry(0.33, 0.33, 0.22, 20); t.rotateX(Math.PI / 2); t.translate(w[0], 0.33, w[1] * (Wd / 2 - 0.16)); parts.push(["tire", t]);
    var j = new THREE.CylinderGeometry(0.21, 0.21, 0.23, 14); j.rotateX(Math.PI / 2); j.translate(w[0], 0.33, w[1] * (Wd / 2 - 0.16)); parts.push(["rim", j]);
  });
  // phares avant, feux arrière
  [0.58, -0.58].forEach(function (zz) {
    var f = new THREE.BoxGeometry(0.06, 0.12, 0.34); f.translate(2.17, 0.72, zz); parts.push(["carLight", f]);
    var r = new THREE.BoxGeometry(0.06, 0.12, 0.38); r.translate(-2.19, 0.74, zz); parts.push(["carRear", r]);
  });
  CAR = parts; return parts;
}
function car(B, x, z, ry, colorKey) {
  carParts().forEach(function (p) { B.add(p[0] === "paint" ? colorKey : p[0], placed(p[1], x, 0.02, z, ry)); });
}
function person(B, x, z, r, onRoad) {
  var h = 0.92 + r() * 0.12, shirt = ["clothA", "clothB", "clothC", "clothD", "clothE"][Math.floor(r() * 5)];
  var legs = new THREE.CapsuleGeometry(0.11, 0.62 * h, 3, 8); legs.scale(1.25, 1, 0.8); legs.translate(0, SW + 0.42 * h, 0);
  var torso = new THREE.CapsuleGeometry(0.19, 0.36 * h, 3, 10); torso.scale(1, 1, 0.7); torso.translate(0, SW + 1.1 * h, 0);
  var head = new THREE.SphereGeometry(0.11, 10, 8); head.translate(0, SW + 1.58 * h, 0);
  var ry = r() * Math.PI * 2, dy = onRoad ? 0.02 - SW : 0;   // sur la chaussée (passage piéton) : pas de trottoir sous les pieds
  B.add("pants", placed(legs, x, dy, z, ry));
  B.add(shirt, placed(torso, x, dy, z, ry));
  B.add("skin", placed(head, x, dy, z, ry));
}
// Arbre : tronc effilé, trois charpentières, houppier en « cartes de feuillage » :
// une trentaine de panneaux croisés portant une image de feuilles détourée (comme dans les jeux vidéo),
// autour d'un cœur sombre pour qu'on ne voie pas à travers. Teintes de vert variées, plus sombres en dessous.
var GREENS = [[0.62, 0.78, 0.48], [0.7, 0.84, 0.5], [0.55, 0.72, 0.44], [0.76, 0.86, 0.55]];
var LEAFTEX = null;
function feuillage() {
  if (LEAFTEX) return LEAFTEX;
  var n = 256, c = document.createElement("canvas"); c.width = c.height = n;
  var g = c.getContext("2d"), r = rnd(77);
  for (var i = 0; i < 260; i++) {
    var x = n / 2 + (r() - 0.5) * n * 0.9 * Math.sqrt(r()), y = n / 2 + (r() - 0.5) * n * 0.9 * Math.sqrt(r());
    if (Math.hypot(x - n / 2, y - n / 2) > n * 0.46) continue;
    var l = 40 + r() * 45;
    g.save(); g.translate(x, y); g.rotate(r() * Math.PI * 2);
    g.fillStyle = "hsl(" + (85 + r() * 30) + "," + (35 + r() * 25) + "%," + l * 0.55 + "%)";
    g.beginPath(); g.ellipse(0, 0, 4 + r() * 4, 9 + r() * 6, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = "rgba(20,40,10,.35)"; g.lineWidth = 1; g.beginPath(); g.moveTo(0, -9); g.lineTo(0, 9); g.stroke();
    g.restore();
  }
  LEAFTEX = new THREE.CanvasTexture(c); LEAFTEX.colorSpace = THREE.SRGBColorSpace; LEAFTEX.anisotropy = 4;
  return LEAFTEX;
}
var tmpE = new THREE.Euler();
function tree(B, x, z, r) {
  var hT = 2.6 + r() * 0.8, y0 = SW;
  var trunk = new THREE.CylinderGeometry(0.11, 0.19, hT, 9); trunk.translate(x, y0 + hT / 2, z); B.add("trunk", trunk);
  for (var b = 0; b < 3; b++) {
    var a = b * 2.1 + r(), br = new THREE.CylinderGeometry(0.05, 0.09, 1.8, 6);
    br.translate(0, 0.9, 0); br.rotateZ(0.55); br.rotateY(a); br.translate(x, y0 + hT - 0.5, z); B.add("trunk", br);
  }
  B.box("grate", x - 0.7, x + 0.7, y0, y0 + 0.02, z - 0.7, z + 0.7);
  var cy = y0 + hT + 1.5, R = 1.9 + r() * 0.5, Ry = 1.5 + r() * 0.4, base = GREENS[Math.floor(r() * GREENS.length)];
  // cœur sombre
  var core = new THREE.SphereGeometry(1, 12, 8); core.scale(R * 0.5, Ry * 0.5, R * 0.5); core.translate(x, cy, z); B.add("leafCore", core);
  // cartes de feuillage
  for (var i = 0; i < 44; i++) {
    var th = r() * Math.PI * 2, ph = Math.acos(2 * r() - 1), k = 0.35 + 0.65 * Math.cbrt(r());
    var px = x + Math.cos(th) * Math.sin(ph) * R * k, py = cy + Math.cos(ph) * Ry * k, pz = z + Math.sin(th) * Math.sin(ph) * R * k;
    var sz = 1.5 + r() * 0.9, q = new THREE.PlaneGeometry(sz, sz);
    q.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(tmpE.set(r() * Math.PI, r() * Math.PI, r() * Math.PI)));
    q.translate(px, py, pz);
    var shade = 0.6 + 0.5 * Math.min(1, Math.max(0, (py - (cy - Ry)) / (2 * Ry))) + (r() - 0.5) * 0.1, col = [];
    for (var v = 0; v < q.attributes.position.count; v++) col.push(base[0] * shade, base[1] * shade, base[2] * shade);
    q.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    B.add("leaf", q);
  }
}
var LAMPS = [];
function lampadaire(B, x, z, dir) {
  LAMPS.push([x, z + dir * 1.4]);
  var pole = new THREE.CylinderGeometry(0.06, 0.09, 6.2, 8); pole.translate(x, SW + 3.1, z);
  B.add("pole", pole);
  B.box("pole", x - 0.04, x + 0.04, SW + 6.05, SW + 6.12, Math.min(z, z + dir * 1.4), Math.max(z, z + dir * 1.4));
  B.box("lampHead", x - 0.18, x + 0.18, SW + 5.92, SW + 6.06, z + dir * 1.4 - 0.32, z + dir * 1.4 + 0.32);
}
function potelet(B, x, z) { var g = new THREE.CylinderGeometry(0.07, 0.07, 0.9, 10); g.translate(x, SW + 0.45, z); B.add("pole", g); }

/* ---------- Pose le long des vraies rues ---------- */
function dedans(p, poly) {
  var x = p[0], z = p[1], ok = false;
  for (var i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    var a = poly[i], b = poly[j];
    if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) ok = !ok;
  }
  return ok;
}
// ruban rectangulaire le long d'un segment (a, b), largeur w, de y0 à y1
function ruban(B, key, a, b, w, y0, y1, tile, ext) {
  var L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.2) return;
  var g = new THREE.BoxGeometry(L + (ext || 0), y1 - y0, w);
  g.rotateY(-Math.atan2(b[1] - a[1], b[0] - a[0])); g.translate((a[0] + b[0]) / 2, (y0 + y1) / 2, (a[1] + b[1]) / 2);
  B.add(key, g, tile);
}
// échantillonne une polyligne tous les « pas » mètres : position, direction, normale
function jalons(l, pas, depart) {
  var out = [], reste = depart || pas / 2;
  for (var i = 0; i < l.length - 1; i++) {
    var a = l[i], b = l[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.01) continue;
    var t = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], n = [-t[1], t[0]], s = reste;
    while (s < L) { out.push({ p: [a[0] + t[0] * s, a[1] + t[1] * s], t: t, n: n, ang: -Math.atan2(t[1], t[0]) }); s += pas; }
    reste = s - L;
  }
  return out;
}

/* q : données quartier.json ; c : centre de la résidence ; emprise : contour de la résidence (pour ne rien poser dedans) */
export function construireRues(q, c, emprise) {
  var M = {}, r = rnd(42), std = function (o) { return new THREE.MeshStandardMaterial(o); };
  M.asph = std({ map: enrobe(), roughness: 0.95 });
  M.walk = std({ map: dallage([176, 174, 168], 8, 5), roughness: 0.9, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 4 });
  M.curb = std({ color: 0xA8A49C, roughness: 0.8 });
  M.paint = std({ color: 0xEDEDE6, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }); M.paint.userData.noShadow = true;
  M.lawn = std({ map: pelouse(), roughness: 1, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 });
  M.mur = std({ map: dallage([214, 204, 186], 3, 11), roughness: 0.95 });           // murs de clôture enduits
  M.chaperon = std({ color: 0x8F8A82, roughness: 0.8 });
  M.haie = std({ map: pelouse(), color: 0x7FA068, roughness: 1 });
  M.grille = std({ color: 0x24282E, roughness: 0.5, metalness: 0.6, transparent: true, opacity: 0.55 });
  M.gravier = std({ map: dallage([206, 196, 172], 64, 23), roughness: 1, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 });   // gravillons clairs
  M.dalles = std({ map: dallage([196, 190, 180], 4, 31), roughness: 0.85, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 });   // dalles 60 × 60
  M.paves = std({ map: dallage([150, 142, 132], 10, 37), roughness: 0.9, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 });   // pavés
  M.rail = std({ color: 0x6d6760, roughness: 0.8 });
  M.grate = std({ color: 0x2A2C30, roughness: 0.6, metalness: 0.5 });
  M.trunk = std({ color: 0x4A3D33, roughness: 1 });
  M.leaf = std({ map: feuillage(), vertexColors: true, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.85 });
  M.leafCore = std({ color: 0x3A5229, roughness: 1 });
  M.rim = std({ color: 0xB8BCC2, roughness: 0.25, metalness: 0.9 });
  M.pole = std({ color: 0x2C3038, roughness: 0.4, metalness: 0.6 });
  M.lampHead = std({ color: 0x2C3038, roughness: 0.4, metalness: 0.5, emissive: 0xFFE2A8, emissiveIntensity: 0 });
  M.tire = std({ color: 0x1A1B1E, roughness: 0.9 });
  M.carGlass = std({ color: 0x1D2733, roughness: 0.08, metalness: 0.8, envMapIntensity: 1.6 });
  M.carLight = std({ color: 0xF4F1E6, roughness: 0.3, emissive: 0xFFF3D0, emissiveIntensity: 0 });
  M.carRear = std({ color: 0x8A1E1E, roughness: 0.4, emissive: 0xFF2A1A, emissiveIntensity: 0 });
  var paints = [0xE9E9E6, 0x9AA0A8, 0x23262B, 0x2F4A6E, 0x8E2B2B, 0x5D6B5A, 0xD8CFC0];
  paints.forEach(function (col, i) { M["car" + i] = new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.42, metalness: 0.25, clearcoat: 1, clearcoatRoughness: 0.1, envMapIntensity: 0.8 }); });
  M.pants = std({ color: 0x2E333C, roughness: 0.9 });
  M.skin = std({ color: 0xC69C7C, roughness: 0.8 });
  [0xB8463A, 0x3E5F8A, 0xE6E1D6, 0x6B7A4E, 0xD6A43C].forEach(function (col, i) { M["cloth" + "ABCDE"[i]] = std({ color: col, roughness: 0.9 }); });

  var g = new THREE.Group(), B = Builder(M);
  var R1 = 170, R2 = 120;                                     // détail (trottoirs) jusqu'à 170 m, objets jusqu'à 120 m
  var pres = function (p, R) { return Math.hypot(p[0] - c[0], p[1] - c[1]) < R; };
  var bats = q.batiments.map(function (b) {
    var x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
    b.p.forEach(function (p) { x0 = Math.min(x0, p[0]); z0 = Math.min(z0, p[1]); x1 = Math.max(x1, p[0]); z1 = Math.max(z1, p[1]); });
    return { p: b.p, bb: [x0, z0, x1, z1] };
  });
  bats.push({ p: emprise, bb: [-1e9, -1e9, 1e9, 1e9] });
  var libre = function (p, m) {
    m = m || 0;
    return !bats.some(function (b) { return p[0] > b.bb[0] - m && p[0] < b.bb[2] + m && p[1] > b.bb[1] - m && p[1] < b.bb[3] + m && dedans(p, b.p); });
  };
  var voies = q.rues.filter(function (v) { return v.w >= 4 && v.t !== "footway" && v.t !== "steps"; });
  // trottoirs d'abord (sous la chaussée), puis chaussée, bordures et marquages
  voies.forEach(function (v) {
    var tr = v.w >= 5 ? 2.2 : 1.2;
    for (var i = 0; i < v.l.length - 1; i++) {
      var a = v.l[i], b = v.l[i + 1];
      if (!pres(a, R1) && !pres(b, R1)) { ruban(B, "asph", a, b, v.w, 0, 0.09, 3, v.w * 0.5); continue; }
      ruban(B, "walk", a, b, v.w + 2 * tr, 0, SW, 2.4, v.w + 2 * tr);
      ruban(B, "asph", a, b, v.w, 0, SW + 0.03, 3, v.w * 0.5);
    }
  });
  q.rues.filter(function (v) { return v.w < 4 || v.t === "footway" || v.t === "steps"; }).forEach(function (v) {
    for (var i = 0; i < v.l.length - 1; i++) ruban(B, "walk", v.l[i], v.l[i + 1], Math.max(v.w, 1.6), 0, 0.06, 2.4, 1);
  });
  q.rails.forEach(function (l) { for (var i = 0; i < l.length - 1; i++) ruban(B, "rail", l[i], l[i + 1], 3, 0, 0.08, 2, 0); });
  q.parcs.forEach(function (p) {
    try {
      var sh = new THREE.Shape(p.p.map(function (k) { return new THREE.Vector2(k[0], -k[1]); }));
      var geo = new THREE.ExtrudeGeometry(sh, { depth: 0.07, bevelEnabled: false }); geo.rotateX(-Math.PI / 2); B.add("lawn", geo, 3);
    } catch (e) {}
  });
  var y = SW + 0.05;
  voies.forEach(function (v) {
    if (v.w < 6) return;
    jalons(v.l, 7.5).forEach(function (j) {                    // axe discontinu (3 m de trait, 4,5 m d'espace)
      if (!pres(j.p, R1)) return;
      ruban(B, "paint", [j.p[0] - j.t[0] * 1.5, j.p[1] - j.t[1] * 1.5], [j.p[0] + j.t[0] * 1.5, j.p[1] + j.t[1] * 1.5], 0.14, SW + 0.03, y, 0, 0);
    });
  });
  // voitures garées (une place sur deux occupée environ), deux sens ; quelques-unes qui roulent
  var ck = function () { return "car" + Math.floor(r() * paints.length); };
  voies.forEach(function (v) {
    if (v.w < 5) return;
    jalons(v.l, 5.6).forEach(function (j, k) {
      if (!pres(j.p, R2)) return;
      [1, -1].forEach(function (s) {
        if (r() < 0.45) return;
        var o = v.w / 2 - 1.05, p = [j.p[0] + j.n[0] * o * s, j.p[1] + j.n[1] * o * s];
        if (!libre(p, 2.5)) return;
        car(B, p[0], p[1], j.ang + (s > 0 ? 0 : Math.PI), ck());
      });
      if (v.w >= 7 && k % 9 === 4 && r() < 0.6) { var s2 = r() < 0.5 ? 1 : -1, o2 = 1.7; car(B, j.p[0] + j.n[0] * o2 * s2, j.p[1] + j.n[1] * o2 * s2, j.ang + (s2 > 0 ? 0 : Math.PI), ck()); }
    });
  });
  // arbres d'alignement, lampadaires et passants sur les trottoirs
  voies.forEach(function (v) {
    if (v.w < 5) return;
    var bord = v.w / 2 + 1.5;
    jalons(v.l, 11, 4).forEach(function (j, k) {
      if (!pres(j.p, R2)) return;
      [1, -1].forEach(function (s) {
        var p = [j.p[0] + j.n[0] * bord * s, j.p[1] + j.n[1] * bord * s];
        if (!libre(p, 1.5)) return;
        if (v.w >= 6 && r() < 0.55) tree(B, p[0], p[1], r);
        else if (k % 3 === 1) { B.add("pole", placed(new THREE.CylinderGeometry(0.06, 0.09, 6.2, 8), p[0], SW + 3.1, p[1], 0)); B.add("lampHead", placed(new THREE.BoxGeometry(0.36, 0.14, 0.64), p[0], SW + 6.0, p[1], j.ang)); }
      });
      if (r() < 0.5) {
        var s3 = r() < 0.5 ? 1 : -1, b3 = v.w / 2 + 0.6 + r() * 0.8, pp = [j.p[0] + j.n[0] * b3 * s3 + j.t[0] * 3, j.p[1] + j.n[1] * b3 * s3 + j.t[1] * 3];
        if (libre(pp, 0.5)) { person(B, pp[0], pp[1], r); if (r() < 0.4) person(B, pp[0] + j.t[0] * 0.6, pp[1] + j.t[1] * 0.6, r); }
      }
    });
  });
  // clôtures le long des trottoirs (murs enduits, murets + haie, murets + grille), avec des portails
  var segs = [];
  voies.forEach(function (v) { var tr = v.w >= 5 ? 2.2 : 1.2; for (var i = 0; i < v.l.length - 1; i++) segs.push([v.l[i], v.l[i + 1], v.w / 2 + tr]); });
  var dSeg = function (p, a, b) { var vx = b[0] - a[0], vz = b[1] - a[1], L2 = vx * vx + vz * vz || 1e-9, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vz) / L2)); return Math.hypot(p[0] - a[0] - vx * t, p[1] - a[1] - vz * t); };
  var surVoie = function (p, m) { return segs.some(function (sg) { return dSeg(p, sg[0], sg[1]) < sg[2] + (m || 0); }); };
  var horsEmprise = function (p) { return !dedans(p, emprise); };
  // ---- sol des parcelles (cadastre) : pelouse, allées en gravier, terrasses dallées, cours pavées ----
  var SOLM = { pelouse: "lawn", gravier: "gravier", dalles: "dalles", paves: "paves" };
  var pelouses = [];
  (q.sols || []).forEach(function (so) {
    var key = SOLM[so.t]; if (!key) return;
    so.polys.forEach(function (pp) {
      var ext = pp[0]; if (!pres(ext[0], 420)) return;
      try {
        var sh = new THREE.Shape(ext.map(function (k) { return new THREE.Vector2(k[0], -k[1]); }));
        (pp[1] || []).forEach(function (h) { sh.holes.push(new THREE.Path(h.map(function (k) { return new THREE.Vector2(k[0], -k[1]); }))); });
        var geo = new THREE.ExtrudeGeometry(sh, { depth: so.t === "pelouse" ? 0.03 : 0.045, bevelEnabled: false, curveSegments: 1 });
        geo.rotateX(-Math.PI / 2); B.add(key, geo, so.t === "paves" ? 1.5 : so.t === "dalles" ? 2.4 : 3);
        if (so.t === "pelouse") pelouses.push(pp);
      } catch (e) {}
    });
  });
  // ---- clôtures sur les vraies limites de parcelles ----
  // côté rue : mur enduit plein, ou muret + grille ; entre voisins : haie taillée ou mur enduit. Portails côté rue.
  var vus = {}, PAS = 2;
  var hache = function (x) { var h = Math.sin(x * 12.9898) * 43758.5453; return h - Math.floor(h); };
  (q.parcelles || []).forEach(function (pc, ip) {
    if (pc.s === "residence") return;
    var pts = pc.p; if (!pts.some(function (k) { return pres(k, R1); })) return;
    for (var i = 0; i < pts.length - 1; i++) {
      var a = pts[i], b = pts[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.8) continue;
      var cle = [a, b].map(function (k) { return Math.round(k[0] * 2) + "," + Math.round(k[1] * 2); }).sort().join("|");
      if (vus[cle]) continue; vus[cle] = 1;
      var mil = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      var rue = surVoie(mil, 0.6);
      var sorte = rue ? (hache(ip) < 0.55 ? "grille" : "mur") : (hache(ip + 0.37) < 0.6 ? "haie" : "mur");
      var n = Math.max(1, Math.round(L / PAS)), run = [];
      var poser = function () {
        for (var k = 0; k < run.length - 1; k++) {
          var p0 = run[k], p1 = run[k + 1];
          if (rue && (k === 1 || k === 2) && run.length > 6) continue;           // portail et portillon côté rue
          if (sorte === "mur") { ruban(B, "mur", p0, p1, 0.2, 0, 1.8, 1.2, 0.2); ruban(B, "chaperon", p0, p1, 0.28, 1.8, 1.86, 0, 0.28); }
          else if (sorte === "grille") { ruban(B, "mur", p0, p1, 0.2, 0, 0.7, 1.2, 0.2); ruban(B, "chaperon", p0, p1, 0.28, 0.7, 0.76, 0, 0.28); ruban(B, "grille", p0, p1, 0.04, 0.76, 1.7, 0, 0.04); }
          else ruban(B, "haie", p0, p1, 0.6, 0, 1.6, 1.5, 0.45);
        }
        run = [];
      };
      for (var k = 0; k <= n; k++) {
        var t = k / n, p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
        if (pres(p, R1) && libre(p, 0.25) && horsEmprise(p)) run.push(p); else if (run.length) poser();
      }
      if (run.length) poser();
    }
  });
  // arbres dans les jardins, entre les maisons
  for (var t = 0, posees = 0; t < 4000 && posees < 220; t++) {
    var ang = r() * Math.PI * 2, rr = 25 + Math.sqrt(r()) * (R2 - 25), p = [c[0] + Math.cos(ang) * rr, c[1] + Math.sin(ang) * rr];
    if (!libre(p, 2.5) || surVoie(p, 2.5) || !horsEmprise(p)) continue;
    if (pelouses.length && !pelouses.some(function (pp) { return dedans(p, pp[0]); })) continue;
    tree(B, p[0], p[1], r); posees++;
  }
  B.flush(g);
  g.userData.night = [M.lampHead, M.carLight, M.carRear];
  return g;
}

/* Sol entre les bâtiments : jardins (herbe), répétée tous les 4 m */
export function solJardins() {
  // sol de fond (hors parcelles connues) : terre-plein neutre ; l'herbe et les allées viennent des parcelles du cadastre
  var t = dallage([170, 165, 152], 32, 41); t.repeat.set(60, 60);
  return new THREE.MeshStandardMaterial({ map: t, roughness: 1 });
}

/* Bâtiments voisins : volumes blancs transparents à arêtes fines, comme aux Allées */
/* ---------- Bâtiments voisins ----------
   Emprise et hauteur réelles (OpenStreetMap). Les façades, elles, sont génériques : aucune photo des façades
   réelles n'est disponible librement. Trois familles, comme au Raincy : pavillons (R+1, meulière ou enduit,
   volets, toit de tuiles), petits immeubles (R+3, enduit clair, toit plat), annexes (garages, ateliers). */
function facadeTex(fond, sorte, volets, s) {
  // une travée de façade : 3 m de large, 2,8 m de haut (un étage), 256 px
  var n = 256, c = cv(n), g = c.getContext("2d"), r = rnd(s), px = n / 3, py = n / 2.8;
  g.fillStyle = fond; g.fillRect(0, 0, n, n);
  if (sorte === "meuliere") {                                   // pierre meulière : moellons irréguliers, joints clairs
    for (var k = 0; k < 140; k++) {
      var x = r() * n, y = r() * n, w = 10 + r() * 22, h = 7 + r() * 14, v = (r() - 0.5) * 40;
      g.fillStyle = "rgb(" + (150 + v) + "," + (118 + v * 0.8) + "," + (82 + v * 0.6) + ")";
      g.beginPath(); g.ellipse(x, y, w / 2, h / 2, r() * 3, 0, 6.3); g.fill();
    }
  } else {
    for (var i = 0; i < 9000; i++) { g.fillStyle = r() > 0.5 ? "rgba(255,255,255," + 0.05 * r() + ")" : "rgba(60,50,40," + 0.05 * r() + ")"; g.fillRect(r() * n, r() * n, 2, 2); }
  }
  g.fillStyle = "rgba(0,0,0,0.06)"; g.fillRect(0, n - 3, n, 3);                     // ligne de plancher
  var wx = 1.0 * px, ww = 1.0 * px, wy = n - 2.25 * py, wh = 1.45 * py;              // fenêtre 1,00 × 1,45 m, appui à 0,80 m
  if (sorte === "immeuble") { wx = 0.85 * px; ww = 1.3 * px; wy = n - 2.35 * py; wh = 2.0 * py; }
  g.fillStyle = sorte === "meuliere" ? "#efe9dd" : "#f4f1ea"; g.fillRect(wx - 7, wy - 7, ww + 14, wh + 14);     // encadrement
  var gr = g.createLinearGradient(0, wy, 0, wy + wh); gr.addColorStop(0, "#5b6c7c"); gr.addColorStop(1, "#2c3640");
  g.fillStyle = gr; g.fillRect(wx, wy, ww, wh);
  g.fillStyle = "#f6f4ef"; g.fillRect(wx + ww / 2 - 2, wy, 4, wh); g.fillRect(wx, wy + wh * 0.32, ww, 3);       // croisillons
  g.fillStyle = "rgba(255,255,255,0.18)"; g.fillRect(wx + 4, wy + 4, ww / 2 - 8, wh * 0.25);                    // reflet
  if (volets) {                                                  // volets battants ouverts
    g.fillStyle = volets; g.fillRect(wx - 7 - ww / 2, wy - 4, ww / 2 - 4, wh + 8); g.fillRect(wx + ww + 11, wy - 4, ww / 2 - 4, wh + 8);
    g.fillStyle = "rgba(0,0,0,0.12)";
    for (var y = wy; y < wy + wh; y += 7) { g.fillRect(wx - 7 - ww / 2, y, ww / 2 - 4, 1); g.fillRect(wx + ww + 11, y, ww / 2 - 4, 1); }
  }
  if (sorte === "immeuble") { g.fillStyle = "#2b2f33"; g.fillRect(wx - 4, wy + wh * 0.62, ww + 8, 3); for (var bx = wx; bx < wx + ww; bx += 9) g.fillRect(bx, wy + wh * 0.62, 2, wh * 0.38); }
  var t = tex(c); t.repeat.set(1 / 3, 1 / 2.8); return t;
}
function toitTex(sorte, s) {
  var n = 256, c = cv(n), g = c.getContext("2d"), r = rnd(s);
  if (sorte === "tuiles") {                                      // tuiles mécaniques rouge-brun, 1 m = 256 px
    g.fillStyle = "#8e4a36"; g.fillRect(0, 0, n, n);
    for (var y = 0, k = 0; y < n; y += 32, k++) for (var x = (k % 2) * 12; x < n; x += 24) {
      var v = (r() - 0.5) * 30; g.fillStyle = "rgb(" + (150 + v) + "," + (78 + v * 0.6) + "," + (56 + v * 0.4) + ")"; g.fillRect(x + 1, y + 1, 22, 29);
      g.fillStyle = "rgba(0,0,0,0.18)"; g.fillRect(x + 1, y + 26, 22, 4);
    }
  } else { g.fillStyle = "#8d9196"; g.fillRect(0, 0, n, n); for (var i = 0; i < 6000; i++) { g.fillStyle = "rgba(0,0,0," + 0.06 * r() + ")"; g.fillRect(r() * n, r() * n, 2, 2); } }
  var t = tex(c); t.repeat.set(1, 1); return t;
}
export function construireVoisins(q) {
  var std = function (o) { return new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.9 }, o)); };
  var MURS = [
    std({ map: facadeTex("#b88f63", "meuliere", "#f2efe8", 3) }),            // meulière, volets blancs
    std({ map: facadeTex("#a98559", "meuliere", "#7d8f86", 4) }),            // meulière, volets vert-de-gris
    std({ map: facadeTex("#e6dccb", "enduit", "#f4f2ee", 5) }),              // enduit crème, volets blancs
    std({ map: facadeTex("#d9c6a6", "enduit", "#6f7f93", 6) }),              // enduit sable, volets bleu-gris
    std({ map: facadeTex("#ece8e0", "immeuble", null, 7) }),                 // petit immeuble, enduit clair
    std({ map: facadeTex("#c9c3b8", "immeuble", null, 8) }),
    std({ color: 0xd8d3c8 })                                                  // annexes
  ];
  var TOITS = [std({ map: toitTex("tuiles", 11), roughness: 0.8 }), std({ map: toitTex("zinc", 12), roughness: 0.6, metalness: 0.2 })];
  var murs = MURS.map(function () { return { p: [], u: [] }; }), toits = TOITS.map(function () { return { p: [], u: [] }; });
  function quad(dst, a, b, h0, h1, u0, u1) {
    // a, b : points (x, z) ; côté vertical de h0 à h1 ; u en mètres le long du contour, v = hauteur
    dst.p.push(a[0], h0, a[1], b[0], h0, b[1], b[0], h1, b[1], a[0], h0, a[1], b[0], h1, b[1], a[0], h1, a[1]);
    dst.u.push(u0, h0, u1, h0, u1, h1, u0, h0, u1, h1, u0, h1);
  }
  q.batiments.forEach(function (b, k) {
    var pts = b.p.map(function (c) { return [c[0], c[1]]; });
    if (pts.length > 2 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts.pop();
    if (pts.length < 3) return;
    var aire = 0; for (var i = 0; i < pts.length; i++) { var a = pts[i], c = pts[(i + 1) % pts.length]; aire += a[0] * c[1] - c[0] * a[1]; }
    if (aire < 0) pts.reverse();                                  // sens trigonométrique : faces vers l'extérieur
    var h = b.h, sorte = h <= 5 ? 6 : h <= 9.5 ? (k % 4) : 4 + (k % 2), m = murs[sorte], u = 0;
    for (var i2 = 0; i2 < pts.length; i2++) {
      var A = pts[i2], B = pts[(i2 + 1) % pts.length], L = Math.hypot(B[0] - A[0], B[1] - A[1]);
      quad(m, B, A, 0, h, u + L, u); u += L;                       // ordre B → A : normale vers l'extérieur
    }
    // toit : pavillons en pyramide de tuiles (2,5 m), le reste en toit plat
    var cx = 0, cz = 0; pts.forEach(function (p) { cx += p[0]; cz += p[1]; }); cx /= pts.length; cz /= pts.length;
    var pente = h > 5 && h <= 9.5, T = toits[pente ? 0 : 1], ht = pente ? h + 2.5 : h + 0.02;
    for (var i3 = 0; i3 < pts.length; i3++) {
      var P1 = pts[i3], P2 = pts[(i3 + 1) % pts.length];
      T.p.push(P1[0], h, P1[1], cx, ht, cz, P2[0], h, P2[1]);
      T.u.push(P1[0], P1[1], cx, cz, P2[0], P2[1]);
    }
  });
  var g = new THREE.Group();
  function maille(dst, mat) {
    if (!dst.p.length) return null;
    var geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(dst.p, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(dst.u, 2));
    geo.computeVertexNormals();
    var o = new THREE.Mesh(geo, mat); o.castShadow = true; o.receiveShadow = true; g.add(o); return o;
  }
  murs.forEach(function (d, i) { maille(d, MURS[i]); });
  toits.forEach(function (d, i) { var o = maille(d, TOITS[i]); if (o) o.material.side = THREE.DoubleSide; });
  return g;
}

/* Ciels peints : jour, crépuscule, nuit étoilée (fond d'écran de la vue quartier) */
var CIELS = {};
export function ciel(kind) {
  if (CIELS[kind]) return CIELS[kind];
  var W = 64, H = 1024, cv2 = document.createElement("canvas"); cv2.width = W; cv2.height = H;
  var gx = cv2.getContext("2d"), gr = gx.createLinearGradient(0, 0, 0, H);
  var P = { jour: ["#3f78c0", "#6fa0d8", "#b9d3ea", "#e6eef2"], soir: ["#1c2c55", "#4a5a8c", "#c98c78", "#f2b37c"], nuit: ["#03060f", "#08101f", "#101b33", "#1c2944"] }[kind];
  gr.addColorStop(0, P[0]); gr.addColorStop(0.5, P[1]); gr.addColorStop(0.82, P[2]); gr.addColorStop(1, P[3]);
  gx.fillStyle = gr; gx.fillRect(0, 0, W, H);
  var t = new THREE.CanvasTexture(cv2); t.colorSpace = THREE.SRGBColorSpace;
  if (kind === "nuit") {                                       // étoiles : texture séparée, plus large
    var c3 = document.createElement("canvas"); c3.width = 1024; c3.height = 1024; var g3 = c3.getContext("2d"), rr = rnd(5);
    g3.drawImage(cv2, 0, 0, 1024, 1024);
    for (var i = 0; i < 420; i++) { var yy = rr() * 700; g3.fillStyle = "rgba(255,255,255," + (0.25 + rr() * 0.6) * (1 - yy / 760) + ")"; g3.fillRect(rr() * 1024, yy, rr() < 0.1 ? 2 : 1, rr() < 0.1 ? 2 : 1); }
    t = new THREE.CanvasTexture(c3); t.colorSpace = THREE.SRGBColorSpace;
  }
  CIELS[kind] = t; return t;
}

/* ---------- Matières de la résidence (relevées sur la perspective Mendes) ----------
   pierre claire à joints horizontaux, socle plus soutenu, ardoise du niveau en attique, bandeaux et balcons blancs, fer forgé noir.
   Textures en mètres : les faces latérales des extrusions ont des UV en mètres (x ou z, hauteur). */
function pierreTex(base, assise, joint, seed) {
  var n = 512, c = cv(n), g = c.getContext("2d"), r = rnd(seed), px = n / 3;   // 512 px = 3 m
  g.fillStyle = base; g.fillRect(0, 0, n, n);
  for (var i = 0; i < 26000; i++) { g.fillStyle = r() > 0.5 ? "rgba(255,255,255," + 0.06 * r() + ")" : "rgba(80,60,30," + 0.07 * r() + ")"; g.fillRect(r() * n, r() * n, 1.5, 1.5); }
  var h = assise * px, k = 0;
  for (var y = 0; y < n + 1; y += h, k++) {
    g.fillStyle = "rgba(90,75,55," + joint + ")"; g.fillRect(0, y - 1.5, n, 3);
    for (var x = (k % 2) * 0.45 * px; x < n; x += 0.9 * px) g.fillRect(x - 1, y, 2, h);
  }
  return tex(c);
}
function briqueTex() {                                                    // brique rouge 22 × 6,5 cm, joints clairs
  var n = 256, c = cv(n), g = c.getContext("2d"), r = rnd(21), px = n;     // 256 px = 1 m
  g.fillStyle = "#e3dcd0"; g.fillRect(0, 0, n, n);
  var h = 0.075 * px, w = 0.23 * px, k = 0;
  for (var y = 0; y < n; y += h, k++) for (var x = -(k % 2) * w / 2; x < n; x += w) {
    var v = (r() - 0.5) * 30; g.fillStyle = "rgb(" + (176 + v) + "," + (78 + v * 0.5) + "," + (68 + v * 0.4) + ")"; g.fillRect(x + 1.5, y + 1.5, w - 3, h - 3);
  }
  return tex(c);
}
function ardoiseTex() {
  var n = 256, c = cv(n), g = c.getContext("2d"), r = rnd(13), px = n / 2;   // 256 px = 2 m
  g.fillStyle = "#43464d"; g.fillRect(0, 0, n, n);
  var h = 0.16 * px, k = 0;
  for (var y = 0; y < n; y += h, k++) for (var x = -(k % 2) * 0.12 * px; x < n; x += 0.24 * px) {
    var v = (r() - 0.5) * 14; g.fillStyle = "rgb(" + (64 + v) + "," + (67 + v) + "," + (75 + v) + ")"; g.fillRect(x + 1, y + 1, 0.24 * px - 2, h - 2);
  }
  return tex(c);
}
export function matieresResidence() {
  var std = function (o) { return new THREE.MeshStandardMaterial(o); };
  var p = pierreTex("#e7dcc6", 0.32, 0.22, 3); p.repeat.set(1 / 3, 1 / 3);
  var s = pierreTex("#d6c6aa", 0.42, 0.45, 8); s.repeat.set(1 / 3, 1 / 3);
  var a = ardoiseTex(); a.repeat.set(1 / 2, 1 / 2);
  var b = briqueTex();
  return {
    pierre: std({ map: p, bumpMap: p, bumpScale: 0.8, roughness: 0.88 }),
    socle: std({ map: s, bumpMap: s, bumpScale: 1.4, roughness: 0.9 }),
    ardoise: std({ map: a, bumpMap: a, bumpScale: 1, roughness: 0.6, metalness: 0.1 }),
    cordon: std({ color: 0xF3EFE6, roughness: 0.75 }),
    brique: std({ map: b, bumpMap: b, bumpScale: 1, roughness: 0.85 }),
    balcon: std({ color: 0xF1EDE4, roughness: 0.7 }),
    fer: std({ color: 0x1d1f22, roughness: 0.45, metalness: 0.6 }),
    toit: std({ color: 0x3d4047, roughness: 0.55, metalness: 0.2 })
  };
}
// garde-corps en fer forgé le long d'une ligne (a, b) : main courante, lisse basse, barreaux tous les 11 cm
export function gardeCorps(a, b, y0, mat) {
  var L = Math.hypot(b[0] - a[0], b[1] - a[1]), geos = [];
  if (L < 0.3) return null;
  var mk = function (w, h, d, x, y) { var q = new THREE.BoxGeometry(w, h, d); q.translate(x, y, 0); return q.toNonIndexed(); };
  geos.push(mk(L, 0.045, 0.06, 0, y0 + 1.0), mk(L, 0.03, 0.03, 0, y0 + 0.12));
  for (var x = -L / 2 + 0.06; x < L / 2; x += 0.11) geos.push(mk(0.016, 0.88, 0.016, x, y0 + 0.56));
  var g = mergeGeometries(geos);
  g.rotateY(-Math.atan2(b[1] - a[1], b[0] - a[0])); g.translate((a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2);
  var m = new THREE.Mesh(g, mat); m.castShadow = true; return m;
}
