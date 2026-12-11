/* Mobilier, portes et fenêtres au niveau de détail de la démo « Les Allées » (mêmes matières, mêmes meubles),
   posés automatiquement d'après les plans de Léane (outils/amenager.py).
   Chaque meuble est construit dans son propre repère : largeur le long du mur (x local), profondeur (z local),
   dos contre le mur du côté z = -d/2. Le groupe est ensuite tourné selon le côté du dos (g, d, h, b). */
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import * as TX from "./matieres.js";

export var M = {};
export var lampes = [];          // matières lumineuses (abat-jour), éteintes hors visite
export function matieres() {
  if (M.oak) return M;
  var std = function (c, r, extra) { return new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: r }, extra || {})); };
  var tex = function (r, map, extra) { return new THREE.MeshStandardMaterial(Object.assign({ color: 0xffffff, map: map, roughness: r }, extra || {})); };
  M.oak = tex(0.55, TX.bois(0xC9A073, 9));
  M.oakDark = tex(0.6, TX.bois(0x7E5B3C, 4));
  M.lacquer = std(0xF3F1EC, 0.38);
  M.sage = std(0x9AA58F, 0.5);
  M.counter = std(0xE7E2D9, 0.25);
  M.fabric = tex(0.95, TX.tissu(0xA9A398, 5));
  M.cushion = tex(1, TX.tissu(0xDCD5C8, 8));
  M.linen = tex(1, TX.tissu(0xF3EFE8, 2));
  M.duvet = tex(1, TX.tissu(0xE2D8C6, 6));
  M.throwC = tex(1, TX.tissu(0x8C9A84, 3));
  M.terra = tex(1, TX.tissu(0xB8735A, 12));
  M.head = tex(1, TX.tissu(0xC8BBA6, 14));
  M.curtain = new THREE.MeshStandardMaterial({ map: TX.tissu(0xF4EFE6, 15), roughness: 1, transparent: true, opacity: 0.88, side: THREE.DoubleSide });
  M.dark = std(0x24272D, 0.35);
  M.screen = std(0x0E1013, 0.15, { metalness: 0.3 });
  M.metal = std(0xB4B8BD, 0.28, { metalness: 0.85 });
  M.brass = std(0xC8A46A, 0.3, { metalness: 0.9 });
  M.ceramic = std(0xFFFFFF, 0.08);
  M.basin = std(0xE6ECEF, 0.12);
  M.rug = tex(1, TX.tapis(0xD9CFBF));
  M.rug2 = tex(1, TX.tapis(0xB9AE9C));
  M.leaf = std(0x4F7343, 0.75);
  M.leaf2 = std(0x6C8C55, 0.75);
  M.pot = std(0xD8CBB8, 0.85);
  M.potDark = std(0x5D5650, 0.8);
  M.shade = std(0xF4E7CF, 0.9, { emissive: 0xffc98a, emissiveIntensity: 0.02 });
  M.glow = std(0xFFF3DD, 0.5, { emissive: 0xffd9a0, emissiveIntensity: 0.02 });
  lampes.push(M.shade, M.glow);
  M.mirror = std(0xC9D3DB, 0.03, { metalness: 0.55, envMapIntensity: 1.4 });
  M.showerGlass = new THREE.MeshStandardMaterial({ color: 0xDDE8EE, roughness: 0.05, transparent: true, opacity: 0.18, depthWrite: false });
  var ft = TX.faience(0xEDEAE4); M.faienceMap = ft.map; M.faienceSize = ft.size; M.faience = tex(0.2, ft.map);
  var ct = TX.carrelage(0xCFCAC2); M.tileMap = ct.map; M.tileSize = ct.size;
  M.book = [std(0x8C3B2E, 0.8), std(0x2F4A5C, 0.8), std(0xD9C9A8, 0.8), std(0x5E6B4E, 0.8), std(0x1F2329, 0.8)];
  M.art = [std(0xC77B58, 0.9), std(0x2E3F52, 0.9), std(0xE8DCC4, 0.9), std(0x8EA08A, 0.9)];
  M.frame = std(0xFBFAF7, 0.5);
  M.leafM = std(0xEDE8DF, 0.55);
  M.entry = std(0x3A4048, 0.5);
  M.win = std(0x3B4049, 0.45, { metalness: 0.5 });
  M.glass = new THREE.MeshStandardMaterial({ color: 0xA8C4DE, roughness: 0.04, metalness: 0.1, transparent: true, opacity: 0.16, depthWrite: false, envMapIntensity: 1.6 });
  M.washer = std(0xF5F5F3, 0.3);
  return M;
}

