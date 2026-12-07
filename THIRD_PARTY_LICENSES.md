# Composants tiers

Guitar Lab est publié sous **AGPL-3.0-or-later** (voir `LICENSE`). Il embarque ou utilise les composants suivants, qui gardent leur propre licence. Cette liste est faite à la main : en cas de doute, la licence fournie avec chaque composant fait foi.

## Rendu, lecture et son

| Composant | Rôle | Licence |
|---|---|---|
| [alphaTab](https://alphatab.net) (`@coderline/alphatab`) | Rendu de la partition, lecture, synthétiseur | MPL-2.0 |
| Bravura (Steinberg Media Technologies GmbH) | Police de notation musicale (SMuFL) | SIL OFL 1.1 — `apps/desktop/public/font/Bravura-OFL.txt` |
| Atkinson Hyperlegible Next (Braille Institute) | Police de l'interface | SIL OFL 1.1 — `apps/desktop/public/font/AtkinsonHyperlegibleNext-OFL.txt` |
| SONiVOX GM (Sonic Network Inc.) | Banque de sons de base | Apache-2.0 — `apps/desktop/public/soundfont/LICENSE` |
| GeneralUser GS 2.0.3 (S. Christian Collins) | Instruments réalistes et kits de batterie | Licence propre, usage libre y compris commercial — `apps/desktop/public/soundfont/generaluser/LICENSE.txt` |

À noter pour GeneralUser GS : l'auteur indique que la provenance de certains échantillons ne peut pas être garantie à 100 %. Lisez sa licence avant toute redistribution commerciale.

## Bibliothèques JavaScript

| Composant | Licence |
|---|---|
| React, React DOM, zustand, immer | MIT |
| `@tauri-apps/api`, `@tauri-apps/plugin-dialog`, `@tauri-apps/plugin-fs` | MIT ou Apache-2.0 |
| `@breezystack/lamejs` (export MP3) | LGPL-3.0 — la LGPL v3 est compatible avec l'AGPL v3 ; le code de cette bibliothèque reste modifiable et remplaçable |

## Application de bureau (Rust, Tauri 2)

Les dépendances Rust de l'application Windows sont sous licences permissives (MIT, Apache-2.0, BSD, Zlib, Unlicense, Unicode-3.0) ou MPL-2.0 (5 paquets). Aucune dépendance GPL ou AGPL n'est liée à l'exécutable. La liste exacte se génère avec `cargo metadata` dans `apps/desktop/src-tauri`.

## Mettre à jour cette liste

À chaque nouvelle dépendance, vérifier sa licence et l'ajouter ici. Les licences « source disponible » (BSL, SSPL, etc.) ou incompatibles avec l'AGPL ne doivent pas être ajoutées.
