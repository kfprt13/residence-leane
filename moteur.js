/* Résidence Léane : étage en 3D, construit à partir des plans de vente (donnees/etageN.json).
   Repère du plan : mètres, x vers la droite, z vers le bas (boulevard du Midi côté z croissant).
   Trois temps : arrivée depuis la façade (vol de caméra), vue d'ensemble que l'on fait tourner,
   visite d'un logement à hauteur d'yeux le long d'un parcours calculé dans l'espace libre du plan. */
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import * as TX from "./matieres.js";
import { soleil, leverCoucher, heureTexte, dateTexte } from "./soleil.js";
import * as MOB from "./mobilier3d.js";
import * as QR from "./quartier3d.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
function lecteur() { return new GLTFLoader(); }
// si la maquette détaillée ne se charge pas, on le dit (au lieu de montrer l'ancienne 3D sans prévenir)
function signalerSecours(e) {
  var el = document.getElementById("v-attente"); if (!el) return;
  el.hidden = false; el.textContent = "Maquette détaillée indisponible (" + (e && e.message ? e.message : "erreur") + ") : version simplifiée affichée";
  setTimeout(function () { el.hidden = true; }, 9000);
}
// maquettes Blender : GLB compressé en gzip (champ « glbgz », en base64), décompressé par le navigateur lui-même
function glbDe(doc) {
  if (!doc || !doc.glbgz) return Promise.resolve(versGlb(doc));
  var bin = atob(doc.glbgz), u = new Uint8Array(bin.length);
  for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
}
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

var H = 2.5, EYE = 1.55, COUPE = 2.2;
var $ = function (id) { return document.getElementById(id); };
var gsap = window.gsap;
var NOMS = ["Rez-de-chaussée", "1er étage", "2e étage", "3e étage", "4e étage", "5e étage"];
var LOTS = {};
(window.LOTS || []).forEach(function (l) { LOTS[l.id] = l; });

var lumieres = [], composer = null, immobile = 0, derPos = new THREE.Vector3(1e9, 0, 0), derQuat = new THREE.Quaternion();
var renderer, scene, camera, controls, sun, hemi, lampe, sky, raycaster = new THREE.Raycaster(), pointer = new THREE.Vector2();
var cutPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), COUPE);
var mats = {}, pret = false, cache = {}, etage = null, mode = "ferme", survol = null, choisi = null;
var visite = null, horloge = new THREE.Clock(), vol = null;
var vue = $("three"), canvas = $("canvas3d"), tagsEl = $("tags");

/* ---------- Confort : animations réduites, attente, erreur, focus clavier ---------- */
var CALME = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
var ouvreur = null;
function attente(oui) { var el = $("v-attente"); if (el) el.hidden = !oui; }
// pendant que la vue 3D est ouverte, la page derrière n'est plus atteignable au clavier
function fond(inerte) { [].forEach.call(document.querySelectorAll(".bandeau-demo, .entete, main, .pied"), function (el) { el.inert = inerte; }); }
function focusVue() {
  if (vue.hidden) return;
  var a = document.activeElement;
  if (a && vue.contains(a) && a.offsetParent !== null) return;
  var b = $("v-retour").offsetParent !== null ? $("v-retour") : $("v-quitter");
  if (b) b.focus();
}
function retourFacade() { if (quartier && quartier.groupe.visible) quitterQuartier(); fermerVue(); }
// un fichier n'a pas pu être chargé : on le dit, et on laisse revenir à la façade
function echec(retour) {
  attente(false);
  if (vol) { vol.kill(); vol = null; }
  gsap.set(vue, { autoAlpha: 1 }); gsap.set(".vue3d__ui", { autoAlpha: 1, y: 0 }); gsap.set(canvas, { opacity: 1 });
  mode = retour || "axo";
  if (controls) controls.enabled = true;
  $("v-panneau").innerHTML = '<p class="etiquette">Maquette 3D</p><h3>Chargement impossible</h3>' +
    '<p class="p-note">La maquette n’a pas pu se charger. Vérifiez la connexion, puis réessayez.</p>' +
    '<button type="button" class="bouton" id="p-facade">Revenir à la façade</button>';
  $("p-facade").addEventListener("click", retourFacade);
  $("p-facade").focus();
}

function m2(v) { return v.toFixed(2).replace(".", ",") + " m²"; }
function fermer(p) { var a = p.slice(); var f = a[0], l = a[a.length - 1]; if (a.length > 3 && f[0] === l[0] && f[1] === l[1]) a.pop(); return a; }
function forme(poly, trous) {
  var s = new THREE.Shape(fermer(poly).map(function (p) { return new THREE.Vector2(p[0], p[1]); }));
  (trous || []).forEach(function (h) { s.holes.push(new THREE.Path(fermer(h).map(function (p) { return new THREE.Vector2(p[0], p[1]); }))); });
  return s;
}
// Volume vertical posé sur le plan : le contour (x, z) est extrudé de y0 à y1
function extr(poly, trous, y0, y1) {
  var g = new THREE.ExtrudeGeometry(forme(poly, trous), { depth: y1 - y0, bevelEnabled: false, curveSegments: 1 });
  g.rotateX(Math.PI / 2);
  g.translate(0, y1, 0);
  return g;
}
function boite(b, y0, y1, marge) {
  marge = marge || 0;
  var g = new THREE.BoxGeometry(b[2] - b[0] + marge, y1 - y0, b[3] - b[1] + marge);
  g.translate((b[0] + b[2]) / 2, (y0 + y1) / 2, (b[1] + b[3]) / 2);
  return g;
}
function mat(opts, sansCoupe) {
  var m = new THREE.MeshStandardMaterial(opts);
  if (!sansCoupe) m.clippingPlanes = [cutPlane];
  return m;
}
function poche(m) {   // faces révélées par la coupe : teinte sombre, comme un plan d'architecte
  m.side = THREE.DoubleSide; m.shadowSide = THREE.FrontSide;
  m.onBeforeCompile = function (sh) {
    sh.fragmentShader = sh.fragmentShader.replace("#include <dithering_fragment>",
      "#include <dithering_fragment>\n  if (!gl_FrontFacing) gl_FragColor = vec4(0.10, 0.10, 0.11, 1.0);");
  };
  return m;
}

function init() {
  if (pret) return;
  pret = true;
  var tel = window.innerWidth < 700;
  renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, tel ? 1.25 : 1.75));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.localClippingEnabled = true;

  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(35, 1, 0.05, 500);
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(renderer), 0.04).texture;
  hemi = new THREE.HemisphereLight(0xfff4e6, 0x8a8f9c, 0.6);
  scene.add(hemi);
  sun = new THREE.DirectionalLight(0xffe7c8, 2.3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(tel ? 1024 : 2048, tel ? 1024 : 2048);
  var sc = sun.shadow.camera; sc.left = -26; sc.right = 26; sc.top = 26; sc.bottom = -26; sc.far = 160;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03; sun.shadow.radius = 4;
  scene.add(sun); scene.add(sun.target);

  lampe = new THREE.PointLight(0xfff0dc, 0, 11, 1.6);
  scene.add(lampe);
  for (var li = 0; li < 6; li++) { var pl = new THREE.PointLight(0xffd3a0, 0, 6.5, 1.8); scene.add(pl); lumieres.push(pl); }
  sky = new THREE.Mesh(new THREE.SphereGeometry(140, 48, 24), new THREE.MeshBasicMaterial({ map: TX.ciel("jour"), side: THREE.BackSide, toneMapped: false }));
  sky.position.y = -10; sky.visible = false;
  scene.add(sky);
  var sol = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.ShadowMaterial({ opacity: 0.25 }));
  sol.rotation.x = -Math.PI / 2; sol.position.y = -0.27; sol.receiveShadow = true;
  scene.add(sol);

  var pq = TX.parquet();
  pq.map.repeat.set(1 / pq.size, 1 / pq.size); pq.bump.repeat.set(1 / pq.size, 1 / pq.size);
  mats.parquet = { map: pq.map, bumpMap: pq.bump, bumpScale: 1.1, roughness: 0.55, envMapIntensity: 0.6 };
  mats.mur = poche(mat({ color: 0xF2EEE7, roughness: 0.93, bumpMap: TX.enduit(), bumpScale: 0.6 }));
  mats.arete = new THREE.LineBasicMaterial({ color: 0xB8AD9C, transparent: true, opacity: 0.55, clippingPlanes: [cutPlane] });
  mats.plinthe = mat({ color: 0xD9D1C3, roughness: 0.7 });
  mats.dalle = mat({ color: 0xCFC9BD, roughness: 0.95 });
  // circulations communes : grand carrelage gris clair, bien distinct du parquet des logements
  var cc = TX.carrelage(0xC4C1BA); cc.map.repeat.set(1 / 1.2, 1 / 1.2);
  mats.commun = mat({ map: cc.map, roughness: 0.6, envMapIntensity: 0.5 });
  // balcons, loggias, terrasses : dalles sur plots, posées au-dessus du parquet du lot
  var ct = TX.carrelage(0xA9A398); ct.map.repeat.set(1 / 0.6, 1 / 0.6);
  mats.terrasse = mat({ map: ct.map, roughness: 0.85 });
  mats.verre = mat({ color: 0xA8C4DE, roughness: 0.04, metalness: 0.1, transparent: true, opacity: 0.22, depthWrite: false, envMapIntensity: 1.6 });
  mats.cadre = mat({ color: 0x2E3138, roughness: 0.45, metalness: 0.5 });
  mats.porte = mat({ color: 0xFAF8F4, roughness: 0.6 });
  mats.lit = mat({ color: 0x7D6A55, roughness: 0.8 });
  mats.matelas = mat({ color: 0xE4D6BC, roughness: 1 });
  mats.sanitaire = mat({ color: 0xFBFBF9, roughness: 0.25 });
  mats.cuisine = mat({ color: 0x3A3D42, roughness: 0.5 });
  mats.plan = mat({ color: 0xD8CFC0, roughness: 0.35 });
  mats.meuble = mat({ color: 0x8F6E4A, roughness: 0.65 });
  mats.tissu = mat({ color: 0x70808A, roughness: 0.95 });
  mats.coussin = mat({ color: 0x8795A0, roughness: 1 });
  mats.oreiller = mat({ color: 0xFAF7F1, roughness: 1 });
  mats.plaid = mat({ color: 0xC9A96E, roughness: 1 });
  mats.tapis = mat({ color: 0xD9CDB8, roughness: 1 });
  mats.plafond = new THREE.MeshStandardMaterial({ color: 0xF7F5F1, roughness: 1, side: THREE.DoubleSide });
  mats.garde = mat({ color: 0x2E3138, roughness: 0.5, metalness: 0.6 });

  controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true; controls.dampingFactor = 0.08;
  controls.minPolarAngle = 0.15; controls.maxPolarAngle = 1.32;
  controls.minDistance = 9; controls.maxDistance = 110;
  controls.enablePan = false; controls.enableZoom = false;
  controls.enabled = false;

  canvas.addEventListener("pointermove", auSurvol);
  canvas.addEventListener("pointerleave", function () { marquer(null); });
  canvas.addEventListener("pointerdown", function (e) { canvas._bas = [e.clientX, e.clientY]; });
  canvas.addEventListener("click", function (e) {
    var b = canvas._bas || [e.clientX, e.clientY];
    if (Math.hypot(e.clientX - b[0], e.clientY - b[1]) > 6) return;
    if (mode === "quartier") { var nv = nivSous(e); if (nv !== null) allerEtage(nv); return; }
    if (mode !== "axo") return;
    var id = lotSous(e);
    if (id) choisir(id);
  });
  canvas.addEventListener("wheel", function (e) {
    var dy = e.deltaY * (e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? window.innerHeight : 1);
    if (mode === "visite") { e.preventDefault(); return; }                 // visite : on avance avec « Pièce suivante »
    if (mode === "axo") { e.preventDefault(); tourner(Math.max(-240, Math.min(240, dy)) * 0.0045); }
    // quartier : la molette zoome (OrbitControls)
  }, { passive: false });
  // en visite : faire glisser pour regarder autour de soi
  var regardBas = null;
  canvas.addEventListener("pointerdown", function (e) { if (mode === "visite" && false) { regardBas = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); } });
  canvas.addEventListener("pointermove", function (e) {
    if (mode !== "visite" || !regardBas || !visite) return;
    visite.lacet -= (e.clientX - regardBas[0]) * 0.0042;          // glisser vers la droite = regarder à droite
    visite.tangage = Math.max(-0.6, Math.min(0.5, visite.tangage - (e.clientY - regardBas[1]) * 0.0032));
    visite.libre = 2.5; regardBas = [e.clientX, e.clientY];
  });
  ["pointerup", "pointercancel"].forEach(function (k) { canvas.addEventListener(k, function () { regardBas = null; }); });
  var ty = null;
  canvas.addEventListener("touchstart", function (e) { ty = e.touches[0].clientY; }, { passive: true });
  var tx = null;
  canvas.addEventListener("touchstart", function (e) { tx = e.touches[0].clientX; }, { passive: true });
  canvas.addEventListener("touchmove", function (e) { if (mode === "visite") e.preventDefault(); }, { passive: false });
  canvas.addEventListener("touchend", function (e) {                       // visite : balayer pour tourner d'un quart de tour
    if (mode !== "visite" || tx === null) return;
    var dx = e.changedTouches[0].clientX - tx; tx = null;
    if (Math.abs(dx) > 50) tournerVue(dx > 0 ? Math.PI / 2 : -Math.PI / 2);
  });
  window.addEventListener("keydown", function (e) {
    if (vue.hidden) return;
    if (mode === "visite") {
      if (e.key === "ArrowLeft") { tournerVue(Math.PI / 2); e.preventDefault(); }
      if (e.key === "ArrowRight") { tournerVue(-Math.PI / 2); e.preventDefault(); }
      if (e.key === "ArrowDown") { tournerVue(Math.PI); e.preventDefault(); }
      if (e.key === "ArrowUp") { allerArret(visite.k + 1); e.preventDefault(); }
      if (e.key === "Escape") quitterVisite();
    } else if (e.key === "Escape") fermerVue();
  });
  window.addEventListener("resize", taille);
  taille();
  renderer.setAnimationLoop(boucle);
  panneauSoleil();
  preparerOcclusion();
}
function preparerOcclusion() {
  if (window.innerWidth < 700 || (navigator.hardwareConcurrency || 8) < 4) return;
  Promise.all([
    import("three/addons/postprocessing/EffectComposer.js"),
    import("three/addons/postprocessing/RenderPass.js"),
    import("three/addons/postprocessing/GTAOPass.js"),
    import("three/addons/postprocessing/OutputPass.js")
  ]).then(function (m) {
    var w = vue.clientWidth || window.innerWidth, h = vue.clientHeight || window.innerHeight;
    var c = new m[0].EffectComposer(renderer);
    c.addPass(new m[1].RenderPass(scene, camera));
    var ao = new m[2].GTAOPass(scene, camera, w, h);
    ao.updateGtaoMaterial({ radius: 0.45, distanceExponent: 1.4, thickness: 1, scale: 1.1 });
    ao.blendIntensity = 0.85;
    c.addPass(ao); c.addPass(new m[3].OutputPass());
    c.setPixelRatio(renderer.getPixelRatio()); c.setSize(w, h);
    composer = c;
  }).catch(function () { composer = null; });
}
function dessiner() {
  if (camera.position.distanceToSquared(derPos) > 1e-6 || 1 - Math.abs(camera.quaternion.dot(derQuat)) > 1e-8) { immobile = 0; derPos.copy(camera.position); derQuat.copy(camera.quaternion); }
  else immobile++;
  if (composer && immobile > 8 && mode === "visite") { if (immobile === 9 || immobile % 30 === 0) composer.render(); return; }
  renderer.render(scene, camera);
}

