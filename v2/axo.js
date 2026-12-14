/* Résidence Léane, version 2 : logement A 306 en axonométrie coupée, pièces cliquables, vues à 360°.
   Géométrie : maquette Blender du 3e étage (../donnees/blender/etage3.json), elle-même tirée des plans de vente.
   On ne garde que le logement : ses objets, plus les murs, la dalle et la façade qui tombent dans son emprise.
   Coupe horizontale à 1 m ; les murs du premier plan sont coupés plus bas pour bien lire l'intérieur.
   Repère : x du plan vers la droite, z du plan vers le boulevard du Midi, y vers le haut (sol du logement à 0). */
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import * as TX from "../matieres.js";
import * as MOB from "../mobilier3d.js";

var LOT = "A 306", NIV = 3, NIV_BLENDER = 3.2, DON = "../donnees/";
var COUPE = 1.0, COUPE_AVANT = 0.32, BANDE_AVANT = 0.75;
var AZIMUT = -0.62, PENTE = 0.62;            // vue depuis le boulevard, côté gauche ; pente ≈ 35°
var gsap = window.gsap;
var $ = function (id) { return document.getElementById(id); };
var CALME = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
var INFO = (window.LOTS || []).filter(function (l) { return l.id === LOT; })[0] || {};

// Panoramas réalistes livrés (images équirectangulaires 2:1). Une pièce absente ici est montrée en 3D.
var PANOS = {
  "Pièce principale": { src: "pano/piece-principale.jpg", ia: true },
};
// Vues réalistes : panoramas 21:9 (140°, appareil à 1,45 m) qu'on fait glisser ; 16:9 là où le panorama n'est pas encore fait.
var VUES = {
  "Pièce principale": [{ src: "vues/pano-sejour-1.jpg?v=7", ia: true }, { src: "vues/pano-sejour-2.jpg?v=7", ia: true }],
  "Cuisine": [{ src: "vues/pano-cuisine.jpg?v=7", ia: true }],
  "Chambre 1": [{ src: "vues/pano-chambre-1.jpg?v=7", ia: true }],
  "Chambre 2": [{ src: "vues/pano-chambre-2.jpg?v=7", ia: true }],
  "Chambre 3": [{ src: "vues/chambre-3.jpg?v=6", ia: true }],
  "Sdb": [{ src: "vues/sdb.jpg?v=6", ia: true }],
  "Terrasse 1": [{ src: "vues/terrasse-1.jpg?v=6", ia: true }],
  "Terrasse 2": [{ src: "vues/terrasse-2.jpg?v=6", ia: true }],
};
// Axonométrie : image réaliste (IA, calée sur la maquette) par défaut ; ?3d pour la maquette 3D tournante et les exports.
var IMAGE = !new URLSearchParams(location.search).has("3d");
var PLAN = { l: 2752, h: 1536 };

/* ---------- Coupe : un seul jeu de réglages pour toutes les matières ---------- */
var MARGE = 0.42;
var U = { uCut: { value: COUPE }, uBas: { value: COUPE_AVANT }, uActif: { value: 1 }, uBox: { value: new THREE.Vector4(0, 0, BANDE_AVANT, 0) },
  uMasque: { value: null }, uMasqueBox: { value: new THREE.Vector4(0, 0, 1, 1) } };
// emprise du logement (élargie de MARGE) dessinée dans une image : ce qui tombe dehors (murs et dalle des voisins) est retiré
var GLSL_ZONE = "uniform sampler2D uMasque; uniform vec4 uMasqueBox;\n" +
  "bool dansZone(vec2 p) { vec2 q = (p - uMasqueBox.xy) / uMasqueBox.zw; if (q.x < 0.0 || q.y < 0.0 || q.x > 1.0 || q.y > 1.0) return false; return texture2D(uMasque, q).r > 0.5; }";
function masque(zone, zb) {
  var N = 1024, w = zb[2] - zb[0], h = zb[3] - zb[1], s = N / Math.max(w, h);
  var c = document.createElement("canvas"); c.width = c.height = N;
  var x = c.getContext("2d"); x.fillStyle = x.strokeStyle = "#fff"; x.lineJoin = "round"; x.lineWidth = 2 * MARGE * s;
  x.beginPath(); zone.forEach(function (q, i) { var px = (q[0] - zb[0]) * s, py = (q[1] - zb[1]) * s; i ? x.lineTo(px, py) : x.moveTo(px, py); });
  x.closePath(); x.fill(); x.stroke();
  var t = new THREE.CanvasTexture(c); t.flipY = false; t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false;
  U.uMasque.value = t; U.uMasqueBox.value.set(zb[0], zb[1], N / s, N / s);
}
function couper(m, mur) {
  if (!m || m.userData.coupe) return m;
  m.userData.coupe = true;
  m.side = THREE.DoubleSide; m.shadowSide = THREE.FrontSide;
  m.onBeforeCompile = function (sh) {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = "varying vec3 vWp;\n" + sh.vertexShader.replace("#include <project_vertex>",
      "#include <project_vertex>\n  vWp = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    sh.fragmentShader = "uniform float uCut, uBas, uActif; uniform vec4 uBox; varying vec3 vWp;\n" + GLSL_ZONE + "\n" + sh.fragmentShader
      .replace("#include <clipping_planes_fragment>",
        "#include <clipping_planes_fragment>\n  if (uActif > 0.5) { float h = uCut;" +
        (mur ? " if (vWp.z > uBox.y - uBox.z || vWp.x < uBox.x + uBox.z) h = uBas;" : "") +
        " if (vWp.y > h || !dansZone(vWp.xz)) discard; }")
      .replace("#include <dithering_fragment>",
        "#include <dithering_fragment>\n  if (uActif > 0.5 && !gl_FrontFacing) gl_FragColor = vec4(0.16, 0.15, 0.14, 1.0);");
  };
  m.customProgramCacheKey = function () { return "coupe" + (mur ? 1 : 0); };
  m.needsUpdate = true;
  return m;
}

/* ---------- Scène ---------- */
var canvas = $("scene3d"), renderer, scene, camera, panoScene, panoCam, sun, hemi, lampePano;
var maquette = new THREE.Group(), plafonds = new THREE.Group(), zones = new THREE.Group();
var mats = {}, cible = new THREE.Vector3(), centre = new THREE.Vector3(), rayon = 10;
var azimut = AZIMUT, azimutVise = AZIMUT, zoomBase = 1, mode = "attente", pret = null, survol = null;
var raycaster = new THREE.Raycaster(), pointeur = new THREE.Vector2();
var PIECES = [], parNom = {}, etiquettes = {};

function init() {
  renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  scene = new THREE.Scene();
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(renderer), 0.04).texture;
  hemi = new THREE.HemisphereLight(0xfff6ea, 0xb9b2a6, 0.75); scene.add(hemi);
  sun = new THREE.DirectionalLight(0xffe9cf, 2.4);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.02; sun.shadow.radius = 5;
  scene.add(sun, sun.target);
  lampePano = new THREE.PointLight(0xfff1de, 0, 9, 1.4); scene.add(lampePano);
  var sol = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.ShadowMaterial({ opacity: 0.16 }));
  sol.rotation.x = -Math.PI / 2; sol.position.y = -0.3; sol.receiveShadow = true; sol.name = "ombre";
  scene.add(sol, maquette, plafonds, zones);
  plafonds.visible = false;
  camera = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 400);
  panoScene = new THREE.Scene();
  panoCam = new THREE.PerspectiveCamera(72, 1, 0.1, 100);
  window.addEventListener("resize", taille);
  taille();
  renderer.setAnimationLoop(boucle);
}

