/* Course du soleil (formules de la NOAA, précision de l'ordre du degré).
   Lieu : Le Raincy (résidence Léane). Heure légale française, heure d'été comprise. */

export var LIEU = { nom: "Le Raincy", lat: 48.8909, lon: 2.5141 };
var RAD = Math.PI / 180;

// Heure d'été : du dernier dimanche de mars au dernier dimanche d'octobre (approché)
function decalage(jour) { return jour >= 87 && jour < 301 ? 2 : 1; }

// Position du soleil pour un jour de l'année (1 à 365) et une heure légale (décimale)
export function soleil(jour, heure, lieu) {
  lieu = lieu || LIEU;
  var g = 2 * Math.PI / 365 * (jour - 1 + (heure - 12) / 24);
  var eqt = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  var decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  var tst = heure * 60 + eqt + 4 * lieu.lon - 60 * decalage(jour);
  var ha = (tst / 4 - 180) * RAD, phi = lieu.lat * RAD;
  var cz = Math.sin(phi) * Math.sin(decl) + Math.cos(phi) * Math.cos(decl) * Math.cos(ha);
  var alt = Math.asin(Math.max(-1, Math.min(1, cz)));
  var az = Math.atan2(Math.sin(ha), Math.cos(ha) * Math.sin(phi) - Math.tan(decl) * Math.cos(phi)) + Math.PI;
  return { alt: alt / RAD, az: az / RAD };   // degrés ; azimut compté depuis le nord, sens horaire
}

// Heures de lever et de coucher (recherche simple, à la minute près)
export function leverCoucher(jour, lieu) {
  var lever = null, coucher = null, prev = soleil(jour, 0, lieu).alt;
  for (var m = 1; m <= 24 * 60; m++) {
    var a = soleil(jour, m / 60, lieu).alt;
    if (prev < -0.83 && a >= -0.83 && lever === null) lever = m / 60;
    if (prev >= -0.83 && a < -0.83) coucher = m / 60;
    prev = a;
  }
  return { lever: lever, coucher: coucher };
}

export function heureTexte(h) {
  var t = Math.round(h * 60), hh = Math.floor(t / 60) % 24, mm = t % 60;
  return hh + " h " + (mm < 10 ? "0" : "") + mm;
}

var MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
export function dateTexte(jour) {
  var d = new Date(2027, 0, jour);
  return d.getDate() + (d.getDate() === 1 ? "er " : " ") + MOIS[d.getMonth()];
}
