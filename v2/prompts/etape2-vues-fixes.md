# Étape 2 : vues fixes réalistes (11/12/2026)

On abandonne le 360° : une image IA de 4K étalée sur 360° ne donne qu'environ 1 200 px à l'écran (flou) et l'IA ne respecte pas parfaitement la projection.
On passe à des photos 16:9 en 4K (5 504 × 3 072, ramenées à 3 840 × 2 144 sur le site).

Méthode, pour chaque vue :
1. cadrage tiré de la maquette 3D (`?3d`, puis `window.exporterVue(de, vers, fov, 2560, 1440)` ; appareil à 1,45 m, visée horizontale) → `vues/base/<piece>.jpg` ;
2. Nano Banana Pro (ElevenLabs), 16:9, 4K, deux images en entrée : le cadrage 3D (géométrie) puis `axo/ia.jpg` (matières) ;
3. prompt commun : « photographie d'intérieur réaliste, Sony A7R V, 24 mm à décentrement, f/8, verticales droites ; garder caméra, murs, ouvertures et mobilier ; matières de l'image 2 ; lumière de fin d'après-midi ; pas de texte » + mise en scène propre à la pièce.

| Vue | Mise en scène | Coût |
|---|---|---|
| Séjour 1 (vers la baie) | femme qui lit sur le canapé | 1 364 crédits ≈ 0,22 $ |
| Séjour 2 (vers la cuisine) | homme qui fait un café | ≈ 0,22 $ |
| Cuisine | le même homme | ≈ 0,22 $ |
| Chambres 1, 2, 3 | personne | 3 × 0,22 $ |
| Salle de bains | personne | ≈ 0,22 $ |
| Terrasse 1 | la femme arrose un olivier ; dalle flottante de la maquette retirée | ≈ 0,22 $ |
| Terrasse 2 | personne | ≈ 0,22 $ |

Le tableau suspendu au milieu du séjour (erreur de la maquette Blender) est masqué dans `axo.js` (`masquerErreurs`).
Les terrasses ont un arrière-plan générique : à refaire avec les photos du quartier.
Prompts complets : flux ElevenLabs « Résidence Léane · A 306 · axonométrie et 360° ».

## Reprises (même jour, ≈ 0,66 $)
Chambre 1 (lit recadré et tourné), cuisine (fenêtre inventée) et salle de bains (fenêtre inventée dans la douche) s'écartaient de la maquette : refaites avec un prompt qui commence par « Edit image 1; do not create a new composition », décrit la position de chaque mur, meuble et ouverture, et interdit toute nouvelle ouverture. Les 3 reprises se superposent au cadrage 3D.
Coût total de la séance : ≈ 3,10 $.

## Étape 3 : vues panoramiques qu'on fait glisser (14/12/2026)
Bases 3D en projection cylindrique 21:9, 140° (`window.exporterCyl(de, vers, 140, 3360, 1440)` avec `?3d`) → `vues/base/pano-<piece>.jpg`, mêmes points de vue que l'étape 2.
Nano Banana Pro, 21:9, 4K (6 336 × 2 688, ramené à 4 200 × 1 782) ; prompt « Edit image 1 » + disposition stricte de gauche à droite.
Le prix a augmenté : 2 727 crédits ≈ 0,45 $ par image (2K coûte presque autant). Budget validé ≈ 2,30 $ → 5 vues faites : séjour 1 et 2, cuisine, chambres 1 et 2 (≈ 2,25 $). Les 5 suivent la maquette.
Restent en 16:9 : chambre 3, salle de bains, terrasses 1 et 2 (≈ 1,80 $ pour les passer en panorama ; prompts et bases déjà prêts dans le flux).
Visionneuse : on fait glisser l'image à gauche et à droite, dérive lente automatique, flèches et points pour changer de vue.