/* ---------- Matières (reprises de la version 1, textures Poly Haven CC0) ---------- */
var PH = DON + "polyhaven/", chargeur = new THREE.TextureLoader(), phTex = {};
function phImage(id, k, t, srgb) {
  var cle = id + k + t; if (phTex[cle]) return phTex[cle];
  var x = chargeur.load(PH + id + "/" + k + ".jpg");
  x.wrapS = x.wrapT = THREE.RepeatWrapping; x.repeat.set(1 / t, 1 / t); x.anisotropy = 8;
  if (srgb) x.colorSpace = THREE.SRGBColorSpace;
  return (phTex[cle] = x);
}
function habiller(m, id, t, teinte, relief) {
  if (!m || m.userData.ph) return m;
  m.map = phImage(id, "diff", t, true); m.normalMap = phImage(id, "nor", t, false);
  m.normalScale = new THREE.Vector2(relief || 1, relief || 1);
  m.roughnessMap = phImage(id, "rough", t, false); m.roughness = 1; m.bumpMap = null;
  m.color.setHex(teinte || 0xffffff); m.userData.ph = id; m.needsUpdate = true;
  return m;
}
function std(o) { return new THREE.MeshStandardMaterial(o); }
function matieres() {
  MOB.matieres();
  var M = MOB.M;
  mats.mur = habiller(std({ color: 0xF6F3EC }), "white_plaster_02", 1.0, 0xF6F3EC, 0.15);
  mats.parquet = habiller(std({}), "wood_floor", 1.7, 0xF2E6D8);
  mats.carreau = habiller(std({}), "floor_tiles_06", 3.0, 0xE2DED6);
  mats.terrasse = habiller(std({}), "patio_tiles", 2.15, 0xB9B3A7);
  mats.dalle = std({ color: 0xCFC9BD, roughness: 0.95 });
  mats.plafond = std({ color: 0xF7F5F1, roughness: 1 });
  mats.garde = std({ color: 0x2E3138, roughness: 0.5, metalness: 0.6 });
  mats.verre = std({ color: 0xA8C4DE, roughness: 0.04, metalness: 0.1, transparent: true, opacity: 0.22, depthWrite: false, envMapIntensity: 1.6 });
  mats.pierre = habiller(std({}), "white_sandstone_bricks_03", 2.0, 0xEDE3D0);
  mats.socle = habiller(std({}), "sandstone_blocks_08", 3.0, 0xD9CCB4);
  mats.brique = habiller(std({}), "red_brick_03", 1.0, 0xC2584C);
  mats.ardoise = habiller(std({}), "roof_slates_03", 3.0, 0x5A5F66);
  habiller(M.faience, "long_white_tiles", 1.27, 0xF4F2EE);
  habiller(M.fabric, "velour_velvet", 0.28, 0xB3ADA2); habiller(M.cushion, "velour_velvet", 0.28, 0xE2DCD0);
  habiller(M.linen, "rough_linen", 0.27, 0xF6F2EB); habiller(M.duvet, "rough_linen", 0.27, 0xE8DFCF);
  habiller(M.throwC, "rough_linen", 0.27, 0x96A48E); habiller(M.head, "velour_velvet", 0.28, 0xCFC3AF);
  habiller(M.oak, "oak_veneer_01", 1.83, 0xFFF4E6); habiller(M.oakDark, "oak_veneer_01", 1.83, 0x9A7A5C);
  ["mur", "pierre", "socle", "brique", "ardoise", "garde", "dalle"].forEach(function (k) { couper(mats[k], true); });
  ["parquet", "carreau", "terrasse"].forEach(function (k) { couper(mats[k], false); });
}
var MURS = { "Mur (enduit)": 1, "Pierre de façade": 1, "Pierre socle": 1, "Brique": 1, "Ardoise": 1, "Garde-corps": 1, "Corniche": 1, "Pare-vue": 1, "Dalle béton": 1, "win": 1, "frame": 1, "glass": 1 };
function matiere(nom, m) {
  var M = MOB.M, k;
  var t = { "Mur (enduit)": mats.mur, "Carrelage": mats.carreau, "Parquet": mats.parquet, "Sol extérieur": mats.terrasse,
    "Dalle béton": mats.dalle, "Faux plafond": mats.plafond, "Garde-corps": mats.garde, "Pierre de façade": mats.pierre,
    "Pierre socle": mats.socle, "Brique": mats.brique, "Ardoise": mats.ardoise, "glass": mats.verre }[nom];
  if (t) return t;
  if ((k = /^livre (\d)$/.exec(nom))) return couper(M.book[+k[1]]);
  if ((k = /^tableau (\d)$/.exec(nom))) return couper(M.art[+k[1]]);
  if (M[nom] && M[nom].isMaterial) return couper(M[nom], !!MURS[nom]);
  return couper(m, !!MURS[nom]);
}

/* ---------- Lecture de la maquette ---------- */
function glbDe(doc) {
  var bin = atob(doc.glbgz), u = new Uint8Array(bin.length);
  for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
}
function versGlb(doc) {
  var uri = doc.buffers[0].uri, bin = atob(uri.slice(uri.indexOf(",") + 1));
  delete doc.buffers[0].uri;
  var js = new TextEncoder().encode(JSON.stringify(doc));
  var lj = (js.length + 3) & ~3, lb = (bin.length + 3) & ~3, tot = 12 + 8 + lj + 8 + lb;
  var buf = new ArrayBuffer(tot), dv = new DataView(buf), u8 = new Uint8Array(buf);
  dv.setUint32(0, 0x46546C67, true); dv.setUint32(4, 2, true); dv.setUint32(8, tot, true);
  dv.setUint32(12, lj, true); dv.setUint32(16, 0x4E4F534A, true);
  u8.set(js, 20); for (var i = js.length; i < lj; i++) u8[20 + i] = 0x20;
  var o = 20 + lj; dv.setUint32(o, lb, true); dv.setUint32(o + 4, 0x004E4942, true);
  for (var k = 0; k < bin.length; k++) u8[o + 8 + k] = bin.charCodeAt(k);
  return buf;
}
function dansPoly(x, z, p) {
  var c = false;
  for (var i = 0, j = p.length - 1; i < p.length; j = i++) {
    if ((p[i][1] > z) !== (p[j][1] > z) && x < (p[j][0] - p[i][0]) * (z - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c;
  }
  return c;
}
function distSeg(x, z, a, b) {
  var dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz, t = l ? ((x - a[0]) * dx + (z - a[1]) * dz) / l : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz);
}
function pres(x, z, p, marge) {
  if (dansPoly(x, z, p)) return true;
  for (var i = 0; i < p.length - 1; i++) if (distSeg(x, z, p[i], p[i + 1]) < marge) return true;
  return false;
}
function uvMonde(geo) {
  var p = geo.attributes.position, n = geo.attributes.normal, uv = new Float32Array(p.count * 2);
  for (var i = 0; i < p.count; i++) {
    var ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    if (ay >= ax && ay >= az) { uv[2 * i] = p.getX(i); uv[2 * i + 1] = p.getZ(i); }
    else if (ax >= az) { uv[2 * i] = p.getZ(i); uv[2 * i + 1] = p.getY(i); }
    else { uv[2 * i] = p.getX(i); uv[2 * i + 1] = p.getY(i); }
  }
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
}
// découpe les grands triangles (dalle, longs murs) en morceaux de moins de « max » mètres
function subdiviser(geo, zb, max) {
  var p = geo.attributes.position, n = geo.attributes.normal, P = [], N = [];
  function tri(a, b, c, na, d) {
    var lab = a.distanceTo(b), lbc = b.distanceTo(c), lca = c.distanceTo(a), m = Math.max(lab, lbc, lca);
    if (m <= max || d > 16) { P.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z); N.push(na.x, na.y, na.z, na.x, na.y, na.z, na.x, na.y, na.z); return; }
    if (m === lab) { var ab = a.clone().lerp(b, 0.5); tri(a, ab, c, na, d + 1); tri(ab, b, c, na, d + 1); }
    else if (m === lbc) { var bc = b.clone().lerp(c, 0.5); tri(a, b, bc, na, d + 1); tri(a, bc, c, na, d + 1); }
    else { var ca = c.clone().lerp(a, 0.5); tri(a, b, ca, na, d + 1); tri(ca, b, c, na, d + 1); }
  }
  for (var i = 0; i < p.count; i += 3) {
    var a = new THREE.Vector3().fromBufferAttribute(p, i), b = new THREE.Vector3().fromBufferAttribute(p, i + 1), c = new THREE.Vector3().fromBufferAttribute(p, i + 2);
    if (Math.max(a.x, b.x, c.x) < zb[0] || Math.min(a.x, b.x, c.x) > zb[2] || Math.max(a.z, b.z, c.z) < zb[1] || Math.min(a.z, b.z, c.z) > zb[3]) continue;
    tri(a, b, c, new THREE.Vector3().fromBufferAttribute(n, i), 0);
  }
  var g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3));
  return g;
}
// garde les triangles dont le centre tombe dans l'emprise du logement (élargie de « marge »)
function filtrer(geo, zone, marge) {
  var p = geo.attributes.position, n = geo.attributes.normal, P = [], N = [];
  for (var i = 0; i < p.count; i += 3) {
    var cx = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3, cz = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3;
    if (!pres(cx, cz, zone, marge)) continue;
    for (var k = 0; k < 3; k++) { P.push(p.getX(i + k), p.getY(i + k), p.getZ(i + k)); N.push(n.getX(i + k), n.getY(i + k), n.getZ(i + k)); }
  }
  if (!P.length) return null;
  var g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3));
  return g;
}