function tourner(a) {
  var o = camera.position.clone().sub(controls.target);
  o.applyAxisAngle(new THREE.Vector3(0, 1, 0), -a);
  camera.position.copy(controls.target).add(o);
  controls.update();
}
function taille() {
  if (!renderer) return;
  var w = vue.clientWidth || window.innerWidth, h = vue.clientHeight || window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  if (composer) composer.setSize(w, h);
}

/* ---------- Construction d'un étage ---------- */
var cacheJson = {};
function chargerDonnees(n) {
  if (cache[n]) return Promise.resolve(cache[n]);
  if (!cacheJson[n]) cacheJson[n] = fetch("donnees/etage" + n + ".json").then(function (r) { if (!r.ok) throw new Error("étage " + n); return r.json(); });
  return cacheJson[n];
}
function chargerBatiment() {
  return fetch("donnees/blender/batiment.json").then(function (r) { if (!r.ok) throw new Error("bâtiment"); return r.json(); })
    .then(glbDe).then(function (buf) { return new Promise(function (ok, ko) { lecteur().parse(buf, "", function (r) { ok(r.scene); }, ko); }); })
    .catch(function (e) { console.warn("Bâtiment Blender indisponible, ancienne maquette à la place :", e); return null; });
}
function charger(n) {
  if (cache[n]) return Promise.resolve(cache[n]);
  // maquette Blender de l'étage (murs, baies, portes, meubles) : si elle manque, on retombe sur la 3D calculée
  // le fichier est un glTF dont les données sont en base64 ; on le remet en GLB en mémoire avant de le lire,
  // pour ne dépendre d'aucune adresse « data: » (bloquée dans certaines pages publiées)
  var glb = fetch("donnees/blender/etage" + n + ".json").then(function (r) { if (!r.ok) throw new Error("maquette " + n); return r.json(); })
    .then(glbDe).then(function (buf) { return new Promise(function (ok, ko) { lecteur().parse(buf, "", function (r) { ok(r.scene); }, ko); }); })
    .catch(function (e) { console.warn("Maquette Blender indisponible, 3D calculée à la place :", e); signalerSecours(e); return null; });
  return Promise.all([fetch("donnees/etage" + n + ".json").then(function (r) { if (!r.ok) throw new Error("étage " + n); return r.json(); }), glb])
    .then(function (x) { var d = x[0]; d._glb = x[1]; cache[n] = d; return d; });
}

/* ---------- Maquette Blender ----------
   Exportée par outils/blender_export.py (repère : x du plan, hauteur, z du plan ; étage n posé à n × 3,20 m).
   On regroupe les objets par matière pour garder peu d'appels de dessin, et on calcule des coordonnées de texture
   en projection sur le plan dominant de chaque face (1 unité = 1 m), pour le parquet, l'enduit, les tissus. */
var NIV_BLENDER = 3.2;
/* ---------- Matières et modèles Poly Haven (licence CC0) ----------
   Images réduites à 512 px dans donnees/polyhaven ; « taille » = côté réel couvert par l'image, en mètres
   (les coordonnées de texture de la maquette sont en mètres). */
var PH = "donnees/polyhaven/", texLoader = null, phTex = {};
function phImage(id, k, taille, srgb) {
  var cle = id + "/" + k + "/" + taille;
  if (phTex[cle]) return phTex[cle];
  texLoader = texLoader || new THREE.TextureLoader();
  var t = texLoader.load(PH + id + "/" + k + ".jpg");
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / taille, 1 / taille); t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return (phTex[cle] = t);
}
// habille une matière existante (couleur gardée comme teinte si « teinte » est donnée)
function habiller(m, id, taille, teinte, relief) {
  if (!m || m.userData.ph) return m;
  m.map = phImage(id, "diff", taille, true); m.normalMap = phImage(id, "nor", taille, false);
  m.normalScale = new THREE.Vector2(relief || 1, relief || 1);
  m.roughnessMap = phImage(id, "rough", taille, false); m.roughness = 1;
  m.bumpMap = null; m.color.setHex(teinte || 0xffffff); m.userData.ph = id; m.needsUpdate = true;
  return m;
}
function matieresReelles() {
  if (mats.reelles) return; mats.reelles = true;
  var M = MOB.M;
  habiller(mats.parquetSol, "wood_floor", 1.7, 0xF2E6D8);
  habiller(mats.carreauSol, "floor_tiles_06", 3.0, 0xE2DED6);
  habiller(mats.commun, "tiled_floor_001", 1.5, 0xCFCBC3);
  habiller(mats.terrasse, "patio_tiles", 2.15, 0xB9B3A7);
  habiller(mats.mur, "white_plaster_02", 1.0, 0xF6F3EC, 0.15);
  habiller(M.faience, "long_white_tiles", 1.27, 0xF4F2EE);
  habiller(M.fabric, "velour_velvet", 0.28, 0xB3ADA2); habiller(M.cushion, "velour_velvet", 0.28, 0xE2DCD0);
  habiller(M.linen, "rough_linen", 0.27, 0xF6F2EB); habiller(M.duvet, "rough_linen", 0.27, 0xE8DFCF);
  habiller(M.throwC, "rough_linen", 0.27, 0x96A48E); habiller(M.head, "velour_velvet", 0.28, 0xCFC3AF);
  habiller(M.oak, "oak_veneer_01", 1.83, 0xFFF4E6); habiller(M.oakDark, "oak_veneer_01", 1.83, 0x9A7A5C);
  mats.facPierre = habiller(new THREE.MeshStandardMaterial(), "white_sandstone_bricks_03", 2.0, 0xEDE3D0);
  mats.facSocle = habiller(new THREE.MeshStandardMaterial(), "sandstone_blocks_08", 3.0, 0xD9CCB4);
  mats.facBrique = habiller(new THREE.MeshStandardMaterial(), "red_brick_03", 1.0, 0xC2584C);
  mats.facArdoise = habiller(new THREE.MeshStandardMaterial(), "roof_slates_03", 3.0, 0x5A5F66);
  [mats.facPierre, mats.facSocle, mats.facBrique, mats.facArdoise].forEach(function (m) { m.clippingPlanes = [cutPlane]; });
}
// modèles 3D : chargés une fois, puis copiés à chaque meuble
var phModeles = {}, MODELES = { "plante": "potted_plant_02", "basse": "modern_coffee_table_01", "salon-ext": "outdoor_table_chair_set_01" };
function modele(id) {
  if (!phModeles[id]) phModeles[id] = fetch(PH + id + "/modele.json").then(function (r) { if (!r.ok) throw new Error(id); return r.json(); })
    .then(function (doc) { return new Promise(function (ok, ko) { new GLTFLoader().parse(versGlb(doc), PH + id + "/", function (g) { ok(g.scene); }, ko); }); })
    .then(function (sc) {
      sc.traverse(function (o) { if (o.isMesh) { o.castShadow = o.receiveShadow = true; [].concat(o.material).forEach(function (m) { m.clippingPlanes = [cutPlane]; }); } });
      var b = new THREE.Box3().setFromObject(sc); sc.userData.taille = b.getSize(new THREE.Vector3()); sc.userData.bas = b.min.clone(); sc.userData.centre = b.getCenter(new THREE.Vector3());
      return sc;
    }).catch(function (e) { console.warn("Modèle indisponible :", id, e); return null; });
  return phModeles[id];
}
var ROTS = { h: 0, b: Math.PI, g: Math.PI / 2, d: -Math.PI / 2 };
function poserModeles(groupe, liste) {
  (liste || []).forEach(function (it) {
    var id = MODELES[it.t]; if (!id) return;
    modele(id).then(function (src) {
      if (!src) return;
      var T = src.userData.taille, o = new THREE.Group(), c = src.clone(true);
      c.position.set(-src.userData.centre.x, -src.userData.bas.y, -src.userData.centre.z);
      var tourne = (T.z > T.x) !== (it.d > it.w);                      // grand côté du modèle le long du grand côté du meuble
      var inner = new THREE.Group(); inner.add(c); if (tourne) inner.rotation.y = Math.PI / 2;
      var fx = tourne ? T.z : T.x, fz = tourne ? T.x : T.z;
      var s = it.t === "plante" ? 1 : Math.min(1, it.w / fx, it.d / fz);    // taille réelle, réduite seulement si la place manque
      inner.scale.setScalar(s); o.add(inner);
      o.position.set(it.x, 0, it.z); o.rotation.y = it.th !== undefined ? it.th : (ROTS[it.dos] || 0);
      groupe.add(o);
    });
  });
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
function uvMonde(geo) {
  var p = geo.attributes.position, nr = geo.attributes.normal, uv = new Float32Array(p.count * 2);
  for (var i = 0; i < p.count; i++) {
    var ax = Math.abs(nr.getX(i)), ay = Math.abs(nr.getY(i)), az = Math.abs(nr.getZ(i));
    var u, v;
    if (ay >= ax && ay >= az) { u = p.getX(i); v = p.getZ(i); } else if (ax >= az) { u = p.getZ(i); v = p.getY(i); } else { u = p.getX(i); v = p.getY(i); }
    uv[2 * i] = u; uv[2 * i + 1] = v;
  }
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
}
function matiereBlender(nom, m) {
  var M = MOB.M, k;
  if (nom === "Mur (enduit)") return mats.mur;
  if (nom === "Circulations") return mats.commun;
  if (nom === "Carrelage") return mats.carreauSol;
  if (nom === "Parquet") return mats.parquetSol;
  if (nom === "Sol extérieur") return mats.terrasse;
  if (nom === "Dalle béton") return mats.dalle;
  if (nom === "Faux plafond") return mats.plafond;
  if (nom === "Garde-corps") return mats.garde;
  if (nom === "Pierre de façade") return mats.facPierre;
  if (nom === "Pierre socle") return mats.facSocle;
  if (nom === "Brique") return mats.facBrique;
  if (nom === "Ardoise") return mats.facArdoise;
  if (nom === "glass") return mats.verre;
  if ((k = /^livre (\d)$/.exec(nom))) return M.book[+k[1]];
  if ((k = /^tableau (\d)$/.exec(nom))) return M.art[+k[1]];
  if (M[nom] && M[nom].isMaterial) return M[nom];
  return m;
}
// Lit la maquette Blender d'un étage. Rend : le décor (tout ce qui se voit), les faux plafonds par logement
// (montrés pendant la visite) et le repérage de chaque logement (survol et sélection sur la vue d'étage).
function maquetteBlender(scene3, n) {
  MOB.matieres();
  if (!mats.carreauSol) {
    var ct = TX.carrelage(0xD6D2CA); ct.map.repeat.set(1 / ct.size, 1 / ct.size); mats.carreauSol = mat({ map: ct.map, roughness: 0.3, envMapIntensity: 0.5 });
    mats.parquetSol = mat(Object.assign({}, mats.parquet));
  }
  matieresReelles();
  var decor = new THREE.Group(), paquets = {}, dy = -n * NIV_BLENDER;
  scene3.updateMatrixWorld(true);
  scene3.traverse(function (o) {
    if (!o.isMesh) return;
    var ud = {}, q = o;
    while (q) { if (q.userData && q.userData.type) { ud = q.userData; break; } q = q.parent; }
    var type = ud.type || "", lot = ud.lot || "";
    if (type === "meuble" && MODELES[ud.meuble]) return;                // remplacé par un vrai modèle 3D
    if (type === "emprise" && !lot) return;                              // repérage des parties communes : inutile ici
    var geo = new THREE.BufferGeometry();
    geo.setAttribute("position", o.geometry.attributes.position.clone());
    geo.setAttribute("normal", o.geometry.attributes.normal.clone());
    if (o.geometry.index) geo.setIndex(o.geometry.index.clone());
    geo = geo.index ? geo.toNonIndexed() : geo;
    // carrelage, circulations et dallage extérieur : 6 mm au-dessus du parquet, pour ne jamais scintiller
    var leve = (type === "sol" && o.material.name !== "Parquet") || type === "circulation" || type === "exterieur" ? 0.006 : 0;
    geo.applyMatrix4(new THREE.Matrix4().makeTranslation(0, dy + leve, 0).multiply(o.matrixWorld));
    uvMonde(geo);
    var role = type === "plafond" ? "plafond" : type === "emprise" ? "emprise" : "decor";
    var cle = role === "decor" ? "decor|" + o.material.name : role + "|" + lot;
    (paquets[cle] = paquets[cle] || { role: role, lot: lot, nom: o.material.name, m: o.material, geos: [] }).geos.push(geo);
  });
  var plafonds = {}, emprises = {}, tousPlafonds = new THREE.Group();
  Object.keys(paquets).forEach(function (cle) {
    var e = paquets[cle], geo = mergeGeometries(e.geos, false);
    if (e.role === "plafond") {
      var pl = new THREE.Mesh(geo, mats.plafond); pl.receiveShadow = true;
      if (e.lot) plafonds[e.lot] = pl;
      tousPlafonds.add(pl); return;
    }
    if (e.role === "emprise") {
      // calque doré posé sur le sol du logement : invisible au repos, il s'allume au survol et à la sélection
      var cm = new THREE.MeshBasicMaterial({ color: 0xC9A96E, transparent: true, opacity: 0, depthWrite: false, clippingPlanes: [cutPlane] });
      cm.emissiveIntensity = 0;
      var ca = new THREE.Mesh(geo, cm); ca.userData.calque = true; ca.renderOrder = 2;
      emprises[e.lot] = ca; decor.add(ca); return;
    }
    var m = matiereBlender(e.nom, e.m);
    if (!m.clippingPlanes) m.clippingPlanes = [cutPlane];
    var o = maille(geo, m, !m.transparent, !m.transparent);
    o.userData.blender = e.nom;
    decor.add(o);
    if (e.nom === "Mur (enduit)") { var ar = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 30), mats.arete); ar.userData.arete = true; decor.add(ar); }
  });
  return { decor: decor, plafonds: plafonds, tousPlafonds: tousPlafonds, emprises: emprises };
}
function boundsDe(poly) {
  var x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
  poly.forEach(function (p) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); });
  return [x0, z0, x1, z1];
}
function dansPoly(x, z, poly) {
  var dedans = false;
  for (var i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    var xi = poly[i][0], zi = poly[i][1], xj = poly[j][0], zj = poly[j][1];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) dedans = !dedans;
  }
  return dedans;
}
function aire(poly) { var a = 0; for (var i = 0; i < poly.length - 1; i++) a += poly[i][0] * poly[i + 1][1] - poly[i + 1][0] * poly[i][1]; return Math.abs(a) / 2; }
function maille(g, m, ombre, recoit) { var o = new THREE.Mesh(g, m); o.castShadow = ombre !== false; o.receiveShadow = recoit !== false; return o; }

