/* Arrivée depuis la version 2 (photos du A 306) : ../?depuis=v2#carte ouvre le plan du quartier,
   ../?depuis=v2#quartier3d ouvre la résidence dans son quartier en 3D. Fermer ramène à la version 2. */
(function () {
  var depuisV2 = new URLSearchParams(location.search).get("depuis") === "v2";
  var h = location.hash;
  if (h !== "#carte" && h !== "#quartier3d") return;
  var $ = function (id) { return document.getElementById(id); };
  function revenir(ev) {
    if (!depuisV2) return;
    if (ev) { ev.preventDefault(); ev.stopImmediatePropagation(); }
    if (document.referrer.indexOf(location.origin) === 0 && history.length > 1) history.back(); else location.href = "v2/";
  }
  if (h === "#carte") {
    var b = document.querySelector("[data-ouvrir-carte]");
    var ouvrir = function () { if (b) b.click(); };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", ouvrir); else ouvrir();
    if (depuisV2) $("carte-fermer").addEventListener("click", revenir, true);
  } else {
    var essais = 0;
    (function attendre() {
      if (window.__leane && window.gsap && document.readyState === "complete") {
        // petit délai : l'accueil de la version 1 finit de s'installer, sinon il recache les boutons de la vue 3D
        setTimeout(function () {
          Promise.resolve(window.__leane.quartier()).then(function () {
            setTimeout(function () { var t = document.querySelector(".vue3d__tete"); if (t && getComputedStyle(t).visibility === "hidden") window.gsap.to(".vue3d__ui", { autoAlpha: 1, y: 0, duration: 0.4 }); }, 2500);
          });
        }, 800);
        return;
      }
      if (++essais < 200) setTimeout(attendre, 100);
    })();
    if (depuisV2) {
      var r = $("v-retour");
      r.textContent = "← Photos A 306"; r.setAttribute("aria-label", "Retour aux photos du logement A 306");
      r.addEventListener("click", revenir, true);
    }
  }
})();