var MODELES = { "plante": "potted_plant_02", "basse": "modern_coffee_table_01", "salon-ext": "outdoor_table_chair_set_01" };
var ROTS = { h: 0, b: Math.PI, g: Math.PI / 2, d: -Math.PI / 2 };
function poserModeles(liste, zone) {
  var cache = {};
  return Promise.all((liste || []).filter(function (it) { return MODELES[it.t] && dansPoly(it.x, it.z, zone); }).map(function (it) {
    var id = MODELES[it.t];
    cache[id] = cache[id] || fetch(PH + id + "/modele.json").then(function (r) { return r.json(); })
      .then(function (doc) { return new Promise(function (ok, ko) { new GLTFLoader().parse(versGlb(doc), PH + id + "/", function (g) { ok(g.scene); }, ko); }); })
      .then(function (sc) {
        sc.traverse(function (o) { if (o.isMesh) { o.castShadow = o.receiveShadow = true; [].concat(o.material).forEach(function (m) { couper(m); }); } });
        var b = new THREE.Box3().setFromObject(sc);
        sc.userData.T = b.getSize(new THREE.Vector3()); sc.userData.bas = b.min.clone(); sc.userData.c = b.getCenter(new THREE.Vector3());
        return sc;
      }).catch(function () { return null; });
    return cache[id].then(function (src) {
      if (!src) return;
      var T = src.userData.T, o = new THREE.Group(), c = src.clone(true), inner = new THREE.Group();
      c.position.set(-src.userData.c.x, -src.userData.bas.y, -src.userData.c.z);
      var tourne = (T.z > T.x) !== (it.d > it.w);
      inner.add(c); if (tourne) inner.rotation.y = Math.PI / 2;
      var fx = tourne ? T.z : T.x, fz = tourne ? T.x : T.z;
      inner.scale.setScalar(it.t === "plante" ? 1 : Math.min(1, it.w / fx, it.d / fz));
      o.add(inner); o.position.set(it.x, 0, it.z); o.rotation.y = it.th !== undefined ? it.th : (ROTS[it.dos] || 0);
      maquette.add(o);
    });
  }));
}

function charger() {
  var plan = fetch(DON + "etage" + NIV + ".json").then(function (r) { if (!r.ok) throw new Error("plan"); return r.json(); });
  var glb = fetch(DON + "blender/etage" + NIV + ".json").then(function (r) { if (!r.ok) throw new Error("maquette"); return r.json(); })
    .then(glbDe).then(function (buf) { return new Promise(function (ok, ko) { new GLTFLoader().parse(buf, "", function (g) { ok(g.scene); }, ko); }); });
  return Promise.all([plan, glb]).then(function (x) { return construire(x[0], x[1]); });
}

function construire(d, sc) {
  matieres();
  var zone = d.lots[LOT].zone, paquets = {}, dy = -NIV * NIV_BLENDER;
  var zb = [1e9, 1e9, -1e9, -1e9];
  zone.forEach(function (q) { zb[0] = Math.min(zb[0], q[0]); zb[1] = Math.min(zb[1], q[1]); zb[2] = Math.max(zb[2], q[0]); zb[3] = Math.max(zb[3], q[1]); });
  zb = [zb[0] - 1, zb[1] - 1, zb[2] + 1, zb[3] + 1];
  masque(zone, zb);
  sc.updateMatrixWorld(true);
  sc.traverse(function (o) {
    if (!o.isMesh) return;
    var ud = {}, q = o;
    while (q) { if (q.userData && q.userData.type) { ud = q.userData; break; } q = q.parent; }
    var type = ud.type || "", lot = ud.lot || "";
    if (lot && lot !== LOT) return;
    if (type === "circulation" || type === "emprise") return;
    if (type === "meuble" && MODELES[ud.meuble]) return;
    var geo = new THREE.BufferGeometry();
    geo.setAttribute("position", o.geometry.attributes.position.clone());
    geo.setAttribute("normal", o.geometry.attributes.normal.clone());
    if (o.geometry.index) geo.setIndex(o.geometry.index.clone());
    geo = geo.index ? geo.toNonIndexed() : geo;
    var leve = (type === "sol" && o.material.name !== "Parquet") || type === "exterieur" ? 0.006 : 0;
    geo.applyMatrix4(new THREE.Matrix4().makeTranslation(0, dy + leve, 0).multiply(o.matrixWorld));
    if (!lot) { geo = filtrer(subdiviser(geo, zb, 0.3), zone, MARGE + 0.1); if (!geo) return; }
    uvMonde(geo);
    var role = type === "plafond" ? "plafond" : "decor", cle = role + "|" + o.material.name;
    (paquets[cle] = paquets[cle] || { role: role, nom: o.material.name, m: o.material, geos: [] }).geos.push(geo);
  });
  Object.keys(paquets).forEach(function (cle) {
    var e = paquets[cle], geo = mergeGeometries(e.geos, false);
    if (e.role === "plafond") { var pl = new THREE.Mesh(geo, mats.plafond); pl.receiveShadow = true; plafonds.add(pl); return; }
    var m = matiere(e.nom, e.m), o = new THREE.Mesh(geo, m);
    o.castShadow = !m.transparent; o.receiveShadow = !m.transparent;
    maquette.add(o);
  });
  // emprise, centre et réglage de la coupe « avant »
  var b = new THREE.Box3().setFromObject(maquette);
  b.getCenter(centre); rayon = b.getSize(new THREE.Vector3()).length() / 2;
  U.uBox.value.set(b.min.x, b.max.z, BANDE_AVANT, 0);
  centre.y = 0.4; cible.copy(centre);
  sun.position.set(centre.x - 14, 22, centre.z + 10); sun.target.position.copy(centre);
  var sc2 = sun.shadow.camera; sc2.left = -rayon; sc2.right = rayon; sc2.top = rayon; sc2.bottom = -rayon; sc2.far = 80; sc2.updateProjectionMatrix();
  scene.getObjectByName("ombre").position.set(centre.x, -0.32, centre.z);
  piecesCliquables(d);
  return poserModeles(d.modeles, zone);
}