/* ---------- Briques (mêmes que les Allées) ---------- */
function fb(g, mat, x, z, w, d, h, y0) {
  var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, (y0 || 0) + h / 2, z); m.castShadow = true; m.receiveShadow = true; g.add(m); return m;
}
function rb(g, mat, x, z, w, d, h, y0, r) {
  r = Math.min(r || 0.05, w / 2 - 0.001, d / 2 - 0.001, h / 2 - 0.001);
  var m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, Math.max(r, 0.001)), mat);
  m.position.set(x, (y0 || 0) + h / 2, z); m.castShadow = true; m.receiveShadow = true; g.add(m); return m;
}
function cyl(g, mat, x, z, r, h, y0, seg, r2) {
  var m = new THREE.Mesh(new THREE.CylinderGeometry(r2 === undefined ? r : r2, r, h, seg || 24), mat);
  m.position.set(x, (y0 || 0) + h / 2, z); m.castShadow = true; m.receiveShadow = true; g.add(m); return m;
}
function ball(g, mat, x, y, z, r) {
  var m = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), mat);
  m.position.set(x, y, z); m.castShadow = true; g.add(m); return m;
}
function plant(g, x, z, s, dark) {
  s = s || 1;
  cyl(g, dark ? M.potDark : M.pot, x, z, 0.15 * s, 0.42 * s, 0, 24, 0.19 * s);
  var R = function (i) { return Math.sin(i * 12.9898 + x * 7.1 + z * 3.7) * 0.5 + 0.5; };
  for (var i = 0; i < 9; i++) {
    var a = i * 2.4, rr = 0.08 + R(i) * 0.16;
    ball(g, i % 2 ? M.leaf : M.leaf2, x + Math.cos(a) * rr * s, (0.62 + R(i + 3) * 0.55) * s, z + Math.sin(a) * rr * s, (0.12 + R(i + 7) * 0.1) * s);
  }
}
// chaise : le dossier est du côté « dos » (-1 : vers -z local, +1 : vers +z)
function chair(g, x, z, dos) {
  rb(g, M.oak, x, z, 0.44, 0.44, 0.04, 0.44, 0.015);
  [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]].forEach(function (o) { cyl(g, M.oakDark, x + o[0], z + o[1], 0.018, 0.44, 0, 10); });
  rb(g, M.oak, x, z + dos * 0.2, 0.42, 0.03, 0.22, 0.66, 0.01);
  [-1, 1].forEach(function (k) { cyl(g, M.oakDark, x + k * 0.18, z + dos * 0.2, 0.015, 0.44, 0.44, 8); });
  rb(g, M.cushion, x, z, 0.38, 0.38, 0.04, 0.48, 0.015);
}
function books(g, x, z, len, y) {
  var p = -len / 2, i = 0;
  while (p < len / 2 - 0.03) {
    var th = 0.025 + ((i * 37) % 5) * 0.006, hh = 0.18 + ((i * 53) % 4) * 0.025;
    fb(g, M.book[i % 5], x + p + th / 2, z, th, 0.16, hh, y);
    p += th + 0.004; i++;
  }
}
// tableau accroché au mur du dos (z = zMur), face vers +z
function artwork(g, x, zMur, w, h, y, i) {
  fb(g, M.oakDark, x, zMur + 0.015, w, 0.03, h, y);
  fb(g, M.linen, x, zMur + 0.032, w - 0.06, 0.004, h - 0.06, y + 0.03);
  fb(g, M.art[i % 4], x - w * 0.1, zMur + 0.036, w * 0.45, 0.004, h * 0.5, y + h * 0.22);
  fb(g, M.art[(i + 1) % 4], x + w * 0.15, zMur + 0.038, w * 0.3, 0.004, h * 0.35, y + h * 0.4);
}