// Mobilier indicatif ajouté par outils/mobilier.py (lit, canapé, table basse, table)
function meubleIndicatif(g, f, b) {
  function bt(x0, z0, x1, z1, y0, y1, m) { g.add(maille(boite([x0, z0, x1, z1], y0, y1), m)); }
  function cote(c, e) {   // bande d'épaisseur e le long du côté c
    return c === "g" ? [b[0], b[1], b[0] + e, b[3]] : c === "d" ? [b[2] - e, b[1], b[2], b[3]] : c === "h" ? [b[0], b[1], b[2], b[1] + e] : [b[0], b[3] - e, b[2], b[3]];
  }
  if (f.type === "lit") {
    bt(b[0], b[1], b[2], b[3], 0.06, 0.3, mats.lit); bt(b[0] + 0.02, b[1] + 0.02, b[2] - 0.02, b[3] - 0.02, 0.3, 0.5, mats.matelas);
    var t = cote(f.tete, 0.06); bt(t[0], t[1], t[2], t[3], 0, 1.0, mats.lit);
    var o = cote(f.tete, 0.5), enX = f.tete === "h" || f.tete === "b";   // oreillers côté tête
    var dec = f.tete === "g" || f.tete === "h" ? 0.1 : -0.1;
    if (enX) { var mx = (b[0] + b[2]) / 2; [[b[0] + 0.1, mx - 0.05], [mx + 0.05, b[2] - 0.1]].forEach(function (q) { if (q[1] - q[0] > 0.3) bt(q[0], o[1] + Math.max(dec, 0) + 0.02, q[1], o[3] + Math.min(dec, 0) - 0.02, 0.5, 0.6, mats.oreiller); }); }
    else { var mz = (b[1] + b[3]) / 2; [[b[1] + 0.1, mz - 0.05], [mz + 0.05, b[3] - 0.1]].forEach(function (q) { if (q[1] - q[0] > 0.3) bt(o[0] + Math.max(dec, 0) + 0.02, q[0], o[2] + Math.min(dec, 0) - 0.02, q[1], 0.5, 0.6, mats.oreiller); }); }
    // plaid au pied du lit
    var pied = cote({ g: "d", d: "g", h: "b", b: "h" }[f.tete], 0.7); bt(pied[0] - 0.005, pied[1] - 0.005, pied[2] + 0.005, pied[3] + 0.005, 0.3, 0.515, mats.plaid);
  } else if (f.type === "canape") {
    bt(b[0], b[1], b[2], b[3], 0.08, 0.42, mats.tissu);
    var ds = cote(f.dos, 0.2); bt(ds[0], ds[1], ds[2], ds[3], 0.08, 0.82, mats.tissu);
    var lat = f.dos === "h" || f.dos === "b" ? ["g", "d"] : ["h", "b"];
    lat.forEach(function (c) { var a = cote(c, 0.16); bt(a[0], a[1], a[2], a[3], 0.08, 0.6, mats.tissu); });
    var as = [b[0] + 0.18, b[1] + 0.18, b[2] - 0.18, b[3] - 0.18]; bt(as[0], as[1], as[2], as[3], 0.42, 0.5, mats.coussin);
  } else if (f.type === "basse") {
    bt(b[0] - 0.45, b[1] - 0.45, b[2] + 0.45, b[3] + 0.45, 0.02, 0.032, mats.tapis);
    bt(b[0], b[1], b[2], b[3], 0.34, 0.38, mats.meuble);
    bt(b[0] + 0.06, b[1] + 0.06, b[2] - 0.06, b[3] - 0.06, 0.02, 0.34, mats.cadre);
  } else if (f.type === "table") {
    bt(b[0], b[1], b[2], b[3], 0.71, 0.75, mats.meuble);
    [[b[0] + 0.05, b[1] + 0.05], [b[2] - 0.11, b[1] + 0.05], [b[0] + 0.05, b[3] - 0.11], [b[2] - 0.11, b[3] - 0.11]].forEach(function (q) { bt(q[0], q[1], q[0] + 0.06, q[1] + 0.06, 0.02, 0.71, mats.meuble); });
    // chaises : deux de chaque grand côté
    var enX = (b[2] - b[0]) >= (b[3] - b[1]);
    [0.28, 0.72].forEach(function (k) { [-1, 1].forEach(function (sg) {
      var cx = enX ? b[0] + k * (b[2] - b[0]) : (sg < 0 ? b[0] - 0.22 : b[2] + 0.22), cz = enX ? (sg < 0 ? b[1] - 0.22 : b[3] + 0.22) : b[1] + k * (b[3] - b[1]);
      bt(cx - 0.21, cz - 0.21, cx + 0.21, cz + 0.21, 0.42, 0.46, mats.tissu);
      bt(cx - 0.19, cz - 0.19, cx + 0.19, cz + 0.19, 0.02, 0.42, mats.cadre);
      var dx = enX ? 0 : sg * 0.19, dz = enX ? sg * 0.19 : 0;
      bt(cx + dx - (enX ? 0.21 : 0.02), cz + dz - (enX ? 0.02 : 0.21), cx + dx + (enX ? 0.21 : 0.02), cz + dz + (enX ? 0.02 : 0.21), 0.46, 0.86, mats.tissu);
    }); });
  }
}

function construire(d) {
  var g = new THREE.Group(), lots = {};
  // cadrage sur les logements du bâtiment A
  var bx = [1e9, 1e9, -1e9, -1e9];
  Object.keys(d.lots).forEach(function (id) { var b = boundsDe(d.lots[id].zone); bx = [Math.min(bx[0], b[0]), Math.min(bx[1], b[1]), Math.max(bx[2], b[2]), Math.max(bx[3], b[3])]; });
  var cx = (bx[0] + bx[2]) / 2, cz = (bx[1] + bx[3]) / 2, rayon = Math.hypot(bx[2] - bx[0], bx[3] - bx[1]) / 2;
  g.position.set(-cx, 0, -cz);

  if (d._glb) return construireBlender(d, g, bx, cx, cz, rayon);
  g.add(maille(extr(d.emprise, null, -0.25, -0.02), mats.dalle, true));
  var plafond = new THREE.Mesh(new THREE.ShapeGeometry(forme(d.emprise)), mats.plafond);
  plafond.rotation.x = Math.PI / 2; plafond.position.y = H - 0.012; plafond.visible = false; plafond.receiveShadow = true;
  g.add(plafond);
  var toit = new THREE.Mesh(extr(d.emprise, null, H, H + 0.25), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, shadowSide: THREE.DoubleSide }));
  toit.castShadow = true; toit.visible = false;
  g.add(toit);
  g.add(maille(extr(d.emprise, null, -0.02, 0), mats.commun, false));
  d.exterieurs.forEach(function (e) {
    g.add(maille(extr(e.poly, null, -0.25, 0.03), mats.terrasse, true));
    // garde-corps : lisse à 1 m sur le pourtour
    var pts = fermer(e.poly);
    pts.forEach(function (p, i) {
      var q = pts[(i + 1) % pts.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (L < 0.5) return;
      var r = new THREE.Mesh(new THREE.BoxGeometry(L, 0.04, 0.04), mats.garde);
      r.position.set((p[0] + q[0]) / 2, 1.0, (p[1] + q[1]) / 2); r.rotation.y = -Math.atan2(q[1] - p[1], q[0] - p[0]);
      g.add(r);
    });
  });
  Object.keys(d.lots).forEach(function (id) {
    var L = d.lots[id], info = LOTS[id] || {};
    var m = mat(Object.assign({}, mats.parquet));
    m.emissive = new THREE.Color(0xC9A96E); m.emissiveIntensity = 0;
    var sol = maille(extr(L.zone, null, 0, 0.02), m, false);
    sol.userData.lot = id;
    g.add(sol);
    var pl = new THREE.Mesh(new THREE.ShapeGeometry(forme(L.zone)), mats.plafond);
    pl.rotation.x = Math.PI / 2; pl.position.y = H; pl.visible = false;
    g.add(pl);
    var el = document.createElement("button");
    el.type = "button"; el.className = "tag3d";
    el.innerHTML = "<strong>" + id + "</strong><span>" + (info.type || "") + (info.hab ? " · " + Math.round(info.hab) + " m²" : "") + "</span>";
    el.addEventListener("click", function () { choisir(id); });
    el.addEventListener("mouseenter", function () { marquer(id); });
    el.addEventListener("mouseleave", function () { marquer(null); });
    lots[id] = { sol: sol, plafond: pl, el: el, pos: new THREE.Vector3(L.centre[0] - cx, H + 0.4, L.centre[1] - cz), donnees: L, info: info, aplat: aplatLot(g, L.zone, info.statut, id) };
  });

  d.murs.forEach(function (p, i) {
    var gm = extr(p, d.trous[i], 0, H);
    g.add(maille(gm, mats.mur));
    var ar = new THREE.LineSegments(new THREE.EdgesGeometry(gm, 30), mats.arete); ar.userData.arete = true; g.add(ar);
  });
  (d.plinthes || []).forEach(function (q) { g.add(maille(extr(q.p, q.t, 0.02, 0.1), mats.plinthe, false)); });
  d.ouvertures.forEach(function (o) {
    var b = o.b, haut = o.type === "baie" || o.type === "autre" ? 2.15 : 2.05;
    if (o.type === "passage") return;
    g.add(maille(boite(b, haut, H), mats.mur));
    if (o.type !== "baie" || d.fenetres) return;
    var enX = (b[2] - b[0]) >= (b[3] - b[1]);
    var cxm = (b[0] + b[2]) / 2, czm = (b[1] + b[3]) / 2;
    var v = enX ? [b[0], czm - 0.015, b[2], czm + 0.015] : [cxm - 0.015, b[1], cxm + 0.015, b[3]];
    g.add(maille(boite(v, 0.05, haut), mats.verre, false, false));
    g.add(maille(boite(enX ? [b[0], czm - 0.03, b[2], czm + 0.03] : [cxm - 0.03, b[1], cxm + 0.03, b[3]], 0, 0.05), mats.cadre, false));
    g.add(maille(boite(enX ? [b[0], czm - 0.03, b[2], czm + 0.03] : [cxm - 0.03, b[1], cxm + 0.03, b[3]], haut - 0.05, haut), mats.cadre, false));
    var mi = enX ? [cxm - 0.025, czm - 0.03, cxm + 0.025, czm + 0.03] : [cxm - 0.03, czm - 0.025, cxm + 0.03, czm + 0.025];
    if ((enX ? b[2] - b[0] : b[3] - b[1]) > 1.3) g.add(maille(boite(mi, 0.05, haut - 0.05), mats.cadre, false));
  });
  // façade refermée là où les plans ne donnent pas de mur (approximation : voir outils/facade.py)
  (d.facade || []).forEach(function (f) {
    var dx = f.b[0] - f.a[0], dz = f.b[1] - f.a[1], L = Math.hypot(dx, dz), rot = -Math.atan2(dz, dx);
    var mx = (f.a[0] + f.b[0]) / 2, mz = (f.a[1] + f.b[1]) / 2;
    function pan(l, h, e, y, m, dec, ombre) {
      var o = maille(new THREE.BoxGeometry(l, h, e), m, ombre !== false, ombre !== false);
      o.position.set(mx + (dec || 0) * dx / L, y + h / 2, mz + (dec || 0) * dz / L); o.rotation.y = rot; g.add(o);
    }
    if (f.type === "mur") { pan(L, H, 0.2, 0, mats.mur); return; }
    pan(L, H - 2.15, 0.2, 2.15, mats.mur);
    if (f.type === "ouvert") return;
    pan(L, 2.1, 0.03, 0.05, mats.verre, 0, false);
    pan(L, 0.05, 0.06, 0, mats.cadre); pan(L, 0.05, 0.06, 2.1, mats.cadre);
    var nb = Math.max(1, Math.round(L / 1.25));
    for (var i = 0; i <= nb; i++) pan(0.05, 2.1, 0.06, 0.05, mats.cadre, -L / 2 + i * L / nb);
  });
  if (d.mobilier) {
    MOB.matieres();
    var nat = function (x, z) {
      var p = (d.pieces3d || []).filter(function (q) { return dansPoly(x, z, q.poly); })[0];
      return p ? p.nat : "";
    };
    (d.pieces3d || []).forEach(function (q) { if (/^(sdb|wc|buanderie|cuisine)$/.test(q.nat)) MOB.solCarrele(g, q.poly); });
    d.mobilier.forEach(function (it) { MOB.meuble(g, it); });
    (d.portes || []).forEach(function (p) { MOB.porte(g, p); });
    (d.fenetres || []).forEach(function (f) {
      var cx = (f.a[0] + f.b[0]) / 2 + f.int[0] * 0.7, cz = (f.a[1] + f.b[1]) / 2 + f.int[1] * 0.7;
      MOB.fenetre(g, f, /^(chambre|sejour)$/.test(nat(cx, cz)));
      if (f.baie) {                                    // baie entre deux trumeaux de façade : linteau au-dessus de la menuiserie
        var enX = Math.abs(f.b[0] - f.a[0]) >= Math.abs(f.b[1] - f.a[1]), h = Math.max(f.ep || 0.2, 0.15) / 2;
        var bb = enX ? [Math.min(f.a[0], f.b[0]), f.a[1] - h, Math.max(f.a[0], f.b[0]), f.a[1] + h] : [f.a[0] - h, Math.min(f.a[1], f.b[1]), f.a[0] + h, Math.max(f.a[1], f.b[1])];
        var li = new THREE.Mesh(boite(bb, 2.15, 2.5), mats.mur); li.castShadow = li.receiveShadow = true; g.add(li);
      }
    });
    g.traverse(function (o) { if (o.isMesh && o.material && !o.material.clippingPlanes) o.material.clippingPlanes = [cutPlane]; });
  }
  if (!d.mobilier) d.meubles.forEach(function (f) {
    var b = boundsDe(f.poly), w = Math.min(b[2] - b[0], b[3] - b[1]), a = aire(f.poly), p = (f.piece || "").toLowerCase();
    if (f.type) { meubleIndicatif(g, f, b); return; }
    if (/^chambre/.test(p) && a > 1.5) {
      g.add(maille(extr(f.poly, null, 0, 0.28), mats.lit));
      g.add(maille(extr(f.poly, null, 0.28, 0.5), mats.matelas));
    } else if (/^(sdb|wc|buanderie|salle)/.test(p)) {
      g.add(maille(extr(f.poly, null, 0, a > 0.9 ? 0.56 : 0.45), mats.sanitaire));
    } else if (/^(pi[èe]ce|cuisine|s[ée]jour)/.test(p) && w <= 0.75) {
      g.add(maille(extr(f.poly, null, 0, 0.87), mats.cuisine));
      g.add(maille(extr(f.poly, null, 0.87, 0.91), mats.plan));
    } else if (a < 0.5) {
      g.add(maille(extr(f.poly, null, 0, 1.0), mats.meuble));
    } else {
      g.add(maille(extr(f.poly, null, 0, 0.74), mats.meuble));
    }
  });
  if (!d.portes) d.vantaux.forEach(function (v) {
    var L = Math.hypot(v.b[0] - v.a[0], v.b[1] - v.a[1]);
    var o = maille(new THREE.BoxGeometry(L, 2.04, 0.04), mats.porte);
    o.position.set((v.a[0] + v.b[0]) / 2, 1.02, (v.a[1] + v.b[1]) / 2);
    o.rotation.y = -Math.atan2(v.b[1] - v.a[1], v.b[0] - v.a[0]);
    g.add(o);
  });
  return { n: d.niveau, groupe: g, toit: toit, plafondEtage: plafond, lots: lots, cx: cx, cz: cz, rayon: rayon, donnees: d };
}