/* ---------- Pièces : zones de survol, étiquettes, liste ---------- */
function surfaceDe(nom) {
  var l = (INFO.pieces || []).concat(INFO.exterieurs || []).filter(function (p) { return p[0].toLowerCase() === nom.toLowerCase(); })[0];
  return l ? l[1] : null;
}
function m2(v) { return v == null ? "" : v.toFixed(1).replace(".", ",") + " m²"; }
function slug(s) { return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-"); }
function piecesCliquables(d) {
  var lot = d.lots[LOT], arrets = {};
  (lot.route || []).forEach(function (r) { if (r.stop) arrets[r.stop] = r; });
  d.pieces3d.filter(function (p) { return p.lot === LOT && arrets[p.nom]; }).forEach(function (p) {
    var s = new THREE.Shape(p.poly.map(function (q) { return new THREE.Vector2(q[0], q[1]); }));
    var g = new THREE.ShapeGeometry(s); g.rotateX(Math.PI / 2); g.translate(0, 0.035, 0);
    var m = new THREE.MeshBasicMaterial({ color: 0xC9A96E, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 });
    var z = new THREE.Mesh(g, m); z.renderOrder = 3; z.userData.nom = p.nom; zones.add(z);
    var info = (lot.pieces || []).filter(function (q) { return q.nom === p.nom; })[0] || {};
    var a = arrets[p.nom];
    var piece = { nom: p.nom, titre: titreDe(p.nom), surface: surfaceDe(p.nom) || info.surface,
      x: info.x != null ? info.x : a.p[0], z: info.z != null ? info.z : a.p[1], vue: a.p, regard: a.regard, zone: z, slug: slug(p.nom), poly: p.poly };
    PIECES.push(piece); parNom[p.nom] = piece;
  });
  listePieces();
}
var ORDRE = ["Pièce principale", "Cuisine", "Chambre 1", "Chambre 2", "Chambre 3", "Sdb", "Terrasse 1", "Terrasse 2"];
var NOMS = { "Pièce principale": "Séjour", "Sdb": "Salle de bains" };
function titreDe(nom) { return NOMS[nom] || nom.replace(/(\d)$/, " $1").replace(/\s+/g, " "); }
function listePieces() {
  PIECES.sort(function (a, b) { return ORDRE.indexOf(a.nom) - ORDRE.indexOf(b.nom); });
  var ul = $("a-pieces"), lay = IMAGE ? $("a-toile") : $("etiquettes");
  PIECES.forEach(function (p) {
    var li = document.createElement("li"), bt = document.createElement("button");
    bt.type = "button"; bt.innerHTML = "<span>" + p.titre + "</span><span>" + m2(p.surface) + "</span>";
    bt.addEventListener("mouseenter", function () { marquer(p.nom); });
    bt.addEventListener("mouseleave", function () { marquer(null); });
    bt.addEventListener("focus", function () { marquer(p.nom); });
    bt.addEventListener("click", function () { entrer(p.nom); });
    p.bouton = bt; li.appendChild(bt); ul.appendChild(li);
    var e = document.createElement("div"); e.className = "etiq"; e.innerHTML = p.titre + "<b>" + m2(p.surface) + "</b>";
    if (IMAGE) { e.style.left = (p.cx / PLAN.l * 100) + "%"; e.style.top = (p.cy / PLAN.h * 100) + "%"; }
    lay.appendChild(e); etiquettes[p.nom] = e;
  });
}
function marquer(nom) {
  if (survol === nom) return;
  survol = nom;
  PIECES.forEach(function (p) {
    var on = p.nom === nom;
    if (IMAGE) p.forme.classList.toggle("on", on);
    else gsap.to(p.zone.material, { opacity: on ? 0.34 : 0, duration: 0.35, ease: "power2.out", overwrite: true });
    etiquettes[p.nom].classList.toggle("voir", on);
    p.bouton.classList.toggle("actif", on);
  });
  if (!IMAGE) canvas.style.cursor = nom ? "pointer" : "grab";
}

/* ---------- Axonométrie en image : pièces dessinées par-dessus (contours tirés de la maquette) ---------- */
var toile = $("a-toile"), cadrage = { k: 1, x: 0, y: 0 };
function construirePlan(pj) {
  PLAN.l = pj.largeur; PLAN.h = pj.hauteur;
  var svg = $("a-formes"); svg.setAttribute("viewBox", "0 0 " + PLAN.l + " " + PLAN.h);
  Object.keys(pj.pieces).forEach(function (nom) {
    var q = pj.pieces[nom], cx = 0, cy = 0, aire = 0, pts = q.poly;
    for (var i = 0, n = pts.length; i < n; i++) {   // centre de gravité du polygone
      var a = pts[i], b = pts[(i + 1) % n], c = a[0] * b[1] - b[0] * a[1];
      aire += c; cx += (a[0] + b[0]) * c; cy += (a[1] + b[1]) * c;
    }
    cx /= 3 * aire; cy /= 3 * aire;
    var f = document.createElementNS("http://www.w3.org/2000/svg", "polygon");
    f.setAttribute("points", pts.map(function (v) { return v.join(","); }).join(" "));
    var p = { nom: nom, titre: titreDe(nom), surface: surfaceDe(nom) || q.surface, x: q.x, z: q.z, vue: q.vue, regard: q.regard,
      slug: slug(nom), poly: pts, cx: cx, cy: cy, forme: f };
    f.addEventListener("mouseenter", function () { if (mode === "axo") marquer(nom); });
    f.addEventListener("mouseleave", function () { if (mode === "axo") marquer(null); });
    f.addEventListener("click", function () { entrer(nom); });
    svg.appendChild(f);
    PIECES.push(p); parNom[nom] = p;
  });
  // cadre utile : l'ensemble des pièces, avec une marge
  var bx = [1e9, 1e9, -1e9, -1e9];
  PIECES.forEach(function (p) { p.poly.forEach(function (v) { bx[0] = Math.min(bx[0], v[0]); bx[1] = Math.min(bx[1], v[1]); bx[2] = Math.max(bx[2], v[0]); bx[3] = Math.max(bx[3], v[1]); }); });
  PLAN.boite = bx;
  listePieces();
  cadrer();
  window.addEventListener("resize", cadrer);
}
function cadrer() {
  if (!PLAN.boite) return;
  var W = window.innerWidth, H = window.innerHeight, b = PLAN.boite;
  var gauche = W > 900 ? Math.min(340, W * 0.24) + 40 : 0, haut = W > 900 ? 40 : 150, bas = 50;
  var lw = W - gauche - 24, lh = H - haut - bas;
  var m = W > 900 ? 1.5 : 1.04, bw = (b[2] - b[0]) * m, bh = (b[3] - b[1]) * (m + 0.05);   // marge autour du logement : du recul
  var k = Math.min(lw / bw, lh / bh);
  var cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
  cadrage = { k: k, x: gauche + lw / 2 - cx * k, y: haut + lh / 2 - cy * k };
  toile.style.width = PLAN.l * k + "px"; toile.style.height = PLAN.h * k + "px";
  toile.style.left = cadrage.x + "px"; toile.style.top = cadrage.y + "px";
}
function pieceSous(e) {
  var r = canvas.getBoundingClientRect();
  pointeur.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(pointeur, camera);
  var h = raycaster.intersectObjects(zones.children, false)[0];
  return h ? h.object.userData.nom : null;
}

/* ---------- Caméra axonométrique ---------- */
function taille() {
  if (!renderer) return;
  var w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  var a = w / h, demi = rayon * (a < 1 ? 0.95 / a : 0.62);
  // sur grand écran, la fiche occupe la gauche : on décale le logement vers la droite
  var dec = w > 900 ? Math.min(340, w * 0.24) / w * 2 * demi * a * 0.5 : 0;
  camera.left = -demi * a - dec; camera.right = demi * a - dec; camera.top = demi; camera.bottom = -demi;
  camera.updateProjectionMatrix();
  panoCam.aspect = a; panoCam.updateProjectionMatrix();
}
function placerCamera() {
  var d = 60;
  camera.position.set(cible.x + Math.sin(azimut) * Math.cos(PENTE) * d, cible.y + Math.sin(PENTE) * d, cible.z + Math.cos(azimut) * Math.cos(PENTE) * d);
  camera.lookAt(cible);
}
var etiqV = new THREE.Vector3();
function placerEtiquettes() {
  var w = window.innerWidth, h = window.innerHeight;
  PIECES.forEach(function (p) {
    etiqV.set(p.x, 1.1, p.z).project(camera);
    etiquettes[p.nom].style.transform = "translate(" + ((etiqV.x + 1) / 2 * w) + "px," + ((1 - etiqV.y) / 2 * h) + "px) translate(-50%,-50%)";
  });
}

/* ---------- Vue à 360° ---------- */
var cubeRT = null, lon = 0, lat = 0, lonVise = 0, latVise = 0, fov = 72, courant = null, touche = false, drag = null;
function capturer(p) {
  cubeRT = cubeRT || new THREE.WebGLCubeRenderTarget(+(new URLSearchParams(location.search).get("cube")) || 1536, { type: THREE.HalfFloatType });
  var cc = new THREE.CubeCamera(0.05, 60, cubeRT);
  U.uActif.value = 0; plafonds.visible = true; zones.visible = false;
  lampePano.position.set(p.x, 2.25, p.z); lampePano.intensity = 2.5;
  hemi.intensity = 0.55; var soleilAvant = sun.intensity; sun.intensity = 0;
  cc.position.set(p.vue[0], 1.5, p.vue[1]);
  cc.update(renderer, scene);
  U.uActif.value = 1; plafonds.visible = false; zones.visible = true; lampePano.intensity = 0; hemi.intensity = 0.75; sun.intensity = soleilAvant;
  return cubeRT.texture;
}
function ouvrirPano(nom) {
  var p = parNom[nom]; courant = p;
  if (VUES[nom]) { ouvrirVues(p); return "vues"; }
  // ordre de préférence : panorama réaliste livré, sinon panorama 3D précalculé, sinon calcul en direct
  var vrai = PANOS[nom] || (window.exporterPano.direct ? null : { src: "pano/base/" + p.slug + ".jpg", ia: false });
  if (vrai) {
    var t = chargeur.load(vrai.src); t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace;
    panoScene.background = t;
  } else panoScene.background = capturer(p);
  $("p-genre").textContent = "A 306 · vue à 360°";
  $("p-titre").textContent = p.titre;
  $("p-surface").textContent = m2(p.surface);
  $("p-mention").textContent = vrai && vrai.ia ? "Image générée avec assistance IA · aménagement indicatif · non contractuelle" : "Vue 3D indicative · non contractuelle";
  var dx = p.regard ? p.regard[0] - p.vue[0] : 0, dz = p.regard ? p.regard[1] - p.vue[1] : 1;
  // les images équirectangulaires sont décalées d'un quart de tour par rapport au calcul en direct
  lon = lonVise = Math.atan2(dx, dz) + (vrai ? Math.PI / 2 : 0); lat = latVise = -0.05;
  return "pano";
}

/* ---------- Vues d'une pièce : photos panoramiques qu'on fait glisser à gauche et à droite ---------- */
var vueIdx = 0, vueImg = 0, travelling = null, pan = { x: 50 };
function ouvrirVues(p) {
  var liste = VUES[p.nom], pts = $("v-points");
  $("p-titre").textContent = p.titre;
  $("p-surface").textContent = m2(p.surface);
  pts.innerHTML = "";
  if (liste.length > 1) pts.appendChild(fleche("‹", "Vue précédente", -1));
  liste.forEach(function (v, i) {
    var b = document.createElement("button"); b.type = "button"; b.className = "point"; b.setAttribute("aria-label", "Vue " + (i + 1) + " sur " + liste.length);
    b.addEventListener("click", function () { montrerVue(i); });
    pts.appendChild(b);
  });
  if (liste.length > 1) pts.appendChild(fleche("›", "Vue suivante", 1));
  pts.hidden = liste.length < 2;
  liste.forEach(function (v) { var im = new Image(); im.src = v.src; });   // préchargement
  vueIdx = -1; montrerVue(0, true);
}
function fleche(txt, nom, sens) {
  var b = document.createElement("button"); b.type = "button"; b.className = "fleche"; b.textContent = txt; b.setAttribute("aria-label", nom);
  b.addEventListener("click", function () { montrerVue(vueIdx + sens); });
  return b;
}
function imageVue() { return [$("v-a"), $("v-b")][vueImg]; }
// largeur de l'image qui dépasse de l'écran (px) : sert à convertir un glissement en pourcentage
function debord() {
  var im = imageVue(), c = $("v-cadre"), W = c.clientWidth, H = c.clientHeight;
  if (!im.naturalWidth) return 0;
  return Math.max(0, H * im.naturalWidth / im.naturalHeight - W);
}
function poserPan() { imageVue().style.objectPosition = pan.x + "% 50%"; }
function balayer() {        // dérive lente gauche-droite tant qu'on ne touche à rien
  if (travelling) travelling.kill();
  if (CALME || mode !== "vues" || debord() < 40) return;
  travelling = gsap.timeline({ defaults: { ease: "sine.inOut", onUpdate: poserPan } })
    .to(pan, { x: 15, duration: 2 + 9 * Math.abs(pan.x - 15) / 70 })
    .add(gsap.to(pan, { x: 85, duration: 22, repeat: -1, yoyo: true, ease: "sine.inOut", onUpdate: poserPan }));
}
var jetonVue = 0, vuePrete = Promise.resolve();
function montrerVue(i, direct) {
  var liste = VUES[courant.nom]; i = (i + liste.length) % liste.length;
  if (i === vueIdx) return vuePrete;
  vueIdx = i;
  var v = liste[i], imgs = [$("v-a"), $("v-b")], neuve = imgs[vueImg ^ 1], vieille = imgs[vueImg];
  vueImg ^= 1;
  var jeton = ++jetonVue;
  if (travelling) travelling.kill();
  gsap.killTweensOf(neuve);
  // l'image cachée garde l'ancienne photo tant que la nouvelle n'est pas décodée : on la garde invisible jusque-là
  gsap.set(neuve, { opacity: 0, zIndex: 2 }); gsap.set(vieille, { zIndex: 1 });
  pan.x = 50; neuve.style.objectPosition = "50% 50%";
  neuve.src = v.src; neuve.alt = courant.titre + ", vue " + (i + 1);
  $("p-mention").textContent = v.ia ? "Image générée avec assistance IA · aménagement indicatif · non contractuelle" : "Vue 3D indicative · non contractuelle";
  [].forEach.call($("v-points").querySelectorAll(".point"), function (b, k) { b.classList.toggle("actif", k === i); });
  $("p-genre").textContent = liste.length > 1 ? "A 306 · vue " + (i + 1) + " sur " + liste.length : "Logement A 306";
  var pret = neuve.decode ? neuve.decode().catch(function () {}) : new Promise(function (r) { neuve.onload = neuve.onerror = r; });
  vuePrete = pret.then(function () {
    if (jeton !== jetonVue) return;
    gsap.to(neuve, { opacity: 1, duration: direct || CALME ? 0.01 : 0.9, ease: "power2.inOut", onComplete: function () { if (jeton === jetonVue) gsap.set(vieille, { opacity: 0 }); } });
    travelling = gsap.delayedCall(1.5, balayer);
  });
  return vuePrete;
}
function afficherPiece(nom) {
  var genre = ouvrirPano(nom), vues = genre === "vues";
  mode = genre;
  canvas.hidden = vues; canvas.classList.toggle("pano", !vues);
  $("v-cadre").hidden = !vues;
  $("p-aide").textContent = vues ? "Faites glisser pour regarder à gauche et à droite" : "Faites glisser pour regarder autour de vous";
  $("p-aide").style.opacity = $("p-aide").textContent ? 1 : 0;
}
function regarder() {
  lon += (lonVise - lon) * 0.12; lat += (latVise - lat) * 0.12;
  panoCam.position.set(0, 0, 0);
  panoCam.lookAt(Math.cos(lat) * Math.sin(lon), Math.sin(lat), Math.cos(lat) * Math.cos(lon));
  if (panoCam.fov !== fov) { panoCam.fov += (fov - panoCam.fov) * 0.15; panoCam.updateProjectionMatrix(); }
}

/* ---------- Boucle ---------- */
var horloge = new THREE.Clock();
function boucle() {
  var dt = Math.min(horloge.getDelta(), 0.05);
  if (mode === "pano") {
    if (!touche && !CALME) lonVise -= dt * 0.035;
    regarder();
    renderer.render(panoScene, panoCam);
    return;
  }
  if (mode === "attente" || IMAGE) return;
  azimut += (azimutVise - azimut) * 0.08;
  placerCamera();
  renderer.render(scene, camera);
  placerEtiquettes();
}

/* ---------- Écrans et transitions ---------- */
var ecrans = { facade: $("facade"), axo: $("axo"), pano: $("pano") };
var fondu = $("fondu");
function voile(on, duree) { return gsap.to(fondu, { opacity: on ? 1 : 0, duration: CALME ? 0.01 : duree, ease: "power2.inOut" }); }

function versAxo() {
  ecrans.axo.hidden = false; canvas.hidden = IMAGE; canvas.classList.remove("pano"); init3D();
  var t = gsap.timeline();
  if (!CALME) t.to(".facade__cadre", { scale: 1.45, duration: 1.0, ease: "power2.in" }, 0);
  t.add(voile(true, 0.6), CALME ? 0 : 0.45);
  t.add(function () {
    ecrans.facade.hidden = true;
    pret.then(function () {
      $("a-attente").hidden = true; mode = "axo";
      if (IMAGE) {
        gsap.fromTo(toile, { scale: CALME ? 1 : 0.86, opacity: CALME ? 1 : 0.4, transformOrigin: "50% 50%" }, { scale: 1, opacity: 1, duration: CALME ? 0.01 : 1.6, ease: "power3.out" });
        voile(false, 0.9);
        $("a-pieces").querySelector("button") && $("a-pieces").querySelector("button").focus({ preventScroll: true });
        return;
      }
      cible.copy(centre); camera.zoom = CALME ? 1 : 0.55; camera.updateProjectionMatrix(); azimut = azimutVise + (CALME ? 0 : 0.9);
      gsap.to(camera, { zoom: 1, duration: CALME ? 0.01 : 1.8, ease: "power3.out", onUpdate: function () { camera.updateProjectionMatrix(); } });
      voile(false, 0.9);
      $("a-pieces").querySelector("button") && $("a-pieces").querySelector("button").focus({ preventScroll: true });
    }).catch(function (e) { $("a-attente").textContent = "Le logement n’a pas pu se charger. Rechargez la page."; voile(false, 0.4); console.error(e); });
  });
}
function versFacade() {
  var t = gsap.timeline();
  t.add(voile(true, 0.5));
  t.add(function () {
    mode = "attente"; ecrans.axo.hidden = true; canvas.hidden = true; ecrans.facade.hidden = false;
    gsap.set(".facade__cadre", { scale: 1 });
    voile(false, 0.7); $("f-cible").focus({ preventScroll: true });
  });
}
function entrer(nom) {
  if (mode !== "axo") return;
  var p = parNom[nom]; if (!p) return;
  mode = "vol"; marquer(nom);
  var t = gsap.timeline();
  if (IMAGE) {
    etiquettes[nom].classList.remove("voir");
    var sx = cadrage.x + p.cx * cadrage.k, sy = cadrage.y + p.cy * cadrage.k;
    t.to(toile, { transformOrigin: (p.cx * cadrage.k) + "px " + (p.cy * cadrage.k) + "px", x: window.innerWidth / 2 - sx, y: window.innerHeight / 2 - sy,
      scale: 3.1, duration: CALME ? 0.01 : 1.3, ease: "power3.inOut" }, 0);
  } else
  t.to(cible, { x: p.x, y: 0.6, z: p.z, duration: CALME ? 0.01 : 1.15, ease: "power3.inOut" }, 0);
  if (!IMAGE) t.to(camera, { zoom: 3.1, duration: CALME ? 0.01 : 1.25, ease: "power3.inOut", onUpdate: function () { camera.updateProjectionMatrix(); renderer.render(scene, camera); placerEtiquettes(); } }, 0);
  t.add(voile(true, 0.35), CALME ? 0 : 0.95);
  t.add(function () {
    fov = 72; panoCam.fov = CALME ? 72 : 100; panoCam.updateProjectionMatrix();
    marquer(null); touche = false; afficherPiece(nom);
    ecrans.axo.hidden = true; ecrans.pano.hidden = false; canvas.style.cursor = "grab";
    (mode === "vues" ? vuePrete : Promise.resolve()).then(function () { voile(false, 0.7); });
    $("p-retour").focus({ preventScroll: true });
  });
}
function sortirPano() {
  var t = gsap.timeline();
  t.add(voile(true, 0.4));
  t.add(function () {
    ecrans.pano.hidden = true; ecrans.axo.hidden = false; canvas.classList.remove("pano"); canvas.hidden = IMAGE; mode = "axo";
    if (travelling) travelling.kill();
    jetonVue++; gsap.set([$("v-a"), $("v-b")], { opacity: 0 });
    voile(false, 0.6);
    if (IMAGE) {
      canvas.hidden = true;
      gsap.to(toile, { x: 0, y: 0, scale: 1, duration: CALME ? 0.01 : 1.2, ease: "power3.inOut" });
      if (courant && courant.bouton) courant.bouton.focus({ preventScroll: true });
      return;
    }
    gsap.to(cible, { x: centre.x, y: centre.y, z: centre.z, duration: CALME ? 0.01 : 1.1, ease: "power3.inOut" });
    gsap.to(camera, { zoom: 1, duration: CALME ? 0.01 : 1.2, ease: "power3.inOut", onUpdate: function () { camera.updateProjectionMatrix(); } });
    if (courant && courant.bouton) courant.bouton.focus({ preventScroll: true });
  });
}
function voisin(sens) {
  var i = PIECES.indexOf(courant), p = PIECES[(i + sens + PIECES.length) % PIECES.length];
  var t = gsap.timeline();
  t.add(voile(true, 0.3));
  t.add(function () {
    afficherPiece(p.nom); panoCam.fov = CALME ? 72 : 86;
    // on ne lève le voile qu'une fois la photo de la nouvelle pièce prête (sinon l'ancienne apparaît un instant)
    (mode === "vues" ? vuePrete : Promise.resolve()).then(function () { voile(false, 0.5); });
  });
}

/* ---------- Façade ---------- */
function placerCible() {
  var cadre = document.querySelector(".facade__cadre"), W = cadre.clientWidth, H = cadre.clientHeight;
  var s = Math.max(W / 3000, H / 2000), ox = (W - 3000 * s) / 2, oy = (H - 2000 * s) / 2;
  var x = ox + 1640 * s, y = oy + 760 * s, b = $("f-cible");
  var bw = b.offsetWidth || 260;
  x = Math.max(12, Math.min(W - bw - 12, x)); y = Math.max(140, Math.min(H - 120, y));
  b.style.transform = "translate(" + x + "px," + (y - 9) + "px)";
}
// erreur de la maquette Blender : un tableau suspendu au milieu du séjour, sans mur derrière (x ≈ 21,4 ; z ≈ 13,8)
function masquerErreurs() {
  var bb = new THREE.Box3(), c = new THREE.Vector3(), t = new THREE.Vector3();
  maquette.traverse(function (o) {
    if (!o.isMesh) return; bb.setFromObject(o); bb.getCenter(c); bb.getSize(t);
    if (c.x > 21.25 && c.x < 21.5 && c.z > 13.3 && c.z < 14.4 && c.y > 1.2 && c.y < 2 && t.x < 0.1) o.visible = false;
  });
}
function init3D() {
  if (pret) return pret;
  init();
  if (IMAGE) {
    pret = fetch("axo/pieces.json").then(function (r) { if (!r.ok) throw new Error("pièces"); return r.json(); }).then(construirePlan)
      .then(function () { var im = toile.querySelector("img"); return im.complete ? null : new Promise(function (ok) { im.onload = im.onerror = ok; }); });
    return pret;
  }
  pret = charger().then(function () { masquerErreurs(); taille(); placerCamera(); renderer.render(scene, camera); });
  return pret;
}

/* ---------- Événements ---------- */
function brancher() {
  if (!IMAGE) {
    document.querySelector(".axo__plan").hidden = true;
    $("a-mention").textContent = "Maquette 3D d’après les plans de vente Mendes Promotion du 24/11/2025 · aménagement indicatif · non contractuelle";
  }
  var cb = $("f-cible");
  document.querySelector(".facade__zoom").appendChild(cb);
  if (INFO.hab) { $("f-surf").textContent = Math.round(INFO.hab) + " m²"; $("a-hab").textContent = m2(INFO.hab).replace(",0 ", " "); }
  if (INFO.ext) { $("f-ext").textContent = "+ " + Math.round(INFO.ext) + " m² de terrasses"; $("a-ext").textContent = m2(INFO.ext); }
  placerCible(); window.addEventListener("resize", placerCible);
  ["mouseenter", "focus"].forEach(function (k) { cb.addEventListener(k, function () { ecrans.facade.classList.add("survol"); }); });
  ["mouseleave", "blur"].forEach(function (k) { cb.addEventListener(k, function () { ecrans.facade.classList.remove("survol"); }); });
  var bande = $("f-bande"); bande.style.pointerEvents = "auto"; bande.style.cursor = "pointer";
  bande.addEventListener("mouseenter", function () { ecrans.facade.classList.add("survol"); });
  bande.addEventListener("mouseleave", function () { ecrans.facade.classList.remove("survol"); });
  bande.addEventListener("click", versAxo);
  cb.addEventListener("click", versAxo);
  $("a-retour").addEventListener("click", versFacade);
  $("p-retour").addEventListener("click", sortirPano);
  $("p-prec").addEventListener("click", function () { voisin(-1); });
  $("p-suiv").addEventListener("click", function () { voisin(1); });

  var bas = null;
  canvas.addEventListener("pointerdown", function (e) {
    bas = { x: e.clientX, y: e.clientY, az: azimutVise, lon: lonVise, lat: latVise };
    canvas.setPointerCapture(e.pointerId);
    if (mode === "pano") { touche = true; $("p-aide").style.opacity = 0; canvas.style.cursor = "grabbing"; }
  });
  canvas.addEventListener("pointermove", function (e) {
    if (bas) {
      var dx = e.clientX - bas.x, dy = e.clientY - bas.y;
      if (mode === "axo") azimutVise = Math.max(AZIMUT - 0.45, Math.min(AZIMUT + 0.45, bas.az - dx * 0.004));
      if (mode === "pano") { var k = panoCam.fov / 72 * 0.0042; lonVise = bas.lon + dx * k; latVise = Math.max(-1.2, Math.min(1.2, bas.lat + dy * k)); }
      return;
    }
    if (mode === "axo") marquer(pieceSous(e));
  });
  canvas.addEventListener("pointerup", function (e) {
    var b = bas; bas = null; if (mode === "pano") canvas.style.cursor = "grab";
    if (!b || Math.hypot(e.clientX - b.x, e.clientY - b.y) > 6) return;
    if (mode === "axo") { var n = pieceSous(e); if (n) entrer(n); }
  });
  canvas.addEventListener("pointerleave", function () { if (mode === "axo") marquer(null); });
  canvas.addEventListener("wheel", function (e) {
    if (mode !== "pano") return;
    e.preventDefault(); fov = Math.max(40, Math.min(95, fov + e.deltaY * 0.04));
  }, { passive: false });
  window.addEventListener("keydown", function (e) {
    if (mode === "pano") {
      if (e.key === "Escape") sortirPano();
      if (e.key === "ArrowLeft") lonVise += 0.35;
      if (e.key === "ArrowRight") lonVise -= 0.35;
      if (e.key === "PageDown") voisin(1);
      if (e.key === "PageUp") voisin(-1);
    } else if (mode === "vues") {
      if (e.key === "Escape") sortirPano();
      if (e.key === "ArrowLeft") montrerVue(vueIdx - 1);
      if (e.key === "ArrowRight") montrerVue(vueIdx + 1);
      if (e.key === "PageDown") voisin(1);
      if (e.key === "PageUp") voisin(-1);
    } else if (mode === "axo" && e.key === "Escape") versFacade();
  });
  var vb = null, cadre = $("v-cadre");
  cadre.addEventListener("pointerdown", function (e) { vb = { x: e.clientX, p: pan.x }; if (travelling) travelling.kill(); try { cadre.setPointerCapture(e.pointerId); } catch (_) {} });
  cadre.addEventListener("pointermove", function (e) {
    if (!vb) return; var d = debord(); if (!d) return;
    pan.x = Math.max(0, Math.min(100, vb.p - (e.clientX - vb.x) / d * 100)); poserPan();
  });
  var lacher = function () { if (!vb) return; vb = null; if (travelling) travelling.kill(); travelling = gsap.delayedCall(6, balayer); };
  cadre.addEventListener("pointerup", lacher); cadre.addEventListener("pointercancel", lacher);
  window.addEventListener("resize", function () { if (mode === "vues") poserPan(); });
  // la maquette se charge pendant qu'on regarde la façade
  var go = function () { init3D(); };
  if ("requestIdleCallback" in window) requestIdleCallback(go, { timeout: 2500 }); else setTimeout(go, 1200);
}
brancher();
// arrivée depuis la visite 3D de la version 1 : on ouvre directement le plan, et le retour ramène à la visite
if (new URLSearchParams(location.search).get("depuis") === "visite") {
  var retour = $("a-retour");
  retour.textContent = "← Visite 3D";
  retour.replaceWith(retour = retour.cloneNode(true));
  retour.addEventListener("click", function () { if (document.referrer.indexOf(location.origin) === 0) history.back(); else location.href = "../"; });
  ecrans.facade.hidden = true;
  versAxo();
}

/* ---------- Export des panoramas de base (géométrie exacte) pour l'habillage réaliste ---------- */
// Dans la console : await window.exporterPano("Chambre 1")  →  image JPEG 2:1 (équirectangulaire)
window.exporterPano = function (nom, largeur) {
  if (IMAGE) return Promise.reject(new Error("ouvrir la page avec ?3d pour exporter"));
  return init3D().then(function () {
    window.exporterPano.direct = true;
    var p = parNom[nom]; if (!p) throw new Error("pièce inconnue : " + nom);
    var w = largeur || 4096, h = w / 2, tex = capturer(p);
    var rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.UnsignedByteType });
    var mat = new THREE.ShaderMaterial({
      uniforms: { cube: { value: tex }, expo: { value: renderer.toneMappingExposure } },
      vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
      fragmentShader: [
        "uniform samplerCube cube; uniform float expo; varying vec2 vUv;",
        "vec3 aces(vec3 c){ c *= expo / 0.6; c = (c*(2.51*c+0.03))/(c*(2.43*c+0.59)+0.14); return clamp(c,0.0,1.0); }",
        "vec3 srgb(vec3 c){ return mix(c*12.92, 1.055*pow(c, vec3(1.0/2.4))-0.055, step(0.0031308, c)); }",
        "void main(){ float lo = (vUv.x - 0.5) * 6.2831853, la = (vUv.y - 0.5) * 3.1415927;",
        "  vec3 d = vec3(cos(la)*sin(lo), sin(la), cos(la)*cos(lo)); d.x = -d.x;",
        "  gl_FragColor = vec4(srgb(aces(textureCube(cube, d).rgb)), 1.0); }"].join("\n"),
      depthTest: false, depthWrite: false
    });
    var q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat), sc = new THREE.Scene(), cam = new THREE.Camera();
    sc.add(q);
    var tm = renderer.toneMapping; renderer.toneMapping = THREE.NoToneMapping;
    renderer.setRenderTarget(rt); renderer.render(sc, cam); renderer.setRenderTarget(null);
    renderer.toneMapping = tm;
    var px = new Uint8Array(w * h * 4); renderer.readRenderTargetPixels(rt, 0, 0, w, h, px);
    var c = document.createElement("canvas"); c.width = w; c.height = h;
    var ctx = c.getContext("2d"), im = ctx.createImageData(w, h);
    for (var y = 0; y < h; y++) im.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
    ctx.putImageData(im, 0, 0);
    rt.dispose();
    return c.toDataURL("image/jpeg", 0.9);
  });
};