/* ---------- Meubles, en repère local ---------- */
var FAB = {
  lit: function (g, w, d, it) {
    var bw = it.chevets ? w - 0.84 : w, L = Math.min(d, 2.1), z0 = -d / 2, cz = z0 + 0.1 + L / 2;
    rb(g, M.oakDark, 0, cz, bw + 0.04, L - 0.08, 0.22, 0.06, 0.02);          // sommier
    rb(g, M.linen, 0, cz + 0.01, bw - 0.02, L - 0.12, 0.22, 0.28, 0.06);    // matelas
    rb(g, M.duvet, 0, cz + 0.2, bw + 0.06, L - 0.5, 0.09, 0.47, 0.04);      // couette
    rb(g, M.throwC, 0, cz + L / 2 - 0.3, bw + 0.1, 0.45, 0.05, 0.53, 0.02); // plaid au pied
    rb(g, M.head, 0, z0 + 0.06, bw + 0.4, 0.12, 1.1, 0, 0.05);             // tête de lit tapissée
    var np = bw > 1.2 ? 2 : 1;
    for (var i = 0; i < np; i++) rb(g, M.linen, np === 2 ? (i ? 1 : -1) * bw / 4 : 0, z0 + 0.36, np === 2 ? bw / 2 - 0.1 : bw - 0.15, 0.32, 0.16, 0.5, 0.07);
    rb(g, M.terra, 0, z0 + 0.52, 0.42, 0.22, 0.14, 0.55, 0.06);
    if (it.chevets !== false) [-1, 1].forEach(function (s) {
      var nx = s * (bw / 2 + 0.24);
      if (!it.chevets && Math.abs(nx) + 0.21 > w / 2 + 0.6) return;
      rb(g, M.oak, nx, z0 + 0.25, 0.42, 0.42, 0.48, 0, 0.02);
      fb(g, M.dark, nx, z0 + 0.46, 0.3, 0.005, 0.004, 0.36);
      cyl(g, M.ceramic, nx, z0 + 0.22, 0.06, 0.16, 0.48, 18, 0.04);
      cyl(g, M.shade, nx, z0 + 0.22, 0.12, 0.17, 0.64, 24, 0.09);
    });
    artwork(g, 0, z0, Math.min(1.0, bw * 0.7), 0.6, 1.35, Math.round(it.x * 3) % 4);
    fb(g, M.rug2, 0, cz + 0.2, bw + 0.9, L * 0.75, 0.012);                   // tapis sous le lit
  },
  cuisine: function (g, w, d, it) {
    var dp = Math.min(d, 0.65), z0 = -d / 2, cz = z0 + dp / 2, col = it.role === "principal" && w >= 2.4;
    var wr = col ? w - 0.64 : w, xr = col ? -0.32 : 0;                       // partie basse (sans la colonne)
    fb(g, M.dark, xr, cz - 0.02, wr, dp - 0.06, 0.06, 0);                     // socle
    fb(g, M.sage, xr, cz, wr, dp - 0.02, 0.8, 0.06);                          // façades basses
    var n = Math.max(1, Math.round(wr / 0.6));
    for (var i = 1; i < n; i++) fb(g, M.dark, xr - wr / 2 + i * wr / n, z0 + dp - 0.005, 0.006, 0.006, 0.76, 0.08);
    for (i = 0; i < n; i++) fb(g, M.brass, xr - wr / 2 + (i + 0.5) * wr / n, z0 + dp + 0.006, 0.16, 0.014, 0.012, 0.8);
    fb(g, M.counter, xr, cz + 0.01, wr + 0.02, dp + 0.03, 0.04, 0.86);       // plan de travail
    fb(g, M.faience, xr, z0 + 0.006, wr, 0.012, 0.62, 0.9);                   // crédence
    if (it.role === "principal" && wr >= 1.0) {
      var xp = xr - wr / 2 + Math.min(0.5, wr * 0.28), xe = xr + wr / 2 - Math.min(0.55, wr * 0.3);
      fb(g, M.dark, xp, cz, 0.6, 0.52, 0.006, 0.9);                           // plaque
      [[-0.14, -0.12], [0.14, -0.12], [-0.14, 0.12], [0.14, 0.12]].forEach(function (o) { cyl(g, M.screen, xp + o[0], cz + o[1], 0.08, 0.002, 0.906, 24); });
      fb(g, M.metal, xe, cz + 0.02, 0.5, 0.4, 0.012, 0.886);                  // évier
      cyl(g, M.metal, xe, z0 + 0.06, 0.014, 0.32, 0.9, 10);                   // robinet
      fb(g, M.metal, xe, z0 + 0.15, 0.025, 0.2, 0.025, 1.2);
      fb(g, M.metal, xp, z0 + 0.22, 0.6, 0.42, 0.06, 1.48);                   // hotte
      fb(g, M.lacquer, xr + 0.35, z0 + 0.17, Math.max(0.6, wr - 1.0), 0.34, 0.7, 1.55);   // meubles hauts
      cyl(g, M.ceramic, xe - 0.4, cz - 0.1, 0.06, 0.12, 0.9, 16);
      cyl(g, M.potDark, xe - 0.55, cz - 0.12, 0.05, 0.2, 0.9, 16);
    } else {
      fb(g, M.lacquer, xr, z0 + 0.17, wr, 0.34, 0.7, 1.55);
      books(g, xr, cz - 0.1, Math.min(0.4, wr * 0.4), 0.9);
    }
    if (col) {                                                                // colonne réfrigérateur, en bois
      fb(g, M.oak, w / 2 - 0.31, cz, 0.62, dp, 2.2, 0);
      fb(g, M.brass, w / 2 - 0.58, z0 + dp + 0.01, 0.015, 0.02, 0.5, 0.9);
    }
  },
  baignoire: function (g, w, d) {
    rb(g, M.ceramic, 0, 0, w, d, 0.56, 0, 0.04);
    rb(g, M.basin, 0, 0, w - 0.16, d - 0.16, 0.02, 0.548, 0.06);
    fb(g, M.showerGlass, -w / 2 + 0.45, d / 2 - 0.02, 0.9, 0.01, 1.4, 0.56); // pare-baignoire
    cyl(g, M.metal, -w / 2 + 0.25, -d / 2 + 0.04, 0.012, 1.2, 0.8, 8);       // colonne de douche
    cyl(g, M.metal, -w / 2 + 0.25, -d / 2 + 0.16, 0.1, 0.01, 2.0, 24);
    fb(g, M.faience, 0, -d / 2 + 0.005, w, 0.01, 2.0, 0);                    // faïence derrière
  },
  douche: function (g, w, d) {
    fb(g, M.ceramic, 0, 0, w, d, 0.05);
    fb(g, M.showerGlass, 0, d / 2 - 0.01, w, 0.01, 1.95, 0.05);
    cyl(g, M.metal, -w / 2 + 0.15, -d / 2 + 0.04, 0.012, 1.25, 0.8, 8);
    cyl(g, M.metal, -w / 2 + 0.2, -d / 2 + 0.2, 0.11, 0.01, 2.05, 24);
    fb(g, M.faience, 0, -d / 2 + 0.005, w, 0.01, 2.1, 0);
  },
  vasque: function (g, w, d) {
    var dp = Math.min(d, 0.5), z0 = -d / 2;
    rb(g, M.oak, 0, z0 + dp / 2, w, dp, 0.45, 0.4, 0.02);                    // meuble suspendu
    rb(g, M.ceramic, 0, z0 + dp / 2 + 0.02, Math.min(0.5, w - 0.1), 0.4, 0.1, 0.85, 0.04);
    cyl(g, M.metal, 0, z0 + 0.07, 0.012, 0.18, 0.95, 8);
    fb(g, M.mirror, 0, z0 + 0.008, Math.min(0.8, w), 0.01, 0.8, 1.15);       // miroir
    fb(g, M.glow, 0, z0 + 0.03, Math.min(0.6, w - 0.1), 0.03, 0.03, 1.98);    // applique
    fb(g, M.faience, 0, z0 + 0.004, w + 0.2, 0.008, 1.1, 0);
  },
  wc: function (g, w, d) {
    var z0 = -d / 2;
    rb(g, M.ceramic, 0, z0 + 0.16 + 0.26, 0.36, 0.52, 0.4, 0, 0.08);         // cuvette
    rb(g, M.ceramic, 0, z0 + 0.08, 0.44, 0.14, 0.36, 0.42, 0.03);            // réservoir
    fb(g, M.metal, 0.3, z0 + 0.05, 0.04, 0.1, 0.02, 0.75);                    // dérouleur
  },
  "lave-linge": function (g, w, d) {
    rb(g, M.washer, 0, 0, Math.min(w, 0.6), Math.min(d, 0.6), 0.85, 0, 0.02);
    var hub = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.03, 32), M.dark);
    hub.rotation.x = Math.PI / 2; hub.position.set(0, 0.45, Math.min(d, 0.6) / 2 + 0.005); g.add(hub);
    fb(g, M.dark, 0.12, Math.min(d, 0.6) / 2 - 0.01, 0.2, 0.02, 0.05, 0.75);
  },
  canape: function (g, w, d, it) {
    var z0 = -d / 2, L = w - 0.32;
    rb(g, M.fabric, 0, z0 + 0.47, L, 0.92, 0.34, 0.08, 0.05);               // socle
    var n = Math.max(2, Math.round(L / 0.86));
    for (var i = 0; i < n; i++) rb(g, M.fabric, -L / 2 + (i + 0.5) * L / n, z0 + 0.53, L / n - 0.04, 0.72, 0.14, 0.42, 0.06);
    rb(g, M.fabric, 0, z0 + 0.12, L, 0.22, 0.42, 0.42, 0.08);               // dossier
    [-1, 1].forEach(function (k) { rb(g, M.fabric, k * (L / 2 + 0.08), z0 + 0.47, 0.16, 0.92, 0.26, 0.42, 0.06); });
    rb(g, M.cushion, -L * 0.22, z0 + 0.3, 0.44, 0.16, 0.4, 0.54, 0.08);
    rb(g, M.terra, L * 0.22, z0 + 0.3, 0.42, 0.16, 0.38, 0.54, 0.08);
    rb(g, M.throwC, L * 0.3, z0 + 0.55, 0.5, 0.7, 0.03, 0.56, 0.01);
    artwork(g, 0, z0 - 0.02, Math.min(1.1, L * 0.6), 0.7, 1.2, Math.round(it.z * 3) % 4);
  },
  basse: function (g) {
    fb(g, M.rug, 0, 0, 2.2, 1.7, 0.012);
    cyl(g, M.oak, 0, 0, 0.42, 0.035, 0.36, 40);
    cyl(g, M.oakDark, 0, 0, 0.06, 0.36, 0, 12);
    books(g, -0.1, -0.08, 0.24, 0.395);
    cyl(g, M.ceramic, 0.18, 0.12, 0.05, 0.14, 0.395, 16, 0.035);
  },
  table: function (g, w, d) {
    rb(g, M.oak, 0, 0, w, d, 0.04, 0.72, 0.01);
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (o) { cyl(g, M.oakDark, o[0] * (w / 2 - 0.1), o[1] * (d / 2 - 0.1), 0.025, 0.72, 0, 12); });
    [-1, 1].forEach(function (k) { chair(g, k * w / 4, -d / 2 - 0.2, -1); chair(g, k * w / 4, d / 2 + 0.2, 1); });
    cyl(g, M.ceramic, 0, 0, 0.13, 0.05, 0.76, 28, 0.17);
    ball(g, M.terra, -0.03, 0.83, -0.02, 0.04); ball(g, M.sage, 0.05, 0.83, 0.03, 0.04);
    ball(g, M.glow, 0, 2.05, 0, 0.17);                                      // suspension en verre opalin
    cyl(g, M.dark, 0, 0, 0.004, 0.3, 2.2, 6);
  },
  armoire: function (g, w, d) {
    fb(g, M.lacquer, 0, 0, w, d, 2.25);
    var n = Math.max(2, Math.round(w / 0.6));
    for (var i = 1; i < n; i++) fb(g, M.dark, -w / 2 + i * w / n, d / 2 + 0.003, 0.006, 0.006, 2.1, 0.08);
    for (i = 0; i < n; i++) fb(g, M.brass, -w / 2 + (i + 0.5 + (i % 2 ? -0.18 : 0.18)) * w / n, d / 2 + 0.012, 0.012, 0.02, 0.3, 0.95);
  },
  placard: function (g, w, d) { FAB.armoire(g, w, Math.max(d, 0.3)); },
  plante: function (g, w) { plant(g, 0, 0, w > 0.5 ? 1.1 : 0.95); },
  "salon-ext": function (g, w, d) {
    [-1, 1].forEach(function (k) {
      var x = k * (w / 2 - 0.32);
      rb(g, M.oakDark, x, 0.02, 0.6, 0.58, 0.36, 0, 0.02);
      rb(g, M.cushion, x, 0.04, 0.54, 0.52, 0.08, 0.36, 0.03);
      rb(g, M.oakDark, x, -0.25, 0.6, 0.06, 0.4, 0.36, 0.02);
    });
    cyl(g, M.oak, 0, 0.05, 0.22, 0.04, 0.42, 32);
    cyl(g, M.metal, 0, 0.05, 0.02, 0.42, 0, 8);
  }
};
var ROT = { h: 0, b: Math.PI, g: Math.PI / 2, d: -Math.PI / 2 };
export function meuble(parent, it) {
  var f = FAB[it.t]; if (!f) return null;
  var g = new THREE.Group();
  g.position.set(it.x, 0, it.z); g.rotation.y = ROT[it.dos] || 0;
  f(g, it.w, it.d, it);
  parent.add(g);
  return g;
}