// Étage entièrement issu de la maquette Blender : la démo n'ajoute que les étiquettes des logements
// et une ombre portée de toiture (invisible) pour la visite.
function construireBlender(d, g, bx, cx, cz, rayon) {
  var B = maquetteBlender(d._glb, d.niveau), lots = {};
  g.add(B.decor);
  poserModeles(B.decor, d.modeles);
  B.tousPlafonds.visible = false; g.add(B.tousPlafonds);
  var toit = new THREE.Mesh(extr(d.emprise, null, 3.0, 3.2), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, shadowSide: THREE.DoubleSide }));
  toit.castShadow = true; toit.visible = false; g.add(toit);
  Object.keys(d.lots).forEach(function (id) {
    var L = d.lots[id], info = LOTS[id] || {};
    var sol = B.emprises[id];
    if (!sol) {                                                          // logement sans repérage dans Blender : zone du plan
      sol = new THREE.Mesh(extr(L.zone, null, 0.07, 0.08), new THREE.MeshBasicMaterial({ color: 0xC9A96E, transparent: true, opacity: 0, depthWrite: false }));
      sol.userData.calque = true; g.add(sol);
    }
    sol.userData.lot = id;
    var el = document.createElement("button");
    el.type = "button"; el.className = "tag3d";
    el.innerHTML = "<strong>" + id + "</strong><span>" + (info.type || "") + (info.hab ? " · " + Math.round(info.hab) + " m²" : "") + "</span>";
    el.addEventListener("click", function () { choisir(id); });
    el.addEventListener("mouseenter", function () { marquer(id); });
    el.addEventListener("mouseleave", function () { marquer(null); });
    lots[id] = { sol: sol, plafond: new THREE.Object3D(), el: el, pos: new THREE.Vector3(L.centre[0] - cx, H + 0.4, L.centre[1] - cz), donnees: L, info: info, aplat: aplatLot(g, L.zone, info.statut, id) };
  });
  return { n: d.niveau, groupe: g, toit: toit, plafondEtage: B.tousPlafonds, lots: lots, cx: cx, cz: cz, rayon: rayon, donnees: d };
}

/* ---------- Bâtiment en transparence sous l'étage ouvert ----------
   Les niveaux du dessous (maquette Blender du bâtiment entier) en verre dépoli, avec leurs arêtes : on voit où est
   l'étage dans l'immeuble, sur le fond sombre de la page. */
var fantome = null, fantomePret = null;
function preparerFantome() {
  if (!fantomePret) fantomePret = chargerBatiment().then(function (bat) {
    if (!bat) return null;
    var par = [[], [], [], [], [], []];
    bat.updateMatrixWorld(true);
    bat.traverse(function (o) {
      if (!o.isMesh) return;
      var geo = new THREE.BufferGeometry(); geo.setAttribute("position", o.geometry.attributes.position.clone());
      if (o.geometry.index) geo.setIndex(o.geometry.index.clone());
      geo = geo.index ? geo.toNonIndexed() : geo; geo.applyMatrix4(o.matrixWorld); geo.computeBoundingBox();
      var n = Math.max(0, Math.min(5, Math.floor((geo.boundingBox.min.y + 0.1) / NIV_BLENDER)));
      par[n].push(geo);
    });
    var g = new THREE.Group(), niv = [];
    var mPeau = new THREE.MeshBasicMaterial({ color: 0xE9E2D6, transparent: true, opacity: 0.07, depthWrite: false, side: THREE.DoubleSide });
    var mTrait = new THREE.LineBasicMaterial({ color: 0xC9A96E, transparent: true, opacity: 0.38, depthWrite: false });
    par.forEach(function (geos) {
      var e = new THREE.Group();
      if (geos.length) {
        var m = mergeGeometries(geos, false);
        e.add(new THREE.Mesh(m, mPeau));
        e.add(new THREE.LineSegments(new THREE.EdgesGeometry(m, 35), mTrait));
      }
      e.renderOrder = -1; g.add(e); niv.push(e);
    });
    g.visible = false; scene.add(g);
    fantome = { groupe: g, niveaux: niv };
    return fantome;
  }).catch(function () { return null; });
  return fantomePret;
}
function majFantome() {
  preparerFantome().then(function (F) {
    if (!F) return;
    var voir = !!etage && (mode === "axo" || mode === "vol") && !visite && !(quartier && quartier.groupe.visible);
    F.groupe.visible = voir;
    if (!voir) return;
    var n = etage.n;
    F.niveaux.forEach(function (e, i) { e.visible = i < n; });
    F.groupe.position.set(-etage.cx, -n * NIV_BLENDER, -etage.cz);
    // fond sombre de la page (pas de ciel) pendant la vue d'un étage
    scene.background = null; sky.visible = false;
  });
}
function montrer(n) {
  return charger(n).then(function (d) {
    if (etage) { scene.remove(etage.groupe); Object.keys(etage.lots).forEach(function (id) { etage.lots[id].el.remove(); }); }
    etage = construire(d);
    scene.add(etage.groupe);
    Object.keys(etage.lots).forEach(function (id) { tagsEl.appendChild(etage.lots[id].el); });
    // soleil : vient de l'arrière droit du plan (sud-est), assez haut
    appliquerSoleil();
    survol = null; choisi = null;
    $("v-titre").textContent = NOMS[n];
    [].forEach.call($("v-etages").children, function (b) { b.setAttribute("aria-pressed", +b.dataset.n === n ? "true" : "false"); });
    panneauEtage();
    majFantome();
    return etage;
  });
}

/* ---------- Caméra ---------- */
function axo() {
  // distance réglée sur le format de l'écran, pour que tout le bâtiment A tienne dans la vue
  var r = Math.max(etage.rayon, 11), tel = window.innerWidth < 700, asp = camera.aspect || 1.5;
  var d = r * (tel ? 2.0 : 1.75) / Math.tan(THREE.MathUtils.degToRad(17.5)) / Math.min(1.25, Math.max(0.55, asp)) * 0.62;
  return { cible: new THREE.Vector3(tel ? 0 : r * 0.16, 0.6, tel ? r * 0.25 : 0), pos: new THREE.Vector3(-d * 0.42, d * 0.78, d * 0.62) };
}
function voler(de, vers, duree, fin) {
  var c0 = de.cible.clone(), c1 = vers.cible.clone();
  var s0 = new THREE.Spherical().setFromVector3(de.pos.clone().sub(c0)), s1 = new THREE.Spherical().setFromVector3(vers.pos.clone().sub(c1));
  var dth = s1.theta - s0.theta; while (dth > Math.PI) dth -= 2 * Math.PI; while (dth < -Math.PI) dth += 2 * Math.PI;
  var fov0 = camera.fov, fov1 = vers.fov || 35, o = { t: 0 };
  controls.enabled = false;
  if (vol) vol.kill();
  function poser() {
    var t = o.t, c = c0.clone().lerp(c1, t);
    var s = new THREE.Spherical(s0.radius + (s1.radius - s0.radius) * t, s0.phi + (s1.phi - s0.phi) * t, s0.theta + dth * t);
    camera.position.setFromSpherical(s).add(c);
    camera.fov = fov0 + (fov1 - fov0) * t; camera.updateProjectionMatrix();
    camera.lookAt(c); controls.target.copy(c);
  }
  // animations réduites : la caméra se pose directement à l'arrivée, sans vol
  if (CALME) { vol = null; o.t = 1; poser(); if (fin) fin(); return; }
  vol = gsap.to(o, { t: 1, duration: duree, ease: "power3.inOut", onUpdate: poser, onComplete: function () { vol = null; if (fin) fin(); } });
  poser();
}

/* ---------- Ouverture depuis la façade ---------- */
export function ouvrir(n, origine) {
  init();
  if (vue.hidden) ouvreur = document.activeElement;
  vue.hidden = false; document.body.classList.add("vue3d-ouverte"); fond(true);
  taille();
  mode = "vol";
  vue.classList.remove("en-visite");
  attente(true);
  return montrer(n).then(function () {
    attente(false);
    if (quartier && quartier.groupe.visible) quitterQuartier();
    etage.groupe.visible = true;
    cutPlane.constant = COUPE; sky.visible = false;
    var a = axo();
    var face = { cible: new THREE.Vector3(0, 1.4, 0), pos: new THREE.Vector3(0, 1.6, etage.rayon * 2.4) };
    camera.fov = 35; camera.position.copy(face.pos); camera.lookAt(face.cible);
    gsap.fromTo(vue, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.7, ease: "power2.out" });
    gsap.fromTo(".vue3d__ui", { autoAlpha: 0, y: CALME ? 0 : 10 }, { autoAlpha: 1, y: 0, duration: 0.5, delay: CALME ? 0 : 1.7, stagger: 0.06, onComplete: focusVue });
    voler(face, a, 2.4, function () { mode = "axo"; controls.enabled = true; });
  }).catch(function (e) { echec("axo"); throw e; });
}
function fermerVue() {
  if (mode === "visite") quitterVisite(true);
  attente(false);
  gsap.to(vue, { autoAlpha: 0, duration: 0.4, onComplete: function () {
    vue.hidden = true; mode = "ferme"; document.body.classList.remove("vue3d-ouverte"); fond(false);
    document.dispatchEvent(new CustomEvent("vue3d:fermee"));
    // le focus revient sur le bouton ou l'étage qui avait ouvert la vue
    if (ouvreur && ouvreur.focus) ouvreur.focus({ preventScroll: true });
    ouvreur = null;
  } });
}
function changerEtage(n) {
  if (mode === "quartier") { allerEtage(n); return; }
  if (!etage || n === etage.n || mode === "vol") return;
  if (mode === "visite") quitterVisite(true);
  gsap.to(canvas, { opacity: 0, duration: 0.25, onComplete: function () {
    attente(true);
    montrer(n).then(function () {
      attente(false);
      var a = axo(); camera.position.copy(a.pos); controls.target.copy(a.cible); camera.lookAt(a.cible);
      mode = "axo"; controls.enabled = true;
      gsap.to(canvas, { opacity: 1, duration: 0.35 });
    }).catch(function () { echec("axo"); });
  } });
}

/* ---------- Survol et choix d'un logement ---------- */
function lotSous(e) {
  if (!etage) return null;
  var r = canvas.getBoundingClientRect();
  pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  var sols = [];
  Object.keys(etage.lots).forEach(function (id) { sols.push(etage.lots[id].sol); if (etage.lots[id].aplat) sols.push(etage.lots[id].aplat); });
  var h = raycaster.intersectObjects(sols, false);
  return h.length ? h[0].object.userData.lot : null;
}
function auSurvol(e) { if (mode === "quartier") { marquerNiv(nivSous(e)); return; } if (mode !== "axo") return; marquer(lotSous(e)); }
function marquer(id) {
  if (survol === id) return;
  survol = id;
  canvas.style.cursor = id ? "pointer" : "";
  teinter();
}
// Chaque logement, vue d'en haut : un aplat à la couleur de son statut, posé sur la coupe des murs.
// Au survol (logement ou étiquette) et pour le logement choisi, l'aplat s'efface pour laisser voir l'intérieur.
var COUL_STATUT = { Disponible: 0x7FB38A, "Réservé": 0xD9A441, Vendu: 0xB05A4E }, OPA_APLAT = 0.72;
function aplatLot(g, zone, statut, id) {
  if (!zone || zone.length < 3) return null;
  var m;
  try { m = new THREE.Mesh(extr(zone, null, COUPE - 0.03, COUPE), new THREE.MeshBasicMaterial({ color: COUL_STATUT[statut] || 0x9AA0A8, transparent: true, opacity: OPA_APLAT, depthWrite: false, side: THREE.DoubleSide })); }
  catch (e) { return null; }
  m.userData.arete = true; m.userData.lot = id; m.renderOrder = 2;
  g.add(m);
  return m;
}
function teinter() {
  if (!etage) return;
  Object.keys(etage.lots).forEach(function (id) {
    var L = etage.lots[id];
    if (L.aplat) {
      var vise = id === choisi || id === survol ? 0.04 : OPA_APLAT;
      if (L.aplat.userData.vise !== vise) { L.aplat.userData.vise = vise; gsap.to(L.aplat.material, { opacity: vise, duration: CALME ? 0 : 0.3, overwrite: true }); }
    }
    L.sol.material.emissiveIntensity = id === choisi ? 0.42 : id === survol ? 0.22 : 0;
    if (L.sol.userData.calque) L.sol.material.opacity = id === choisi ? 0.4 : id === survol ? 0.22 : 0;
    L.el.classList.toggle("tag3d--choisi", id === choisi);
  });
}
function classeStatut(s) { return s === "Disponible" ? "dispo" : s === "Réservé" ? "reserve" : s === "Vendu" ? "vendu" : "demande"; }
function exterieurs(l) { return (l.exterieurs || []).map(function (e) { return e[0].replace(/\s\d$/, "") + " " + m2(e[1]); }).join(" + "); }