/* ---------- Export de l'axonométrie (image de base pour l'habillage réaliste) et du contour des pièces ---------- */
// await window.exporterAxo(2560, 1440) → { image: JPEG, pieces: { nom: [[x, y], ...] en pixels de l'image } }
window.exporterAxo = function (w, h) {
  if (IMAGE) return Promise.reject(new Error("ouvrir la page avec ?3d pour exporter"));
  return init3D().then(function () {
    var vieux = [renderer.getPixelRatio(), window.innerWidth, window.innerHeight];
    renderer.setPixelRatio(1); renderer.setSize(w, h, false);
    var a = w / h, demi = rayon * 0.62;
    camera.left = -demi * a; camera.right = demi * a; camera.top = demi; camera.bottom = -demi; camera.zoom = 1; camera.updateProjectionMatrix();
    azimut = azimutVise = AZIMUT; cible.copy(centre); placerCamera();
    zones.visible = false;
    renderer.setClearColor(0xEFEAE2, 1); renderer.render(scene, camera);
    var image = canvas.toDataURL("image/jpeg", 0.92);
    renderer.setClearColor(0x000000, 0); zones.visible = true;
    var pieces = {}, v = new THREE.Vector3();
    zones.children.forEach(function (z) {
      var pos = z.geometry.attributes.position, pts = [];
      var src = null;
      PIECES.forEach(function (p) { if (p.zone === z) src = p; });
      // contour : on reprojette le polygone de la pièce (au niveau du sol)
      var poly = src && src.poly ? src.poly : null;
      (poly || []).forEach(function (q) { v.set(q[0], 0.03, q[1]).project(camera); pts.push([Math.round((v.x + 1) / 2 * w), Math.round((1 - v.y) / 2 * h)]); });
      pieces[z.userData.nom] = pts;
    });
    renderer.setPixelRatio(vieux[0]); taille();
    return { image: image, pieces: pieces, camera: { azimut: AZIMUT, pente: PENTE, demi: demi, centre: [centre.x, centre.y, centre.z] } };
  });
};