/* ---------- Portes : bâti, vantail ouvert contre le mur, poignées ---------- */
export function porte(parent, p) {
  var a = new THREE.Vector2(p.a[0], p.a[1]), b = new THREE.Vector2(p.b[0], p.b[1]);
  var L = a.distanceTo(b), t = b.clone().sub(a).normalize(), horiz = Math.abs(t.x) > Math.abs(t.y);
  var n = horiz ? new THREE.Vector2(0, 1) : new THREE.Vector2(1, 0);
  var g = new THREE.Group(); parent.add(g);
  g.position.set(a.x, 0, a.y); g.rotation.y = -Math.atan2(t.y, t.x);       // repère local : x le long du mur, z = normale
  var nz = horiz ? 1 : -1;                                                   // la normale du plan devient ±z local après rotation
  var ep = p.ep + 0.05, wl = L - 0.12, hh = 2.04;
  fb(g, M.frame, 0.03, 0, 0.06, ep, 2.1);                                  // montants du bâti
  fb(g, M.frame, L - 0.03, 0, 0.06, ep, 2.1);
  fb(g, M.frame, L / 2, 0, L, ep, 0.06, 2.04);                             // traverse
  if (p.sans_battant) return g;
  var s = p.sens * nz, hx = p.gond === 0 ? 0.06 : L - 0.06, k = p.gond === 0 ? 1 : -1;
  var lx = hx + k * 0.025, lz = s * (p.ep / 2 + wl / 2 + 0.01);
  fb(g, p.entree ? M.entry : M.leafM, lx, lz, 0.04, wl, hh, 0.01);         // vantail ouvert à 90°
  var pz = s * (p.ep / 2 + wl - 0.07);
  fb(g, M.metal, lx + 0.045, pz, 0.03, 0.14, 0.025, 1.02);                  // poignées des deux côtés
  fb(g, M.metal, lx - 0.045, pz, 0.03, 0.14, 0.025, 1.02);
  return g;
}