function panneauEtage() {
  var ids = Object.keys(etage.lots);
  var h = '<p class="etiquette">Bâtiment A · ' + ids.length + " logement" + (ids.length > 1 ? "s" : "") + '</p><h3>' + NOMS[etage.n] + '</h3><div class="p-liste">';
  ids.forEach(function (id) {
    var l = LOTS[id] || {};
    h += '<button type="button" class="p-lot" data-lot="' + id + '"><span class="p-lot__id">' + id + '</span><span class="p-lot__type">' + (l.type || "") + "</span><span>" + (l.hab ? m2(l.hab) : "") +
      '</span><span class="p-lot__st"><i class="pastille pastille--' + classeStatut(l.statut) + '"></i>' + (l.statut || "") + "</span></button>";
  });
  h += '</div><p class="p-note">Choisissez un logement, sur la maquette ou dans la liste.</p>';
  $("v-panneau").innerHTML = h;
  [].forEach.call($("v-panneau").querySelectorAll("[data-lot]"), function (b) {
    b.addEventListener("click", function () { choisir(b.dataset.lot); });
    b.addEventListener("mouseenter", function () { marquer(b.dataset.lot); });
    b.addEventListener("mouseleave", function () { marquer(null); });
  });
}
var V2 = { "A 306": "v2/?depuis=visite" };
function choisir(id) {
  if (!etage || !etage.lots[id]) return;
  choisi = id; teinter();
  var l = LOTS[id] || {}, L = etage.lots[id].donnees;
  prechargerQuartier().catch(function () {});
  var h = '<button type="button" class="p-retour" id="p-retour">← Tous les logements</button>' +
    '<p class="etiquette">Bâtiment A · ' + NOMS[etage.n] + '</p><h3>Lot ' + id + " · " + (l.type || "") + '</h3>' +
    '<p class="p-statut p-statut--' + classeStatut(l.statut) + '">' + (l.statut || "") + (l.reel ? "" : " (fictif)") + "</p>" +
    '<dl class="p-resume"><div><dt>Surface habitable</dt><dd>' + (l.hab ? m2(l.hab) : "") + "</dd></div><div><dt>Extérieur</dt><dd>" + exterieurs(l) + "</dd></div><div><dt>Tarif</dt><dd>" + (window.prixTexte ? window.prixTexte(l) : "Sur demande") + "</dd></div></dl>" +
    '<table class="p-pieces"><tbody>' + (l.pieces || []).filter(function (p) { return !/^vmc/i.test(p[0]); }).map(function (p) { return "<tr><th>" + p[0] + "</th><td>" + m2(p[1]) + "</td></tr>"; }).join("") + "</tbody></table>" +
    (l.statut === "Vendu" ? '<p class="p-note">Ce logement est vendu : la visite est fermée.</p>' : L.route ? '<button type="button" class="bouton bouton--plein" id="p-visiter">Visiter ce logement</button>' : "") +
    (l.img ? '<a class="bouton" href="assets/plans/' + l.img + '.jpg" target="_blank" rel="noopener">Voir le plan de vente</a>' : "") +
    // logements qui ont aussi la version 2 : plan coupé réaliste et photos de chaque pièce
    (V2[id] && l.statut !== "Vendu" ? '<a class="bouton bouton--plein" href="' + V2[id] + '">Plan et photos réalistes</a>' : "");
  $("v-panneau").innerHTML = h;
  $("v-panneau").classList.add("ouvert");
  $("p-retour").addEventListener("click", function () { choisi = null; teinter(); panneauEtage(); });
  // le panneau disparaît pendant la visite : le focus passe sur « Quitter la visite »
  if ($("p-visiter")) $("p-visiter").addEventListener("click", function () { entrerVisite(id); if (vue.classList.contains("en-visite")) $("v-quitter").focus(); });
}

/* ---------- Visite à hauteur d'yeux ---------- */
// Pendant la visite, le quartier (rues, voisins, le reste de la résidence) se voit par les fenêtres :
// on charge la vue quartier en arrière-plan et on la cale sur l'étage visité (l'étage lui-même est masqué).
// Fondu du ciel et du quartier pendant la visite : rien n'apparaît ni ne disparaît d'un coup
var fonduK = { k: 0 };
function preparerFondu() {
  sky.material.transparent = true; sky.material.depthWrite = false;
  if (!quartier || quartier.fondus) return;
  // matières propres au quartier (copiées), pour ne jamais rendre transparent l'étage visité
  var copies = new Map(), liste = [];
  quartier.groupe.traverse(function (o) {
    if (!o.isMesh || !o.material) return;
    o.material = [].concat(o.material).map(function (m) {
      if (!copies.has(m)) { var c = m.clone(); copies.set(m, c); liste.push({ m: c, o: m.opacity, t: m.transparent, dw: m.depthWrite }); }
      return copies.get(m);
    });
    if (o.material.length === 1) o.material = o.material[0];
  });
  nuitMats = nuitMats.map(function (m) { return copies.get(m) || m; });
  if (quartier.verre) quartier.verre = copies.get(quartier.verre) || quartier.verre;
  if (quartier.interieur) quartier.interieur = copies.get(quartier.interieur) || quartier.interieur;
  quartier.fondus = liste;
}
function fondu(on, duree, fin) {
  preparerFondu();
  // seul le quartier « de visite » se fond ; hors visite, seul le ciel bouge
  var q = quartier && quartier.fondus && (on || quartier.enVisite) ? quartier.fondus : [];
  q.forEach(function (f) { f.m.transparent = true; f.m.needsUpdate = true; });
  if (on) sky.visible = true;
  gsap.killTweensOf(fonduK);
  function poser() {
    var k = fonduK.k;
    sky.material.opacity = k;
    q.forEach(function (f) { f.m.opacity = f.o * k; f.m.depthWrite = k > 0.98 ? f.dw : false; });
  }
  gsap.to(fonduK, { k: on ? 1 : 0, duration: CALME ? 0 : duree, ease: "power1.inOut", onUpdate: poser, onComplete: function () {
    poser();
    if (on) q.forEach(function (f) { f.m.transparent = f.t; f.m.depthWrite = f.dw; f.m.needsUpdate = true; });
    else sky.visible = false;
    if (fin) fin();
  } });
  poser();
}
// le quartier est préparé dès qu'on choisit un logement, pour être prêt au moment d'entrer
var quartierPret = null;
function prechargerQuartier() {
  if (!quartierPret) quartierPret = (quartier ? Promise.resolve() : Promise.all([fetch("donnees/quartier.json").then(function (r) { return r.json(); }), chargerBatiment()]
    .concat([0, 1, 2, 3, 4, 5].map(chargerDonnees))).then(function (r) {
      if (!quartier) { quartier = construireQuartier(r[0], r.slice(2), r[1]); quartier.groupe.visible = false; scene.add(quartier.groupe); }
    })).catch(function (e) { quartierPret = null; throw e; });
  return quartierPret;
}
// remet le quartier dans son état normal, tout de suite (vue « quartier » ouverte après une visite)
function remettreQuartier() {
  gsap.killTweensOf(fonduK); fonduK.k = 0;
  sky.material.opacity = 0; sky.visible = false;
  if (!quartier) return;
  quartier.enVisite = false;
  quartier.groupe.position.set(-quartier.c[0], 0, -quartier.c[1]);
  quartier.niveaux.forEach(function (v) { v.groupe.visible = true; });
  if (quartier.fondus) quartier.fondus.forEach(function (f) { f.m.opacity = f.o; f.m.transparent = f.t; f.m.depthWrite = f.dw; f.m.needsUpdate = true; });
}
function contexteVisite(on) {
  if (!on) {
    if (quartier && quartier.enVisite) {
      fondu(false, 0.8, function () {
        if (visite) return;
        quartier.enVisite = false; quartier.groupe.visible = false;
        quartier.groupe.position.set(-quartier.c[0], 0, -quartier.c[1]);
        quartier.niveaux.forEach(function (v) { v.groupe.visible = true; });
        if (quartier.fondus) quartier.fondus.forEach(function (f) { f.m.opacity = f.o; f.m.transparent = f.t; f.m.depthWrite = f.dw; f.m.needsUpdate = true; });
      });
    } else fondu(false, 0.8);
    return;
  }
  var n = etage.n;
  prechargerQuartier().then(function () {
    if (!visite || !etage || etage.n !== n) return;
    quartier.enVisite = true;
    quartier.groupe.position.set(-etage.cx, -n * NIV_BLENDER, -etage.cz);
    quartier.niveaux.forEach(function (v, i) { v.groupe.visible = i !== n; });
    preparerFondu(); fonduK.k = Math.min(fonduK.k, 0.001);
    quartier.groupe.visible = true;
    fondu(true, 1.8);
  }).catch(function (e) { console.warn("Quartier indisponible pendant la visite :", e); fondu(true, 1.8); });
}
function entrerVisite(id) {
  var L = etage.lots[id], route = L.donnees.route;
  if (!route || route.length < 2 || mode !== "axo") return;
  if ((LOTS[id] || {}).statut === "Vendu" && !entrerVisite.test) return;      // lot vendu : visite fermée
  var pts = route.map(function (r) { return new THREE.Vector3(r.p[0] - etage.cx, EYE, r.p[1] - etage.cz); });
  var cum = [0];
  for (var i = 1; i < pts.length; i++) cum.push(cum[i - 1] + pts[i].distanceTo(pts[i - 1]));
  var arrets = [];
  route.forEach(function (r, i) { if (r.stop) arrets.push({ s: cum[i], nom: r.stop, regard: r.regard ? new THREE.Vector3(r.regard[0] - etage.cx, EYE, r.regard[1] - etage.cz) : null }); });
  var VR = window.visiteReelle && window.visiteReelle.dispo(id) ? window.visiteReelle : null;
  if (VR) VR.precharger(id);
  if ($("v-photo")) $("v-photo").hidden = !VR;
  visite = { id: id, pts: pts, cum: cum, total: cum[cum.length - 1], s: 0, cible: 0, arrets: arrets, cap: null, lecture: false, surfaces: {}, lacet: 0, tangage: 0, libre: 0, pause: 0, vu: {}, t: 0 };
  allumer(id);
  (L.donnees.pieces || []).forEach(function (p) { visite.surfaces[p.nom] = p.surface; });
  mode = "vol";
  if (fantome) fantome.groupe.visible = false;
  vue.classList.add("en-visite");
  $("v-visite-titre").textContent = "Lot " + id + " · " + ((LOTS[id] || {}).type || "");
  var baie = L.donnees.baie;
  // arrêts de la visite : d'abord l'extérieur (on arrive par le balcon), puis chaque pièce, et retour au salon
  var milB = baie ? new THREE.Vector3(baie.milieu[0] - etage.cx, EYE, baie.milieu[1] - etage.cz) : null;
  var EXT = /loggia|balcon|terrasse/i, ext = arrets.filter(function (a) { return EXT.test(a.nom); }), dedans = arrets.filter(function (a) { return !EXT.test(a.nom); });
  var st = [];
  function cap(a, vers) { var p = pointA(a.s); return Math.atan2(vers.x - p.x, vers.z - p.z); }
  function capDe(a) { return a.regard ? cap(a, a.regard) : (function () { var p = pointA(a.s), q = pointA(a.s + 0.75); return Math.atan2(q.x - p.x, q.z - p.z); })(); }
  if (ext.length && milB) st.push({ nom: ext[0].nom, s: ext[0].s, cap: cap(ext[0], milB) });         // sur le balcon, face à l'appartement
  dedans.forEach(function (a) { st.push({ nom: a.nom, s: a.s, cap: capDe(a) }); });
  if (dedans.length > 1) st.push({ nom: dedans[0].nom, s: dedans[0].s, cap: capDe(dedans[0]) + Math.PI, retour: true });   // retour au salon
  if (!st.length) st.push({ nom: "", s: 0, cap: capDe({ s: 0 }) });
  visite.st = st; visite.k = 0; visite.s = visite.cible = st[0].s; visite.capCible = st[0].cap;
  var p0 = pointA(st[0].s), fovV = window.innerWidth < 700 ? 78 : 66;
  var p1 = p0.clone().add(new THREE.Vector3(Math.sin(st[0].cap) * 1.2, 0, Math.cos(st[0].cap) * 1.2));
  var depart = { cible: p1.clone(), pos: p0.clone(), fov: fovV };
  function arrivee() {
    mode = "visite"; visite.cap = visite.capCible = st[0].cap;
    etage.toit.visible = true; etage.plafondEtage.visible = true; ambiance(true);
    majArret();
  }
  if (baie && !CALME) {
    // on arrive de dehors, face à la baie de la pièce principale, puis on entre par la fenêtre
    var mil = new THREE.Vector3(baie.milieu[0] - etage.cx, EYE, baie.milieu[1] - etage.cz);
    var out = new THREE.Vector3(baie.dehors[0] - etage.cx, EYE + 0.4, baie.dehors[1] - etage.cz);
    voler({ cible: controls.target.clone(), pos: camera.position.clone() }, { cible: mil.clone(), pos: out.clone(), fov: fovV }, 2.4, function () {
      etage.toit.visible = true; etage.plafondEtage.visible = true;
      var o = { t: 0 }, regard = new THREE.Vector3();
      vol = gsap.to(o, { t: 1, duration: 2.0, ease: "power2.inOut", onUpdate: function () {
        camera.position.copy(out).lerp(p0, o.t);
        regard.copy(mil).lerp(p1, o.t); camera.lookAt(regard); controls.target.copy(regard);       // p0 : premier arrêt (le balcon s'il existe)
      }, onComplete: function () { vol = null; arrivee(); } });
    });
    gsap.to(cutPlane, { constant: 6, duration: 1.6, delay: 0.6, ease: "power1.inOut" });
    contexteVisite(true);
    return;
  }
  // on garde un rayon non nul pour le vol : la cible est 1,2 m devant
  voler({ cible: controls.target.clone(), pos: camera.position.clone() }, depart, 2.2, arrivee);
  gsap.to(cutPlane, { constant: 6, duration: 1.4, delay: 0.9 });
  contexteVisite(true);
}
// Dedans : moins de lumière diffuse, le soleil entre par les baies et dessine les pièces
function allumer(id) {
  var ps = ((etage && etage.donnees.pieces3d) || []).filter(function (q) { return q.lot === id && /^(sejour|chambre|cuisine|sdb|entree|wc)$/.test(q.nat); });
  var ordre = { sejour: 0, chambre: 1, cuisine: 2, sdb: 3, entree: 4, wc: 5 };
  ps.sort(function (a, b) { return ordre[a.nat] - ordre[b.nat]; });
  lumieres.forEach(function (L, i) {
    var q = ps[i];
    if (q) L.position.set(q.x - etage.cx, 1.95, q.z - etage.cz);
    L.userData.on = !!q;
  });
}
function ambiance(dedans) {
  // passage dehors / dedans en douceur : lumières et exposition glissent au lieu de sauter
  var de = { h: hemiBase, s: sunBase, e: expoBase, l: lampe.intensity, p: lumieres.map(function (L) { return L.intensity; }) };
  var vers = { h: dedans ? 0.42 : 0.6, s: dedans ? 3.4 : 2.3, e: dedans ? 1.0 : 0.92, l: dedans ? 2.5 : 0 };
  MOB.lampes.forEach(function (m) { m.emissiveIntensity = dedans ? (m === MOB.M.glow ? 1.2 : 0.55) : 0.02; });
  // dedans : la peau de façade de l'étage visité est retirée, pour qu'aucune pierre n'apparaisse côté pièce
  var PEAU = { "Pierre de façade": 1, "Pierre socle": 1, "Brique": 1, "Ardoise": 1, "Corniche": 1 };
  if (etage) etage.groupe.traverse(function (o) { if (o.userData.arete || o.userData.calque || PEAU[o.userData.blender]) o.visible = !dedans; });
  scene.traverse(function (o) { if (o.isMesh && o.material && o.material.isMeshStandardMaterial) o.material.envMapIntensity = dedans ? 0.55 : (o.material === mats.verre ? 1.6 : 1); });
  var o = { t: 0 };
  if (ambiance.tw) ambiance.tw.kill();
  function poser() {
    var t = o.t, m = function (a, b) { return a + (b - a) * t; };
    hemiBase = m(de.h, vers.h); sunBase = m(de.s, vers.s); expoBase = m(de.e, vers.e); lampe.intensity = m(de.l, vers.l);
    lumieres.forEach(function (L, i) { L.intensity = m(de.p[i], dedans && L.userData.on ? 1.9 : 0); });
    appliquerSoleil();
  }
  ambiance.tw = gsap.to(o, { t: 1, duration: CALME ? 0 : 0.9, ease: "power1.inOut", onUpdate: poser, onComplete: poser });
  poser();
}
function pointA(s) {
  var v = visite; s = Math.max(0, Math.min(v.total, s));
  for (var i = 1; i < v.cum.length; i++) if (s <= v.cum[i]) {
    var t = (s - v.cum[i - 1]) / Math.max(1e-6, v.cum[i] - v.cum[i - 1]);
    return v.pts[i - 1].clone().lerp(v.pts[i], t);
  }
  return v.pts[v.pts.length - 1].clone();
}
// Visite par arrêts : on tourne d'un quart de tour ou on se retourne ; « Pièce suivante » mène à l'arrêt suivant
function tournerVue(d) { if (!visite || mode !== "visite") return; visite.capCible += d; }
function majArret() {
  var v = visite; if (!v || !v.st) return;
  if ($("v-precedent")) $("v-precedent").disabled = v.k === 0;
  if ($("v-suivant")) {
    var fin = v.k >= v.st.length - 1, nxt = fin ? null : v.st[v.k + 1];
    $("v-suivant").textContent = fin ? "Revoir depuis le balcon" : nxt.retour ? "Retour au salon →" : "Pièce suivante →";
  }
}
var fonduEl = null;
function fonduVisite(fin) {
  if (!fonduEl) { fonduEl = document.createElement("div"); fonduEl.className = "v-fondu"; vue.appendChild(fonduEl); }
  if (CALME) { fin(); return; }
  fonduEl.style.opacity = 1;
  setTimeout(function () { fin(); setTimeout(function () { fonduEl.style.opacity = 0; }, 60); }, 330);
}
function allerArret(k) {
  var v = visite; if (!v || !v.st || mode !== "visite") return;
  k = (k + v.st.length) % v.st.length;
  var B = v.st[k]; v.k = k; majArret();
  // on marche si la pièce est proche le long du parcours ; sinon court fondu (on ne traverse jamais un mur)
  var pb = pointA(B.s), meil = null;
  for (var x = 0; x <= v.total; x += 0.1) if (pointA(x).distanceTo(pb) < 0.5 && (meil === null || Math.abs(x - v.s) < Math.abs(meil - v.s))) meil = x;
  if (meil !== null && Math.abs(meil - v.s) <= 7 && !CALME) v.marche = { but: meil };
  else fonduVisite(function () { v.marche = null; v.s = B.s; v.cap = v.capCible = B.cap; });
}
function avancer(d) { if (!visite) return; if (d > 0) allerArret(visite.k + 1); else if (d < 0) allerArret(visite.k - 1); }
function quitterVisite(sec) {
  if (!visite) return;
  if (window.visiteReelle && window.visiteReelle.ouvert()) window.visiteReelle.fermer();
  contexteVisite(false);
  visite = null;
  vue.classList.remove("en-visite");
  $("v-piece").classList.remove("visible");
  Object.keys(etage.lots).forEach(function (k) { etage.lots[k].plafond.visible = false; });
  etage.toit.visible = false; etage.plafondEtage.visible = false; ambiance(false);
  gsap.to(cutPlane, { constant: COUPE, duration: sec ? 0 : 1.0 });
  var a = axo(), dir = new THREE.Vector3(); camera.getWorldDirection(dir);
  var de = { cible: camera.position.clone().add(dir.multiplyScalar(1.2)), pos: camera.position.clone() };
  if (sec) { camera.fov = 35; camera.updateProjectionMatrix(); camera.position.copy(a.pos); controls.target.copy(a.cible); mode = "axo"; controls.enabled = true; majFantome(); return; }
  mode = "vol";
  a.fov = 35;
  voler(de, a, 1.8, function () { mode = "axo"; controls.enabled = true; majFantome(); });
}
function lisse(a) { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; }
function pasVisite(dt) {
  var v = visite; v.t += dt;
  // marche vers la pièce suivante : le long du parcours, au pas (1,2 m/s), le regard dans le sens de la marche
  if (v.marche) {
    var e = v.marche.but - v.s, pm = dt * 1.2;
    if (Math.abs(e) <= pm) { v.s = v.marche.but; v.marche = null; v.capCible = v.st[v.k].cap; v.s = v.st[v.k].s; }
    else {
      v.s += e > 0 ? pm : -pm;
      var a_ = pointA(v.s), b_ = pointA(v.s + (e > 0 ? 0.6 : -0.6));
      if (b_.distanceToSquared(a_) > 0.01) v.capCible = Math.atan2(b_.x - a_.x, b_.z - a_.z);
    }
  }
  v.cible = v.s;
  // le regard rejoint doucement la direction voulue (quart de tour, demi-tour, regard de la pièce)
  v.cap += lisse(v.capCible - v.cap) * Math.min(1, dt * (v.marche ? 4 : 3.2));
  var p = pointA(v.s);
  camera.position.copy(p);
  lampe.position.set(p.x, 2.2, p.z);
  var yaw = v.cap, pitch = -0.05;
  camera.lookAt(p.x + Math.sin(yaw) * Math.cos(pitch), EYE + Math.sin(pitch), p.z + Math.cos(yaw) * Math.cos(pitch));
  var pres = null;
  v.arrets.forEach(function (a) { if (Math.abs(a.s - v.s) < 0.9) pres = a; });
  var carte = $("v-piece");
  if (pres) {
    var su = v.surfaces[pres.nom];
    if (v.piece !== pres.nom) {
      v.piece = pres.nom;
      var mini = window.visiteReelle && window.visiteReelle.mini(v.id, pres.nom);
      carte.innerHTML = "<strong>" + pres.nom + "</strong>" + (su ? "<span>" + m2(su) + "</span>" : "") +
        (mini ? '<button type="button" class="v-piece__photo" data-photo="' + pres.nom + '"><img src="' + mini + '" alt=""><em>Voir en photo réaliste</em></button>' : "");
    }
    carte.classList.add("visible");
  } else carte.classList.remove("visible");
  $("v-avance").style.width = (100 * (v.st && v.st.length > 1 ? v.k / (v.st.length - 1) : 1)).toFixed(1) + "%";
}