/* ---------- Export d'une vue fixe en perspective (base des photos réalistes) ---------- */
// ?3d puis : await window.exporterVue([x, z], [x, z], 46, 2560, 1440) → JPEG ; appareil à 1,45 m, visée horizontale (verticales droites)
window.exporterVue = function (de, vers, fovV, w, h) {
  if (IMAGE) return Promise.reject(new Error("ouvrir la page avec ?3d pour exporter"));
  return init3D().then(function () {
    var cam = new THREE.PerspectiveCamera(fovV || 46, w / h, 0.05, 80);
    cam.position.set(de[0], 1.45, de[1]); cam.lookAt(vers[0], 1.45, vers[1]);
    var vieux = renderer.getPixelRatio();
    renderer.setPixelRatio(1); renderer.setSize(w, h, false);
    U.uActif.value = 0; plafonds.visible = true; zones.visible = false;
    var milieu = [(de[0] + vers[0]) / 2, (de[1] + vers[1]) / 2];
    lampePano.position.set(milieu[0], 2.25, milieu[1]); lampePano.intensity = 2.5;
    hemi.intensity = 0.55; var soleil = sun.intensity; sun.intensity = 0;
    renderer.setClearColor(0xffffff, 1); renderer.render(scene, cam);
    var image = canvas.toDataURL("image/jpeg", 0.92);
    renderer.setClearColor(0x000000, 0);
    U.uActif.value = 1; plafonds.visible = false; zones.visible = true; lampePano.intensity = 0; hemi.intensity = 0.75; sun.intensity = soleil;
    renderer.setPixelRatio(vieux); taille();
    return image;
  });
};
// outil de mise au point : objets d'une zone (x, z) entre deux hauteurs
window.__liste = function (x0, x1, z0, z1, y0, y1) {
  var out = [], bb = new THREE.Box3(), c = new THREE.Vector3(), s = new THREE.Vector3();
  maquette.traverse(function (o) {
    if (!o.isMesh) return; bb.setFromObject(o); bb.getCenter(c); bb.getSize(s);
    if (c.x > x0 && c.x < x1 && c.z > z0 && c.z < z1 && c.y > y0 && c.y < y1) out.push([o.name, o.parent && o.parent.name, o.userData && o.userData.type, c.toArray().map(function (v) { return +v.toFixed(2); }), s.toArray().map(function (v) { return +v.toFixed(2); })]);
  });
  return out;
};

