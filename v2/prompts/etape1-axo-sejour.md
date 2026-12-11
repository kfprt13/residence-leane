# Étape 1 : axonométrie et séjour 360° (11/12/2026)

Modèle : Nano Banana Pro (gemini-3-pro-image) via ElevenLabs, flux « Résidence Léane · A 306 · axonométrie et 360° ».

| Image | Entrées | Format | Coût |
|---|---|---|---|
| `axo/ia.jpg` | `axo/base.jpg` (maquette 3D, coupe à 1 m) | 16:9, 4K (5504 × 3072) | 1 136 crédits ≈ 0,19 $ |
| `pano/piece-principale.jpg` | `pano/base/piece-principale.jpg` + l’axo IA (matières) | 21:9, 4K, remis en 2:1 (4096 × 2048) | 1 364 crédits ≈ 0,22 $ |

Contrôles faits :
- axo : superposition à 50 % avec la base, les murs, ouvertures et terrasses tombent juste ; contours cliquables repris tels quels (`axo/pieces.json`) ;
- séjour : murs, baies, portes et cuisine aux mêmes places que la base ; mobilier légèrement replacé (aménagement indicatif) ; raccord gauche/droite corrigé par un fondu de teinte.

Les prompts complets sont dans le flux ElevenLabs (nœuds « Axonométrie A306 réaliste » et « Séjour 360° réaliste ») ; les matières suivent `cahier-matieres.md`.