/* ---------- Boucle ---------- */
var tmp = new THREE.Vector3();
function boucle() {
  var dt = Math.min(0.05, horloge.getDelta());
  if (vue.hidden) return;
  if (mode === "axo" || mode === "quartier") controls.update();
  if (mode === "visite" && visite) pasVisite(dt);
  dessiner();
  if (!etage) return;
  var w = canvas.clientWidth, h = canvas.clientHeight, voir = (mode === "axo" || mode === "vol") && etage.groupe.visible;
  Object.keys(etage.lots).forEach(function (id) {
    var L = etage.lots[id];
    tmp.copy(L.pos).project(camera);
    var ok = voir && !visite && tmp.z < 1;
    L.el.style.opacity = ok ? 1 : 0; L.el.style.pointerEvents = ok && mode === "axo" ? "auto" : "none";
    // une étiquette cachée ne doit pas rester atteignable avec Tab
    var tab = ok && mode === "axo" ? 0 : -1;
    if (L.el.tabIndex !== tab) { L.el.tabIndex = tab; L.el.setAttribute("aria-hidden", tab ? "true" : "false"); }
    L.el.style.transform = "translate(-50%, -50%) translate(" + ((tmp.x * 0.5 + 0.5) * w).toFixed(1) + "px," + ((-tmp.y * 0.5 + 0.5) * h).toFixed(1) + "px)";
  });
}

/* ---------- La résidence entière dans son quartier ----------
   Les six étages sont empilés tels que lus sur les plans (murs et baies réels, 2,80 m par niveau).
   La toiture est simplifiée. Le quartier vient d'OpenStreetMap ; l'implantation est indicative. */