/* ---------- Fenêtres : cadres alu sombre, montants, vitrage, rideaux côté intérieur ---------- */
export function fenetre(parent, f, rideaux, haut) {
  haut = haut || 2.15;
  var a = new THREE.Vector2(f.a[0], f.a[1]), b = new THREE.Vector2(f.b[0], f.b[1]);
  var L = a.distanceTo(b); if (L < 0.4) return null;
  var t = b.clone().sub(a).normalize();
  var g = new THREE.Group(); parent.add(g);
  g.position.set(a.x, 0, a.y); g.rotation.y = -Math.atan2(t.y, t.x);
  // côté intérieur en z local : la normale (-t.y, t.x) devient +z local
  var nl = new THREE.Vector2(-t.y, t.x), si = (nl.x * f.int[0] + nl.y * f.int[1]) > 0 ? 1 : -1;
  var d = 0.07, fr = 0.05;
  if (!f.facade) {
    fb(g, M.win, L / 2, 0, L, d, fr, 0.0);                                   // traverse basse
    fb(g, M.win, L / 2, 0, L, d, fr, haut - fr);                             // traverse haute
    fb(g, M.win, fr / 2, 0, fr, d, haut, 0); fb(g, M.win, L - fr / 2, 0, fr, d, haut, 0);
    var n = Math.max(1, Math.round(L / 1.2));
    for (var i = 1; i < n; i++) fb(g, M.win, i * L / n, 0, 0.045, d, haut - 2 * fr, fr);
    var v = fb(g, M.glass, L / 2, 0, L - 0.02, 0.012, haut - 0.04, 0.02); v.castShadow = false; v.receiveShadow = false;
    fb(g, M.win, L / 2, si * (d / 2 + 0.02), L, 0.04, 0.02, haut - 0.02).castShadow = false;
  }
  if (rideaux) {
    var off = si * (Math.max(f.ep, 0.12) / 2 + 0.1), cw = Math.min(0.55, L * 0.22);
    fb(g, M.metal, L / 2, off, L + 0.5, 0.02, 0.02, 2.42);                   // tringle
    [cw / 2 - 0.2, L - cw / 2 + 0.2].forEach(function (cx) {
      var m = Math.max(4, Math.round(cw / 0.09));
      for (var j = 0; j < m; j++) {
        var c = fb(g, M.curtain, cx - cw / 2 + (j + 0.5) * cw / m, off + (j % 2 ? 0.03 : 0), cw / m + 0.01, 0.015, 2.36, 0.04);
        c.castShadow = false;
      }
    });
  }
  return g;
}

/* ---------- Sol carrelé d'une pièce d'eau ---------- */
export function solCarrele(parent, poly) {
  var s = new THREE.Shape(poly.map(function (p) { return new THREE.Vector2(p[0], p[1]); }));
  var geo = new THREE.ShapeGeometry(s);
  var map = M.tileMap.clone(); map.needsUpdate = true; map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(1 / M.tileSize, 1 / M.tileSize);
  var m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: map, roughness: 0.3 }));
  m.rotation.x = Math.PI / 2; m.position.y = 0.024; m.receiveShadow = true;
  // ShapeGeometry est dans le plan xy : après la rotation, y du plan devient z (même sens), et la face regarde vers le bas
  m.material.side = THREE.DoubleSide;
  parent.add(m);
  return m;
}
