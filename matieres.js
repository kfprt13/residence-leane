/* Matières dessinées à la volée (canvas) : parquet, carrelage, tissus, bois,
   enduit, ciel du soir. Aucun fichier à télécharger, tout est généré ici. */
import * as THREE from "three";

function rnd(seed) {   // petit générateur pseudo-aléatoire stable
  var s = seed || 1;
  return function () { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
}
function canvasOf(w, h) { var c = document.createElement("canvas"); c.width = w; c.height = h; return c; }
function toTex(c, repeat, srgb) {
  var t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (repeat) t.repeat.set(repeat[0], repeat[1]);
  if (srgb !== false) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
function shade(hex, k) {   // éclaircit (k > 0) ou assombrit (k < 0) une couleur
  var r = (hex >> 16) & 255, g = (hex >> 8) & 255, b = hex & 255;
  var f = function (v) { return Math.round(Math.max(0, Math.min(255, k > 0 ? v + (255 - v) * k : v * (1 + k)))); };
  return "rgb(" + f(r) + "," + f(g) + "," + f(b) + ")";
}

// Parquet chêne à lames décalées. Une tuile = 8 lames de 16 cm, soit 1,28 m.
export function parquet() {
  var W = 1024, c = canvasOf(W, W), x = c.getContext("2d"), R = rnd(7);
  var bump = canvasOf(W, W), bx = bump.getContext("2d");
  bx.fillStyle = "#fff"; bx.fillRect(0, 0, W, W);
  var rows = 8, rh = W / rows, tones = [0xC39A6B, 0xB98D5E, 0xCBA477, 0xB48A5C, 0xC79E70, 0xBE9264];
  for (var r = 0; r < rows; r++) {
    var pos = -R() * W, y = r * rh;
    while (pos < W) {
      var len = W * (0.45 + R() * 0.55), base = tones[Math.floor(R() * tones.length)];
      x.fillStyle = shade(base, (R() - 0.5) * 0.12);
      x.fillRect(pos, y, len, rh);
      // veinage
      for (var k = 0; k < 26; k++) {
        x.strokeStyle = "rgba(90,60,30," + (0.04 + R() * 0.07) + ")";
        x.lineWidth = 0.6 + R() * 1.4;
        x.beginPath();
        var yy = y + R() * rh;
        x.moveTo(pos, yy);
        for (var s = 0; s <= 8; s++) x.lineTo(pos + len * s / 8, yy + Math.sin(s * 0.9 + k) * (1 + R() * 3));
        x.stroke();
      }
      // joints
      x.fillStyle = "rgba(60,40,22,.55)"; x.fillRect(pos, y, 2, rh);
      bx.fillStyle = "#555"; bx.fillRect(pos, y, 2, rh);
      pos += len;
    }
    x.fillStyle = "rgba(60,40,22,.5)"; x.fillRect(0, y, W, 2);
    bx.fillStyle = "#555"; bx.fillRect(0, y, W, 2);
  }
  return { map: toTex(c), bump: toTex(bump, null, false), size: 1.28 };
}

// Carrelage 60 x 60 cm, joints fins. Une tuile = 4 carreaux, soit 1,2 m.
export function carrelage(hex) {
  var W = 512, c = canvasOf(W, W), x = c.getContext("2d"), R = rnd(3), n = 4, s = W / n;
  for (var i = 0; i < n; i++) for (var j = 0; j < n; j++) {
    x.fillStyle = shade(hex, (R() - 0.5) * 0.05);
    x.fillRect(i * s, j * s, s, s);
    for (var k = 0; k < 40; k++) { x.fillStyle = "rgba(0,0,0," + R() * 0.03 + ")"; x.fillRect(i * s + R() * s, j * s + R() * s, 3, 3); }
  }
  x.strokeStyle = "rgba(150,145,138,.9)"; x.lineWidth = 3;
  for (var t = 0; t <= n; t++) { x.beginPath(); x.moveTo(t * s, 0); x.lineTo(t * s, W); x.stroke(); x.beginPath(); x.moveTo(0, t * s); x.lineTo(W, t * s); x.stroke(); }
  return { map: toTex(c), size: 1.2 };
}

// Faïence murale (carreaux allongés), pour la salle de bains et la crédence
export function faience(hex) {
  var W = 512, c = canvasOf(W, W), x = c.getContext("2d"), R = rnd(11), cols = 4, rows = 12;
  var cw = W / cols, rh = W / rows;
  for (var r = 0; r < rows; r++) for (var i = -1; i < cols; i++) {
    var off = r % 2 ? cw / 2 : 0;
    x.fillStyle = shade(hex, (R() - 0.5) * 0.06);
    x.fillRect(i * cw + off, r * rh, cw, rh);
    x.fillStyle = "rgba(255,255,255,.18)"; x.fillRect(i * cw + off + 4, r * rh + 3, cw * 0.6, 2);
  }
  x.strokeStyle = "rgba(170,165,158,.9)"; x.lineWidth = 2;
  for (r = 0; r <= rows; r++) { x.beginPath(); x.moveTo(0, r * rh); x.lineTo(W, r * rh); x.stroke(); }
  for (r = 0; r < rows; r++) for (i = 0; i <= cols; i++) {
    var o = r % 2 ? cw / 2 : 0; x.beginPath(); x.moveTo(i * cw + o, r * rh); x.lineTo(i * cw + o, (r + 1) * rh); x.stroke();
  }
  return { map: toTex(c), size: 0.6 };
}

// Tissu : trame fine et légères irrégularités
export function tissu(hex, seed) {
  var W = 256, c = canvasOf(W, W), x = c.getContext("2d"), R = rnd(seed || 5);
  x.fillStyle = shade(hex, 0); x.fillRect(0, 0, W, W);
  for (var i = 0; i < W; i += 2) {
    x.fillStyle = "rgba(0,0,0," + (0.03 + R() * 0.04) + ")"; x.fillRect(i, 0, 1, W);
    x.fillStyle = "rgba(255,255,255," + (0.02 + R() * 0.04) + ")"; x.fillRect(0, i, W, 1);
  }
  for (var k = 0; k < 900; k++) { x.fillStyle = "rgba(0,0,0," + R() * 0.05 + ")"; x.fillRect(R() * W, R() * W, 2, 1); }
  return toTex(c, [3, 3]);
}

// Bois des meubles : veinage longitudinal
export function bois(hex, seed) {
  var W = 512, c = canvasOf(W, W), x = c.getContext("2d"), R = rnd(seed || 9);
  x.fillStyle = shade(hex, 0); x.fillRect(0, 0, W, W);
  for (var k = 0; k < 90; k++) {
    x.strokeStyle = "rgba(70,45,20," + (0.03 + R() * 0.08) + ")";
    x.lineWidth = 0.5 + R() * 2;
    var y = R() * W; x.beginPath(); x.moveTo(0, y);
    for (var s = 0; s <= 16; s++) x.lineTo(W * s / 16, y + Math.sin(s * 0.7 + k) * (2 + R() * 5));
    x.stroke();
  }
  return toTex(c, [1, 1]);
}

// Tapis : laine écrue, bordure tissée
export function tapis(hex) {
  var W = 512, c = canvasOf(W, W), x = c.getContext("2d"), R = rnd(13);
  x.fillStyle = shade(hex, 0); x.fillRect(0, 0, W, W);
  for (var k = 0; k < 6000; k++) { x.fillStyle = "rgba(" + (R() > 0.5 ? "255,255,255" : "0,0,0") + "," + R() * 0.06 + ")"; x.fillRect(R() * W, R() * W, 2, 2); }
  x.strokeStyle = shade(hex, -0.25); x.lineWidth = 10; x.strokeRect(26, 26, W - 52, W - 52);
  x.lineWidth = 3; x.strokeRect(48, 48, W - 96, W - 96);
  return toTex(c);
}

// Enduit des murs : grain très léger pour casser l'aspect « plastique »
export function enduit() {
  var W = 256, c = canvasOf(W, W), x = c.getContext("2d"), R = rnd(17);
  x.fillStyle = "#808080"; x.fillRect(0, 0, W, W);
  for (var k = 0; k < 5000; k++) { var v = Math.floor(110 + R() * 40); x.fillStyle = "rgb(" + v + "," + v + "," + v + ")"; x.fillRect(R() * W, R() * W, 2, 2); }
  return toTex(c, [4, 4], false);
}

// Vue depuis les fenêtres : ciel, immeubles du quartier et arbres de la rue.
// kind : « jour », « soir » ou « nuit ». L'horizon est à 55 % de la hauteur.
export function ciel(kind) {
  var W = 2048, Hh = 1024, c = canvasOf(W, Hh), x = c.getContext("2d"), R = rnd(21), hz = Math.round(Hh * 0.555);
  var P = {
    jour: { sky: ["#5d8fc9", "#8fb6df", "#cfe0ee", "#e9eef0"], far: "#b9c3cc", near: [0xd8d1c4, 0xc9c1b3, 0xe2ddd3, 0xbfb6a8], win: "rgba(70,90,110,.55)", lit: 0, tree: ["#5f7a4c", "#4d673d", "#6f8a58"], ground: "#8d8a82" },
    soir: { sky: ["#22355e", "#4d5f8e", "#c98f7a", "#f0b27a"], far: "#6c6a7d", near: [0x5b5a66, 0x67646f, 0x524f5c, 0x726c74], win: "rgba(40,40,52,.6)", lit: 0.35, tree: ["#2f3a2e", "#273126", "#36422f"], ground: "#3d3c44" },
    nuit: { sky: ["#070c18", "#0d1729", "#1b2742", "#2a3550"], far: "#1c2333", near: [0x20263a, 0x1a2032, 0x262c40, 0x1e2436], win: "rgba(10,12,20,.7)", lit: 0.55, tree: ["#0e1410", "#121a14", "#0b100c"], ground: "#141820" }
  }[kind || "soir"];
  var g = x.createLinearGradient(0, 0, 0, hz);
  g.addColorStop(0, P.sky[0]); g.addColorStop(0.55, P.sky[1]); g.addColorStop(0.88, P.sky[2]); g.addColorStop(1, P.sky[3]);
  x.fillStyle = g; x.fillRect(0, 0, W, hz);
  x.fillStyle = P.ground; x.fillRect(0, hz, W, Hh - hz);
  // immeubles lointains, voilés
  x.fillStyle = P.far;
  for (var i = 0; i < 90; i++) { var w0 = 30 + R() * 70, h0 = 14 + R() * 40; x.fillRect(R() * W, hz - h0, w0, h0); }
  // immeubles du quartier : façades à fenêtres régulières
  var px = -20;
  while (px < W) {
    var bw = 45 + R() * 80, bh = 22 + R() * 50, by = hz - bh, base = P.near[Math.floor(R() * P.near.length)];
    x.fillStyle = shade(base, (R() - 0.5) * 0.08); x.fillRect(px, by, bw, bh);
    x.fillStyle = "rgba(0,0,0,.12)"; x.fillRect(px, by, bw, 3);                     // acrotère
    var fw = 4, fh = 5, gx = 8, gy = 9;
    for (var yy = by + 8; yy < hz - 12; yy += gy) for (var xx = px + 7; xx < px + bw - 10; xx += gx) {
      var on = R() < P.lit;
      x.fillStyle = on ? "rgba(255," + Math.floor(196 + R() * 40) + ",130," + (0.75 + R() * 0.25) + ")" : P.win;
      x.fillRect(xx, yy, fw, fh);
    }
    px += bw + 4 + R() * 18;
  }
  // arbres d'alignement au premier plan
  for (var t = 0; t < 70; t++) {
    var tx = R() * W, tr = 10 + R() * 16, ty = hz - tr * 0.3 + R() * 4;
    for (var k = 0; k < 5; k++) {
      x.fillStyle = P.tree[(t + k) % 3];
      x.beginPath(); x.arc(tx + (R() - 0.5) * tr, ty - R() * tr * 0.6, tr * (0.55 + R() * 0.35), 0, Math.PI * 2); x.fill();
    }
  }
  var tex = toTex(c);
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}
export function cielDuSoir() { return ciel("soir"); }

// Fond de la vue 3D (même dégradé que la page)
export function fondNuit() {
  var c = canvasOf(512, 512), x = c.getContext("2d");
  var g = x.createRadialGradient(256, 205, 20, 256, 256, 420);
  g.addColorStop(0, "#1B2A45"); g.addColorStop(0.7, "#0E1726"); g.addColorStop(1, "#0E1726");
  x.fillStyle = g; x.fillRect(0, 0, 512, 512);
  var t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