var quartier = null, NIV = 2.8, nivSurvol = null, nuitMats = [], fondAvant;
function centreDe(d) {
  var b = [1e9, 1e9, -1e9, -1e9];
  Object.keys(d.lots).forEach(function (id) { var q = boundsDe(d.lots[id].zone); b = [Math.min(b[0], q[0]), Math.min(b[1], q[1]), Math.max(b[2], q[2]), Math.max(b[3], q[3])]; });
  return [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
}
function ruban(l, w, y, m, g) {
  for (var i = 0; i < l.length - 1; i++) {
    var a = l[i], b = l[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 0.2) continue;
    var o = new THREE.Mesh(new THREE.BoxGeometry(L + w * 0.5, 0.04, w), m);
    o.position.set((a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2); o.rotation.y = -Math.atan2(b[1] - a[1], b[0] - a[0]);
    o.receiveShadow = true; g.add(o);
  }
}
// Contexte en maquette blanche : nuances de gris chaud selon la nature (sol, rue, bâti, végétal), sans textures
function monochrome(groupe, aretes) {
  var gris = function (m) {
    var n = (m.name || "") + " " + (m.color ? m.color.getHexString() : "");
    var hsl = { h: 0, s: 0, l: 0.8 }; if (m.color) m.color.getHSL(hsl);
    var l = 0.62 + 0.3 * Math.min(1, hsl.l * 1.25);                     // on garde un peu des valeurs claires / sombres
    var c = new THREE.Color().setHSL(0.09, 0.08, Math.min(0.94, l));
    var mm = new THREE.MeshStandardMaterial({ color: c, roughness: 1, metalness: 0, side: m.side,
      transparent: m.transparent || !!m.alphaTest, opacity: m.opacity, alphaTest: m.alphaTest || 0, map: m.alphaTest ? m.map : null,
      polygonOffset: m.polygonOffset, polygonOffsetFactor: m.polygonOffsetFactor, polygonOffsetUnits: m.polygonOffsetUnits });
    if (m.emissive && m.emissiveIntensity !== undefined) { mm.emissive = m.emissive.clone(); mm.emissiveIntensity = m.emissiveIntensity; }
    if (m.alphaTest && m.map && m.map.image && m.map.image.width) {         // feuillage : image passée en niveaux de gris
      var src = m.map.image, cv = document.createElement("canvas"); cv.width = src.width; cv.height = src.height;
      var cx = cv.getContext("2d"); cx.filter = "grayscale(1) brightness(1.9)"; cx.drawImage(src, 0, 0);
      var t = new THREE.CanvasTexture(cv); t.wrapS = m.map.wrapS; t.wrapT = m.map.wrapT; t.colorSpace = THREE.SRGBColorSpace;
      mm.map = t; mm.color = new THREE.Color().setHSL(0.09, 0.06, 0.86);
    }
    mm.vertexColors = false;
    mm.userData = m.userData; return mm;
  };
  var cache = new Map();
  groupe.traverse(function (o) {
    if (!o.isMesh || !o.material) return;
    o.material = [].concat(o.material).map(function (m) { if (!cache.has(m)) cache.set(m, gris(m)); return cache.get(m); });
    if (o.material.length === 1) o.material = o.material[0];
    if (aretes && o.geometry && o.geometry.attributes.position.count < 400000) {
      var l = new THREE.LineSegments(new THREE.EdgesGeometry(o.geometry, 30), new THREE.LineBasicMaterial({ color: 0x8E897F, transparent: true, opacity: 0.45 }));
      l.position.copy(o.position); l.rotation.copy(o.rotation); l.scale.copy(o.scale); o.parent.add(l);
    }
  });
  // lampadaires et phares : ils s'allument toujours la nuit
  if (groupe.userData.night) groupe.userData.night = groupe.userData.night.map(function (m) { return cache.get(m) || m; });
}
function construireQuartier(q, etages, bat) {
  var g = new THREE.Group(), c = centreDe(etages[1]);
  g.position.set(-c[0], 0, -c[1]);
  var M = function (o) { return new THREE.MeshStandardMaterial(o); };
  // sol clair, rues habillées (enrobé, trottoirs, marquages, voitures, passants, arbres), voisins en blanc transparent
  // socle rectangulaire de maquette (cadrage serré autour de la résidence), tranche sombre de 2 m
  var cad = q.cadre || [c[0] - 115, c[1] - 90, c[0] + 115, c[1] + 90];
  var tranche = M({ color: 0x2A2724, roughness: 0.9 });
  var sol = new THREE.Mesh(new THREE.BoxGeometry(cad[2] - cad[0], 2, cad[3] - cad[1]), [tranche, tranche, QR.solJardins(), tranche, tranche, tranche]);
  sol.position.set((cad[0] + cad[2]) / 2, -1.32, (cad[1] + cad[3]) / 2); sol.receiveShadow = true; g.add(sol);
  var rues = QR.construireRues(q, c, etages[0].emprise); rues.position.y = -0.31; g.add(rues);
  var voisins = QR.construireVoisins(q); voisins.position.y = -0.3; g.add(voisins);
  // contexte au second plan : maquette blanche monochrome (seule la résidence garde ses vraies matières)
  monochrome(rues, false); monochrome(voisins, true);
  sol.material[2] = new THREE.MeshStandardMaterial({ color: 0xBDB8AE, roughness: 1 });
  nuitMats = rues.userData.night;
  // la résidence
  var res = new THREE.Group(), niveaux = [];
  var mVerre = M({ color: 0x9db8d2, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.45, envMapIntensity: 1.8, emissive: 0xffc27a, emissiveIntensity: 0 });
  var MR = QR.matieresResidence();
  habiller(MR.pierre, "white_sandstone_bricks_03", 2.0, 0xEDE3D0); habiller(MR.socle, "sandstone_blocks_08", 3.0, 0xD9CCB4);
  habiller(MR.ardoise, "roof_slates_03", 3.0, 0x5A5F66); if (MR.brique) habiller(MR.brique, "red_brick_03", 1.0, 0xC2584C);
  var mInt = M({ color: 0x1f262e, roughness: 0.25, metalness: 0.4, envMapIntensity: 1.2, emissive: 0xffc98a, emissiveIntensity: 0 });
  var bord = function (pt, poly) {                         // distance d'un point au contour d'un polygone
    var best = 1e9;
    for (var i = 0; i < poly.length - 1; i++) {
      var A = poly[i], B = poly[i + 1], vx = B[0] - A[0], vz = B[1] - A[1], L2 = vx * vx + vz * vz || 1e-9;
      var t = Math.max(0, Math.min(1, ((pt[0] - A[0]) * vx + (pt[1] - A[1]) * vz) / L2));
      best = Math.min(best, Math.hypot(pt[0] - A[0] - vx * t, pt[1] - A[1] - vz * t));
    }
    return best;
  };
  if (bat) {                                                              // la résidence vient de la maquette Blender
    residenceBlender(bat, res, niveaux, MR, mVerre, mInt);
    g.add(res);
    return { groupe: g, niveaux: niveaux, res: res, donnees: q, verre: mVerre, interieur: mInt, c: c };
  }
  etages.forEach(function (d, n) {
    var e = new THREE.Group(); e.position.y = n * NIV;
    // matière du niveau : socle en pierre au RDC, pierre claire aux étages, ardoise au dernier niveau (attique)
    var base = n === 0 ? MR.socle : n === etages.length - 1 ? MR.ardoise : MR.pierre;
    var mat1 = base.clone(); mat1.emissive = new THREE.Color(0xC9A96E); mat1.emissiveIntensity = 0;
    var add = function (geo, m) { var o = new THREE.Mesh(geo, m); o.castShadow = true; o.receiveShadow = true; o.userData.n = n; e.add(o); return o; };
    add(extr(d.emprise, null, -0.3, 0), MR.cordon);                       // dalle : bandeau blanc à chaque niveau
    d.murs.forEach(function (p, i) { add(extr(p, d.trous[i], 0, 2.5), mat1); });
    d.exterieurs.forEach(function (x) {
      add(extr(x.poly, null, -0.3, 0.02), MR.balcon);
      for (var i = 0; i < x.poly.length - 1; i++) {                        // garde-corps sur les bords en façade
        var A = x.poly[i], B = x.poly[i + 1], mid = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
        if (bord(mid, d.emprise) > 0.3) continue;
        var gc = QR.gardeCorps(A, B, 0.02, MR.fer); if (gc) { gc.userData.n = n; e.add(gc); }
      }
    });
    d.ouvertures.forEach(function (o) {
      if (o.type !== "baie") return;
      var b = o.b, enX = (b[2] - b[0]) >= (b[3] - b[1]), cxm = (b[0] + b[2]) / 2, czm = (b[1] + b[3]) / 2;
      add(boite(b, 2.15, 2.5), mat1);
      var v = new THREE.Mesh(boite(enX ? [b[0], czm - 0.02, b[2], czm + 0.02] : [cxm - 0.02, b[1], cxm + 0.02, b[3]], 0, 2.15), mVerre);
      e.add(v);
    });
    (d.fenetres || []).forEach(function (f) {                              // baies de façade : linteau et vitrage
      var A = f.a, B = f.b, enX = Math.abs(B[0] - A[0]) >= Math.abs(B[1] - A[1]), h = (f.ep || 0.2) / 2;
      var bb = enX ? [Math.min(A[0], B[0]), A[1] - h, Math.max(A[0], B[0]), A[1] + h] : [A[0] - h, Math.min(A[1], B[1]), A[0] + h, Math.max(A[1], B[1])];
      add(boite(bb, 2.15, 2.5), mat1);
      var cxm = (bb[0] + bb[2]) / 2, czm = (bb[1] + bb[3]) / 2;
      e.add(new THREE.Mesh(boite(enX ? [bb[0], czm - 0.02, bb[2], czm + 0.02] : [cxm - 0.02, bb[1], cxm + 0.02, bb[3]], 0, 2.15), mVerre));
    });
    // intérieur des logements vu de la rue : volume sombre derrière les baies (allumé la nuit), cloisons masquées
    (d.pieces3d || []).forEach(function (pc) {
      if (pc.nat === "ext" || !pc.poly || pc.poly.length < 4) return;
      try { var o = new THREE.Mesh(extr(pc.poly, null, 0.03, 2.47), mInt); o.userData.n = n; e.add(o); } catch (err) {}
    });
    if (n === etages.length - 1) add(extr(d.emprise, null, 2.5, 2.8), MR.toit);
    niveaux.push({ groupe: e, mat: mat1 });
    res.add(e);
  });
  g.add(res);
  return { groupe: g, niveaux: niveaux, res: res, donnees: q, verre: mVerre, interieur: mInt };
}
// Bâtiment de la maquette Blender, étage par étage (3,20 m par niveau), avec les matières de la vue quartier.
// Chaque étage garde sa propre matière de façade pour s'allumer au survol.
function residenceBlender(bat, res, niveaux, MR, mVerre, mInt) {
  var paquets = {}, mInterieur = null, mBrique = null;
  bat.updateMatrixWorld(true);
  bat.traverse(function (o) {
    if (!o.isMesh) return;
    var nom = o.material.name || "";
    if (/^(curtain|metal|brass)$/.test(nom)) return;                    // rideaux et tringles : invisibles d'aussi loin
    var geo = new THREE.BufferGeometry();
    geo.setAttribute("position", o.geometry.attributes.position.clone());
    geo.setAttribute("normal", o.geometry.attributes.normal.clone());
    if (o.geometry.index) geo.setIndex(o.geometry.index.clone());
    geo = geo.index ? geo.toNonIndexed() : geo;
    geo.applyMatrix4(o.matrixWorld);
    geo.computeBoundingBox();
    var n = Math.max(0, Math.min(5, Math.floor((geo.boundingBox.min.y + 0.1) / NIV_BLENDER)));
    uvMonde(geo);
    var cle = n + "|" + nom;
    (paquets[cle] = paquets[cle] || { n: n, nom: nom, geos: [] }).geos.push(geo);
  });
  var groupes = [];
  for (var n = 0; n < 6; n++) {
    var base = n === 0 ? MR.socle : n === 5 ? MR.ardoise : MR.pierre;
    var m1 = base.clone(); m1.emissive = new THREE.Color(0xC9A96E); m1.emissiveIntensity = 0;
    var e = new THREE.Group(); groupes.push(e); res.add(e);
    niveaux.push({ groupe: e, mat: m1 });
  }
  Object.keys(paquets).forEach(function (cle) {
    var p = paquets[cle], geo = mergeGeometries(p.geos, false), m, ombre = true;
    if (/^(Pierre de façade|Pierre socle|Ardoise)$/.test(p.nom)) m = niveaux[p.n].mat;   // peau de façade : s'allume au survol
    else if (p.nom === "Corniche") m = MR.cordon;
    else if (p.nom === "Brique") m = MR.brique || (MR.brique = new THREE.MeshStandardMaterial({ color: 0xB5524A, roughness: 0.85 }));
    else if (p.nom === "Mur (enduit)") m = mInterieur || (mInterieur = new THREE.MeshStandardMaterial({ color: 0xEDE9E1, roughness: 0.95 }));
    else if (p.nom === "glass") { m = mVerre; ombre = false; }
    else if (p.nom === "Faux plafond") { m = mInt; ombre = false; }
    else if (p.nom === "Dalle béton") m = MR.cordon;
    else if (p.nom === "Toiture") m = MR.toit;
    else if (p.nom === "Sol extérieur") m = MR.balcon;
    else if (p.nom === "Garde-corps") m = MR.fer;
    else m = mats.cadre;                                                 // menuiseries
    var o = new THREE.Mesh(geo, m); o.castShadow = ombre; o.receiveShadow = true; o.userData.n = p.n;
    groupes[p.n].add(o);
  });
}
function vueQuartier() {
  var tel = window.innerWidth < 700, d = tel ? 190 : 125;
  return { cible: new THREE.Vector3(0, 7, 0), pos: new THREE.Vector3(-d * 0.5, d * 0.62, d * 0.78), fov: 35 };
}
/* ---------- Ensoleillement réel (Le Raincy) ---------- */
// Le nord dans le repère du plan (x, z), relevé sur OpenStreetMap et recoupé avec la flèche nord des plans de vente.
var NORD = [-0.395, 0.919], EST = [-NORD[1], NORD[0]];
var SOL = { jour: 172, heure: 15, k: 1 }, ombreR = 26, sunBase = 2.3, hemiBase = 0.6, expoBase = 0.92;
function appliquerSoleil() {
  if (!sun) return;
  var p = soleil(SOL.jour, SOL.heure), alt = p.alt * Math.PI / 180, az = p.az * Math.PI / 180;
  var hx = NORD[0] * Math.cos(az) + EST[0] * Math.sin(az), hz = NORD[1] * Math.cos(az) + EST[1] * Math.sin(az);
  var a = Math.max(alt, 0.05), d = ombreR * 1.75;
  sun.position.set(hx * Math.cos(a) * d, Math.sin(a) * d, hz * Math.cos(a) * d); sun.target.position.set(0, 0, 0);
  SOL.k = Math.max(0, Math.min(1, (p.alt + 1) / 9));                  // le soleil s'éteint en passant sous l'horizon
  sun.intensity = sunBase * SOL.k;
  sun.color.setHex(0xffe7c8).lerp(new THREE.Color(0xff9a55), Math.max(0, 1 - p.alt / 18) * 0.75);   // plus chaud près de l'horizon
  hemi.intensity = hemiBase * (0.3 + 0.7 * SOL.k);
  renderer.toneMappingExposure = expoBase * (0.5 + 0.5 * SOL.k);
  if (sky && sky.material) sky.material.color.setScalar(0.25 + 0.75 * SOL.k);
  // vue quartier : ciel de jour, de crépuscule ou de nuit étoilée selon l'heure ; phares et lampadaires allumés la nuit
  var nuit = Math.max(0, Math.min(1, (3 - p.alt) / 9));
  nuitMats.forEach(function (m) { m.emissiveIntensity = 1.6 * nuit; });
  if (quartier && quartier.groupe.visible) {
    if (!quartier.enVisite) scene.background = QR.ciel(p.alt > 8 ? "jour" : p.alt > -4 ? "soir" : "nuit");
    hemi.intensity = hemiBase * (0.12 + 0.88 * SOL.k) + 0.05 * nuit;
    renderer.toneMappingExposure = expoBase * (0.5 + 0.5 * SOL.k) * (1 - 0.45 * nuit);
    if (quartier.verre) { quartier.verre.emissiveIntensity = 0.5 * nuit; quartier.verre.opacity = 0.35 + 0.3 * nuit; }
    if (quartier.interieur) quartier.interieur.emissiveIntensity = 0.85 * nuit;
  }
  var t = $("s-heure"); if (!t) return;
  t.textContent = heureTexte(SOL.heure);
  var lc = leverCoucher(SOL.jour);
  $("s-info").textContent = dateTexte(SOL.jour) + " · " + (p.alt > 0 ? "soleil à " + Math.round(p.alt) + "° au-dessus de l’horizon" : "nuit") + " · lever " + heureTexte(lc.lever) + ", coucher " + heureTexte(lc.coucher);
}
function panneauSoleil() {
  var d = document.createElement("details");          // repliable : fermé au départ sur téléphone
  d.className = "vue3d__soleil vue3d__ui"; d.id = "v-soleil"; d.open = window.innerWidth >= 760;
  d.innerHTML = '<summary><span class="etiquette">Ensoleillement</span><output id="s-heure" for="s-curseur"></output></summary>' +
    '<div class="plus-puces" role="group" aria-label="Saison"><button type="button" data-jour="355" aria-pressed="false">Hiver</button><button type="button" data-jour="80" aria-pressed="false">Mi-saison</button><button type="button" data-jour="172" aria-pressed="true">Été</button></div>' +
    '<div class="s-ligne"><button type="button" class="s-jouer" id="s-jouer" aria-label="Faire défiler la journée">▶ La journée</button>' +
    '<input type="range" id="s-curseur" min="5" max="22" step="0.25" value="15" aria-label="Heure de la journée"></div>' +
    '<small id="s-info"></small>';
  vue.insertBefore(d, vue.querySelector(".vue3d__visite"));
  var journee = null;
  function arreterJournee() { if (journee) { journee.kill(); journee = null; } $("s-jouer").textContent = "▶ La journée"; }
  $("s-curseur").addEventListener("input", function (e) { arreterJournee(); SOL.heure = +e.target.value; appliquerSoleil(); });
  // fait défiler la journée, du lever au coucher du soleil, en 16 s
  $("s-jouer").addEventListener("click", function () {
    if (journee) { arreterJournee(); return; }
    var lc = leverCoucher(SOL.jour) || {}, de = Math.max(5, Math.ceil((lc.lever || 6) * 4) / 4), a = Math.min(22, Math.floor((lc.coucher || 21) * 4) / 4);
    var o = { h: SOL.heure >= a - 0.3 || SOL.heure < de ? de : SOL.heure };
    this.textContent = "❚❚ Pause";
    journee = gsap.to(o, { h: a, duration: CALME ? 0 : 16 * (a - o.h) / (a - de), ease: "none",
      onUpdate: function () { SOL.heure = Math.round(o.h * 20) / 20; $("s-curseur").value = SOL.heure; appliquerSoleil(); },
      onComplete: arreterJournee });
  });
  d.querySelector(".plus-puces").addEventListener("click", function (e) {
    var b = e.target.closest("[data-jour]"); if (!b) return;
    SOL.jour = +b.dataset.jour;
    [].forEach.call(d.querySelectorAll("[data-jour]"), function (x) { x.setAttribute("aria-pressed", x === b ? "true" : "false"); });
    appliquerSoleil();
  });
  appliquerSoleil();
}

function reglerOmbre(r) {
  var sc = sun.shadow.camera; sc.left = -r; sc.right = r; sc.top = r; sc.bottom = -r; sc.far = r * 6; sc.updateProjectionMatrix();
  ombreR = r; appliquerSoleil();
}
export function ouvrirQuartier() {
  init();
  var premier = vue.hidden;
  if (premier) ouvreur = document.activeElement;
  vue.hidden = false; document.body.classList.add("vue3d-ouverte"); fond(true); taille();
  if (mode === "visite") quitterVisite(true);
  var avant = { cible: controls.target.clone(), pos: camera.position.clone() };
  mode = "vol";
  attente(true);
  return Promise.all([fetch("donnees/quartier.json").then(function (r) { if (!r.ok) throw new Error("quartier"); return r.json(); }), quartier ? null : chargerBatiment()].concat([0, 1, 2, 3, 4, 5].map(chargerDonnees))).then(function (r) {
    attente(false);
    if (!quartier) { quartier = construireQuartier(r[0], r.slice(2), r[1]); scene.add(quartier.groupe); }
    remettreQuartier();
    if (fantome) fantome.groupe.visible = false;
    quartier.groupe.visible = true;
    if (etage) etage.groupe.visible = false;
    vue.classList.add("en-quartier"); vue.classList.remove("en-visite");
    cutPlane.constant = 1000; sky.visible = false; reglerOmbre(130);
    if (fondAvant === undefined) fondAvant = scene.background; appliquerSoleil();
    controls.minDistance = 30; controls.maxDistance = 300; controls.maxPolarAngle = 1.45;
    // quartier : molette = zoom, clic molette (ou clic droit) = déplacer la maquette, clic gauche = tourner
    controls.enableZoom = true; controls.zoomSpeed = 1.1; controls.enablePan = true; controls.screenSpacePanning = false; controls.panSpeed = 1.2;
    controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.PAN };
    controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
    camera.near = 1; camera.far = 1600; camera.updateProjectionMatrix();
    $("v-titre").textContent = "La résidence dans son quartier";
    panneauQuartier();
    var v = vueQuartier();
    if (premier) {
      avant = { cible: v.cible.clone(), pos: new THREE.Vector3(-260, 230, 330) };
      gsap.fromTo(vue, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.7 });
      gsap.fromTo(".vue3d__ui", { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.5, delay: CALME ? 0 : 1.2, onComplete: focusVue });
    }
    voler(avant, v, premier ? 2.6 : 1.8, function () { mode = "quartier"; controls.enabled = true; });
    if (!premier) focusVue();
  }).catch(function () { echec("axo"); });
}
function quitterQuartier() {
  if (quartier) quartier.groupe.visible = false;
  vue.classList.remove("en-quartier");
  if (fondAvant !== undefined) { scene.background = fondAvant; fondAvant = undefined; }
  cutPlane.constant = COUPE; reglerOmbre(26);
  appliquerSoleil();
  controls.minDistance = 9; controls.maxDistance = 110; controls.maxPolarAngle = 1.32;
  controls.enableZoom = false; controls.enablePan = false;
  controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
  controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
  camera.near = 0.05; camera.far = 500; camera.updateProjectionMatrix();
  setTimeout(majFantome, 0);
}
function allerEtage(n) {
  if (mode !== "quartier") return;
  mode = "vol"; controls.enabled = false;
  var de = { cible: controls.target.clone(), pos: camera.position.clone() };
  attente(true);
  montrer(n).then(function () {
    attente(false);
    quitterQuartier();
    etage.groupe.visible = true;
    voler(de, axo(), 2.0, function () { mode = "axo"; controls.enabled = true; });
    focusVue();
  }).catch(function () { echec("quartier"); });
}
function nivSous(e) {
  if (!quartier) return null;
  var r = canvas.getBoundingClientRect();
  pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  var h = raycaster.intersectObjects(quartier.res.children, true);
  for (var i = 0; i < h.length; i++) if (h[i].object.userData.n !== undefined) return h[i].object.userData.n;
  return null;
}
function marquerNiv(n) {
  if (n === nivSurvol || !quartier) return;
  nivSurvol = n; canvas.style.cursor = n === null ? "" : "pointer";
  quartier.niveaux.forEach(function (v, i) { v.mat.emissiveIntensity = i === n ? 0.55 : 0; });
  [].forEach.call(document.querySelectorAll("[data-niv]"), function (b) { b.classList.toggle("survol", +b.dataset.niv === n); });
}
function panneauQuartier() {
  var q = quartier.donnees, h = '<p class="etiquette">8 bis–10 boulevard du Midi · Le Raincy</p><h3>Choisissez un étage</h3><div class="p-liste">';
  for (var n = 5; n >= 0; n--) {
    var nb = (window.LOTS || []).filter(function (l) { return l.etage === n && !l.fusion; }), di = nb.filter(function (l) { return l.statut === "Disponible"; }).length;
    h += '<button type="button" class="p-lot p-lot--niv" data-niv="' + n + '"><span class="p-lot__type">' + (n === 0 ? "RDC" : n === 1 ? "1er" : n + "e") + "</span><span>" + nb.length + " logement" + (nb.length > 1 ? "s" : "") + '</span><span class="p-lot__st">' + di + " disponible" + (di > 1 ? "s" : "") + "</span></button>";
  }
  h += '</div><p class="etiquette" style="margin-top:18px">À pied</p><ul class="p-lieux">';
  var vus = {}, n2 = 0;
  q.lieux.forEach(function (l) {
    var cat = l.t === "gare" || l.t === "station" ? "Gare" : /school|college|kindergarten/.test(l.t) ? "École" : l.t === "supermarket" ? "Supermarché" : l.t === "bakery" ? "Boulangerie" : l.t === "pharmacy" ? "Pharmacie" : l.t === "marketplace" ? "Marché" : null;
    if (!cat || vus[cat] || n2 >= 6) return;
    vus[cat] = 1; n2++;
    h += "<li><span>" + cat + " · " + l.n + "</span><strong>" + l.min + " min</strong></li>";
  });
  h += '</ul><p class="p-note">Quartier : © les contributeurs d’OpenStreetMap. Implantation et toiture indicatives.</p>';
  $("v-panneau").innerHTML = h;
  [].forEach.call($("v-panneau").querySelectorAll("[data-niv]"), function (b) {
    b.addEventListener("click", function () { allerEtage(+b.dataset.niv); });
    b.addEventListener("mouseenter", function () { marquerNiv(+b.dataset.niv); });
    b.addEventListener("mouseleave", function () { marquerNiv(null); });
  });
}