/* ---------- Export d'une vue panoramique cylindrique (base des photos larges, à faire glisser) ---------- */
// ?3d puis : await window.exporterCyl([x, z], [x, z], 140, 3360, 1440) → JPEG ; appareil à 1,45 m, verticales droites
window.exporterCyl = function (de, vers, champH, w, h) {
  if (IMAGE) return Promise.reject(new Error("ouvrir la page avec ?3d pour exporter"));
  return init3D().then(function () {
    var rt = new THREE.WebGLCubeRenderTarget(2048, { type: THREE.HalfFloatType });
    var cc = new THREE.CubeCamera(0.05, 80, rt);
    U.uActif.value = 0; plafonds.visible = true; zones.visible = false;
    var milieu = [(de[0] + vers[0]) / 2, (de[1] + vers[1]) / 2];
    lampePano.position.set(milieu[0], 2.25, milieu[1]); lampePano.intensity = 2.5;
    hemi.intensity = 0.55; var soleil = sun.intensity; sun.intensity = 0;
    cc.position.set(de[0], 1.45, de[1]); cc.update(renderer, scene);
    U.uActif.value = 1; plafonds.visible = false; zones.visible = true; lampePano.intensity = 0; hemi.intensity = 0.75; sun.intensity = soleil;
    var o = window.exporterCyl.o || { fx: -1, dc: 0 };
    var cap = Math.atan2(vers[0] - de[0], vers[1] - de[1]) * o.fx + o.dc, theta = (champH || 140) * Math.PI / 180;
    var demiV = (h / w) * theta / 2;          // projection cylindrique : même échelle en largeur et en hauteur au centre
    var cible2 = new THREE.WebGLRenderTarget(w, h, { type: THREE.UnsignedByteType });
    var mat = new THREE.ShaderMaterial({
      uniforms: { cube: { value: rt.texture }, expo: { value: renderer.toneMappingExposure }, cap: { value: cap }, theta: { value: theta }, demiV: { value: demiV } },
      vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
      fragmentShader: [
        "uniform samplerCube cube; uniform float expo, cap, theta, demiV; varying vec2 vUv;",
        "vec3 aces(vec3 c){ c *= expo / 0.6; c = (c*(2.51*c+0.03))/(c*(2.43*c+0.59)+0.14); return clamp(c,0.0,1.0); }",
        "vec3 srgb(vec3 c){ return mix(c*12.92, 1.055*pow(c, vec3(1.0/2.4))-0.055, step(0.0031308, c)); }",
        "void main(){ float lo = cap + (vUv.x - 0.5) * theta; float y = (vUv.y - 0.5) * 2.0 * demiV;",
        "  vec3 d = normalize(vec3(sin(lo), y, cos(lo))); d.x = d.x * fx;",
        "  gl_FragColor = vec4(srgb(aces(textureCube(cube, d).rgb)), 1.0); }"].join("\n").replace("uniform float expo,", "uniform float fx, expo,"),
      depthTest: false, depthWrite: false
    });
    mat.uniforms.fx = { value: o.fx };
    var q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat), sc = new THREE.Scene(), cam = new THREE.Camera(); sc.add(q);
    var tm = renderer.toneMapping; renderer.toneMapping = THREE.NoToneMapping;
    renderer.setRenderTarget(cible2); renderer.render(sc, cam); renderer.setRenderTarget(null); renderer.toneMapping = tm;
    var px = new Uint8Array(w * h * 4); renderer.readRenderTargetPixels(cible2, 0, 0, w, h, px);
    var c = document.createElement("canvas"); c.width = w; c.height = h;
    var ctx = c.getContext("2d"), im = ctx.createImageData(w, h);
    for (var yy = 0; yy < h; yy++) im.data.set(px.subarray((h - 1 - yy) * w * 4, (h - yy) * w * 4), yy * w * 4);
    ctx.putImageData(im, 0, 0); cible2.dispose(); rt.dispose();
    return c.toDataURL("image/jpeg", 0.92);
  });
};