document.addEventListener("lots:maj", function () {
  if (vue.hidden) return;
  if (mode === "quartier" && quartier) panneauQuartier();
  else if (etage && mode === "axo") { if (choisi) choisir(choisi); else panneauEtage(); }
});

/* ---------- Boutons ---------- */
$("v-retour").addEventListener("click", retourFacade);
$("v-quartier").addEventListener("click", function () { ouvrirQuartier(); });
$("v-quitter").addEventListener("click", function () { quitterVisite(); var b = $("p-visiter") || $("v-retour"); if (b) b.focus(); });
$("v-gauche").addEventListener("click", function () { tournerVue(Math.PI / 2); });
$("v-droite").addEventListener("click", function () { tournerVue(-Math.PI / 2); });
$("v-retourner").addEventListener("click", function () { tournerVue(Math.PI); });
$("v-suivant").addEventListener("click", function () { if (visite) allerArret(visite.k + 1); });
$("v-precedent").addEventListener("click", function () { if (visite) allerArret(visite.k - 1); });
// Photo réaliste de la pièce où l'on se trouve ; en passant à la photo suivante, la visite 3D suit derrière
function ouvrirPhoto(piece) {
  if (!visite || !window.visiteReelle) return;
  var v = visite;
  if (!piece) { var cur = v.st && v.st[v.k]; piece = cur && window.visiteReelle.aPhoto(v.id, cur.nom) ? cur.nom : ""; if (!piece) { var a0 = null; v.arrets.forEach(function (a) { if (a.s <= v.s + 0.9 && window.visiteReelle.aPhoto(v.id, a.nom)) a0 = a; }); piece = a0 ? a0.nom : ""; } }
  v.marche = null;
  window.visiteReelle.ouvrir(v.id, piece, {
    allerA: function (nom) {
      if (!visite) return;
      var a = visite.arrets.filter(function (x) { return x.nom === nom; })[0];
      if (!a) return;
      var k = (visite.st || []).findIndex(function (x) { return x.nom === nom && !x.retour; });
      if (k >= 0) { visite.k = k; visite.marche = null; visite.s = visite.st[k].s; visite.cap = visite.capCible = visite.st[k].cap; majArret(); }
    },
    ferme: function () { var b = $("v-photo"); if (b && !b.hidden) b.focus(); }
  });
}
if ($("v-photo")) $("v-photo").addEventListener("click", function () { ouvrirPhoto(null); });
$("v-piece").addEventListener("click", function (e) { var b = e.target.closest("[data-photo]"); if (b) ouvrirPhoto(b.dataset.photo); });
NOMS.forEach(function (nom, n) {
  var b = document.createElement("button");
  b.type = "button"; b.dataset.n = n; b.textContent = n === 0 ? "RDC" : n === 1 ? "1er" : n + "e";
  b.addEventListener("click", function () { changerEtage(n); });
  $("v-etages").insertBefore(b, $("v-etages").firstChild);
});
// Test de fonctionnement : ouvre un étage, puis choisit et visite chaque logement (sans animation longue)
function testerEtage(n) {
  var attendre = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var jusqua = function (f, max) { var t0 = Date.now(); return new Promise(function (r) { (function v() { if (f() || Date.now() - t0 > max) r(f()); else setTimeout(v, 60); })(); }); };
  var res = [];
  return ouvrir(n).then(function () { return jusqua(function () { return mode === "axo"; }, 25000); }).then(function (ok) {
    if (!ok) return [{ etage: n, erreur: "la vue d'ensemble ne s'ouvre pas" }];
    var ids = Object.keys(etage.lots), p = Promise.resolve();
    ids.forEach(function (id) {
      p = p.then(function () {
        choisir(id);
        var r = { lot: id, fiche: /Lot /.test($("v-panneau").textContent), route: !!etage.lots[id].donnees.route };
        if (!r.route) { res.push(r); return; }
        entrerVisite.test = true; entrerVisite(id); entrerVisite.test = false;
        return jusqua(function () { return mode === "visite"; }, 25000).then(function (v) {
          r.visite = !!v;
          if (!v) { res.push(r); return; }
          visite.lecture = false; visite.cible = visite.total; visite.s = visite.total * 0.5;
          return attendre(250).then(function () {
            r.longueur = +visite.total.toFixed(1); r.arrets = visite.arrets.length;
            r.camera = isFinite(camera.position.x) && Math.abs(camera.position.y - EYE) < 0.01;
            quitterVisite(true);
            r.retour = mode === "axo";
            res.push(r);
          });
        });
      });
    });
    return p.then(function () { return res; });
  });
}
window.__leane = { cam: function (x, y, z) { camera.position.set(x, y, z); controls.update(); }, aplats: function (o) { if (etage) Object.keys(etage.lots).forEach(function (k) { var A = etage.lots[k].aplat; if (A) { gsap.killTweensOf(A.material); A.material.opacity = o; A.userData.vise = o; } }); }, tester: testerEtage, ouvrir: ouvrir, quartier: ouvrirQuartier, allerEtage: allerEtage, etat: function () { return { mode: mode, etage: etage && etage.n, choisi: choisi, visite: visite && { s: visite.s, total: visite.total, k: visite.k, arret: visite.st && visite.st[visite.k] && visite.st[visite.k].nom, arrets: visite.st && visite.st.map(function (x) { return x.nom; }), marche: !!visite.marche, cap: +visite.cap.toFixed(2), capCible: +visite.capCible.toFixed(2) } }; }, choisir: choisir, visiter: entrerVisite, dbg: function () { var v = visite; if (!v) return null; return { s: v.s, cap: v.cap, lacet: v.lacet, pos: [camera.position.x + etage.cx, camera.position.z + etage.cz], arrets: v.arrets.map(function (a) { return [a.nom, +a.s.toFixed(2), a.regard ? [+(a.regard.x + etage.cx).toFixed(2), +(a.regard.z + etage.cz).toFixed(2)] : null]; }) }; }, viser: function (nx, ny) { var r = new THREE.Raycaster(); r.setFromCamera(new THREE.Vector2(nx, ny), camera); var h = r.intersectObjects(scene.children, true).filter(function (i) { return i.object.visible; }).slice(0, 4); return h.map(function (i) { var m = [].concat(i.object.material)[0]; return [i.object.name, m && m.name, +i.distance.toFixed(2)]; }); }, regarder: function (x, z) { if (!visite) return; var p = camera.position; visite.cap = visite.capCible = Math.atan2(x - etage.cx - p.x, z - etage.cz - p.z); visite.lacet = 0; visite.libre = 999; }, fond: function () { return { fond: !!scene.background, k: +fonduK.k.toFixed(2), quartier: !!(quartier && quartier.groupe.visible), ciel: sky.visible, opaCiel: sky.material.opacity }; }, quitter: function () { quitterVisite(); }, sauter: function (x) { if (visite) { visite.s = visite.cible = x; visite.lecture = false; } } };
