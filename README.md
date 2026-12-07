# Guitar Lab

Éditeur de tablatures et de partitions pour guitaristes, bassistes et musiciens professionnels. Il a l'ambition de Guitar Pro avec une saisie plus rapide, un format ouvert et une version web.

- **Desktop** : Tauri 2 (Rust), sous Windows, macOS et Linux.
- **Web** : la même interface tourne dans le navigateur.
- **Rendu et lecture** : [alphaTab](https://alphatab.net) (MPL-2.0), police Bravura, SoundFont SONiVOX, instruments réalistes GeneralUser GS (S. Christian Collins, licence dans `apps/desktop/public/soundfont/generaluser/`).
- **Effets maison** : ampli et réverbération par piste, calculés dans le synthétiseur d'alphaTab (voir « Son » plus bas).
- **Police de l'interface** : Atkinson Hyperlegible Next (SIL OFL, licence dans `apps/desktop/public/font/`).

## Démarrer

```bash
npm install
npm run dev          # version web sur http://localhost:1420
npm run tauri dev    # application desktop (Rust + prérequis Tauri requis)
npm run tauri build  # installeurs desktop
```

**Installeurs** : poussez un tag (`git tag v0.1.0 && git push --tags`) ou lancez le workflow « Release » dans l'onglet Actions. GitHub construit alors les installeurs Windows (`-setup.exe`), macOS et Linux, et les dépose dans une release en brouillon.

Prérequis desktop : [Rust](https://rustup.rs) et les [dépendances système de Tauri](https://v2.tauri.app/start/prerequisites/) (WebKitGTK sous Linux, WebView2 sous Windows, Xcode CLT sous macOS).

## Vérifier

```bash
npm test             # tests TypeScript (cœur, passerelle alphaTab, features)
npm run typecheck    # vérification des types de tout le monorepo
npm run test:rust    # tests du backend Rust
npm run docs:features  # régénère docs/FEATURES.md depuis le registre
```

Les scripts de `apps/desktop/e2e` se lancent avec Node et Playwright contre `npm run dev` (Chrome requis).

## Ce qui marche aujourd'hui

Tout le MVP du cahier des charges est terminé (31 fonctionnalités faites sur 31 ; sur les 108 prévues : 43 faites, 29 partielles — voir docs/FEATURES.md) :

- **Saisie à la souris.** Cliquez sur une corde de la grande tablature : un sélecteur propose les frettes 0 à 24 (avec le nom de la note), les durées, silence et note étouffée. Le curseur avance tout seul pour enchaîner une mélodie.
- **Saisie au clavier sans souris.** Chiffres = frette (deux chiffres rapides = 10 à 36), flèches = temps et cordes, `=`/`-` = durée. Les techniques ont des lettres (`h` hammer, `s` slide, `b` bend, `v` vibrato, `p` palm mute, `x` étouffée…).
- **Barre d'outils claire** : durées nommées (ronde, blanche, noire…), techniques en toutes lettres, signature rythmique et tempo modifiables directement. Guide de démarrage au premier lancement (F1 pour le rouvrir).
- **Tablature et partition liées**, multi-pistes, 4 voix, accordages de 4 à 10 cordes, capo, transposition qui change de corde au besoin.
- **Mesures** : signature, armure, tempo, reprises, fins alternatives, sections, anacrouse, remplissage automatique par des silences.
- **Édition** : copier/couper/coller sur plusieurs mesures, annulation illimitée.
- **Lecture** : SoundFont, curseur, mixeur (volume, pan, solo, muet), métronome, décompte, vitesse de 25 à 200 %, boucle avec accélération progressive (+5 % par tour), manche virtuel.
- **Formats** : natif `.glab` (JSON ouvert). Import Guitar Pro 3 à 8, MusicXML, MIDI et tab texte ; export `.gp`, MIDI, tab texte et PDF.
- **Interface** : thèmes clair, sombre et scène, raccourcis configurables (avec un préréglage Guitar Pro), palette de commandes `Ctrl+K`, accordeur au micro, saisie MIDI, sauvegarde automatique.

### Direction artistique « Atelier » (v0.6.0)

L'interface reprend les matériaux d'une guitare plutôt que les codes d'un logiciel de partition :

- **Braise** (thème sombre par défaut) : charbon chaud et crème, comme la face avant d'un ampli. **Crème** (thème clair) : papier chaud, encre brune. **Scène** : noir et blanc, gros caractères.
- **Vermillon** = édition : curseur, sélection ; un outil actif s'allume d'un point vermillon, comme le voyant d'un ampli (pas de tuile teintée). **Crème** = lecture : bouton Lecture, tête de lecture, notes jouées, boucle et métronome actifs. On voit d'un coup d'œil si l'on écrit ou si ça joue.
- Chaque piste montre ses cordes en filets (6 pour une guitare, 4 pour une basse) ; seule la piste active déplie ses réglages (son, ampli, réverbération).
- Durées dessinées avec la police de gravure Bravura, icônes au trait, raccourcis lisibles (`Ctrl+↑` plutôt que `Ctrl+ArrowUp`).
- Ergonomie : cibles de 32 px et plus pour les gestes fréquents, contraste WCAG AA vérifié par axe dans les trois thèmes, focus clavier toujours visible, focus sur le premier champ à l'ouverture d'une fenêtre, animations coupées si le système le demande.

### Depuis la v0.3 (version actuelle : 0.6.5)

**Écriture**
- Sélecteur de cases compact (une barre sous la portée), ouvert au clic, au double-clic ou jamais.
- Sélection à la souris en glissant, duplication d'une mesure (`Ctrl+D`), déplacement des mesures par glisser-déposer (poignée ⠿) ou `Alt+Maj+←/→`.
- Clic droit → « Insérer une note après » (`Maj+I`) : un temps vide s'ouvre au milieu d'une mélodie sans tout réécrire.
- Écran partagé (Affichage, Ctrl+\ ou Ctrl+Maj+D) : deux pistes côte à côte, comme le « Split Editor » de VS Code ; chaque volet est modifiable, ils défilent ensemble (ou séparément), la mesure jouée est surlignée dans le volet droit.
- Le bouton + au début de chaque mesure ajoute une mesure vide après ou avant cette mesure (utile pour en mettre une avant la première), dans toutes les pistes (tout le morceau se décale) ou dans la piste affichée seulement (les autres pistes ne bougent pas et reçoivent une mesure vide à la fin). Aussi au clic droit. Ctrl+Z annule.
- Le bouton − propose les mêmes choix pour supprimer une mesure : dans toutes les pistes (tout le morceau recule), ou dans la piste affichée seulement (seule cette piste recule ; une dernière mesure vide partout est retirée).
- Bibliothèque d'accords (`C`) : 18 types, positions calculées pour l'accordage et le capo.
- Bends et slides réglables finement (bend, relâché, pré-bend… au quart de ton près), joués exactement comme écrits.
- D.C., D.S., Coda, Fine : affichés et respectés à la lecture.
- Mesures complétées automatiquement par des silences, et remplissage affiché en temps (« 3½ / 4 temps »).
- Numéro au-dessus de chaque mesure.

**Lecture**
- Une mesure plus longue que sa signature (5 temps dans une mesure 4/4) est jouée en entier : toutes les pistes attendent sa fin, la signature affichée ne change pas, l'export MIDI et l'export audio suivent. Elle est entourée de pointillés (masquable dans Affichage) ; clic droit pour la passer en 5/4 ou reporter le surplus dans la mesure suivante.
- ▶ part de la note sélectionnée ; un clic sur une note pendant la lecture y saute sans couper la musique.
- Mixeur fiable : une piste remise après un muet, un solo ou un volume à 0 rejoue bien.
- Plus de gel sur les morceaux longs.

**Fichiers**
- Import MIDI (`.mid`, `.midi`, `.kar`) : une piste par instrument, accords placés sur les cordes avec une main compacte, triolets reconnus, jeu enregistré calé sur la grille, tempo, signatures, armures et repères ; guitare 7 ou 8 cordes et basse 5 cordes choisies si la tessiture le demande ; claviers et vents en partition seule.
- « Mes morceaux » (`Ctrl+Maj+O`) : bibliothèque personnelle, favoris, récents, sauvegarde automatique.
- Export audio WAV ou MP3 (`Ctrl+Maj+E`) avec le mixage, les amplis et la réverbération de chaque piste.

**Assembler deux morceaux**
- Fichier → Assembler avec un autre morceau (depuis Mes morceaux ou un fichier Guitar Pro, .glab…) : l'un puis l'autre, l'autre puis l'un, les deux en même temps (à partir d'une mesure), ou bloc par bloc comme un rebase interactif (blocs par sections ou par 4 / 8 mesures : garder, retirer, réordonner, dupliquer, jouer en même temps que le bloc d'avant).
- Pistes : à part (par défaut), tout dans les pistes du morceau ouvert ou de l'autre, ou piste par piste (garder, verser dans une autre, ne pas reprendre).
- Différences gérées : accordages (les notes changent de corde pour garder leur hauteur), tempos (changement de tempo au début de chaque partie), sections au début de chaque partie, renvois D.C./D.S. retirés, collisions (autre voix, garder ou remplacer) ; résumé avant d'assembler, Ctrl+Z, ou résultat dans un nouveau morceau.

**Transcription**
- Outils → Transcrire un enregistrement : une mélodie jouée au micro (décompte et métronome au tempo du morceau) ou un fichier audio (WAV, MP3…) devient une tablature. Une note à la fois : hauteur (YIN), attaques (y compris hammer-on et slides), tempo estimé, calage en croches ou doubles croches, liaisons, et choix des cordes selon la position de la main. Les accords ne sont pas encore reconnus.

**Travailler à plusieurs (sans serveur)**
- Commentaires sur les mesures (clic droit → Commenter la mesure) avec réponses et résolution ; bulle 💬 au-dessus de la mesure ; ils suivent la mesure quand on la déplace et voyagent dans le fichier .glab.
- Fichier → Partager : envoyer le fichier, récupérer les commentaires d'une copie reçue (fusion sans doublons), MP3, tablature texte à coller.
- Fichier → Historique des versions : une version à chaque enregistrement et toutes les 5 minutes de travail, versions nommées, restauration (l'état actuel est gardé avant), ouverture d'une copie.
- Pas encore : lien d'écoute en ligne et co-édition en direct (il faut un serveur).

**Aide**
- Aide → Diagnostic du son : rapport à copier quand le son ne sort pas.

## Son

- **Instruments réalistes** : guitares, basses et batterie GeneralUser GS chargées à la demande (Outils → Instruments réalistes), sons de base SONiVOX sinon ; un garde-fou revient aux sons de base si la lecture reste muette.
- **Synthés, claviers et kits de batterie** : type de piste « Synthé » (leads, nappes, polysynth, effets), basses synthé, pianos électriques et orgues ; la batterie choisit son kit dans « Son » (Standard, Room, Power, Électronique, 808/909, Dance, Jazz, Balais). Sons GeneralUser GS chargés seulement si une piste les utilise (environ 4 Mo en tout).
- **Ampli par piste** (panneau Pistes → Ampli) : Clean, Crunch, Lead, Métal, avec bouton Gain. Préampli égalisé, saturation suréchantillonnée ×4, noise gate, tone stack, baffle simulé ; volume égalisé d'un ampli à l'autre. Avec un ampli, partir du son « Électrique clean ».
- **Réverbération** : salle choisie en bas de l'écran (Pièce, Studio, Salle, Grande salle — ballade 80s, Cathédrale) et quantité générale ; chaque piste règle sa part (panneau Pistes → Réverb). Réseau de 8 lignes à retard avec pré-délai et premières réflexions ; la queue s'éteint en entier à la fin des exports.
- **Comment c'est fait** : le synthétiseur d'alphaTab mélange toutes les notes dans un seul tampon. `apps/desktop/vite/alphatabPatch.ts` le modifie au build pour rendre chaque piste dans son propre bus (moteur dans `vite/glReverb.js`) ; chaque remplacement vérifie le code d'origine, donc une mise à jour d'alphaTab incompatible fait échouer le build au lieu de couper les effets en silence. Réglages côté application : `apps/desktop/src/audio/synthReverb.ts`.

Les features V1 et V2 sont en place sous forme de modules squelettes, avec leurs interfaces et la liste de ce qui reste à faire. L'état détaillé de chaque feature est dans **[docs/FEATURES.md](docs/FEATURES.md)**, ou dans l'app sous Aide → Feuille de route.

## Structure

```
packages/core             Modèle, édition, historique, formats (glab, alphaTex, ASCII, MIDI), raccourcis
packages/alphatab-bridge  Song ⇄ alphaTab : rendu, import GP/MusicXML, export .gp
packages/features         Registre des 107 features + modules V1/V2 (accordeur, MIDI, squelettes…)
apps/desktop              Interface React + Vite ; src-tauri = backend Rust (audio, VST, MIDI, synchro)
apps/desktop/vite         Patch d'alphaTab au build + moteur d'effets (ampli, réverbération)
apps/desktop/e2e          Tests de bout en bout (Playwright) : lecture, bends, mixeur, amplis, réverbération…
docs/                     Cahier des charges, architecture, liste des features
```

Voir [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Licence

Guitar Lab est un logiciel libre, publié sous la **GNU Affero General Public License v3 (AGPL-3.0-or-later)**. Le texte complet est dans [`LICENSE`](LICENSE).

- Vous pouvez l'utiliser, l'étudier, le modifier et le redistribuer, gratuitement.
- Si vous modifiez Guitar Lab et le proposez à d'autres, y compris comme **service en ligne**, vous devez publier votre code modifié sous la même licence.
- Les licences des composants tiers (alphaTab, polices, sons, bibliothèques) sont listées dans [`THIRD_PARTY_LICENSES.md`](THIRD_PARTY_LICENSES.md).
- Pour contribuer, voir [`CONTRIBUTING.md`](CONTRIBUTING.md).
- Une licence commerciale distincte, sans l'obligation de publier votre code, peut être proposée à des entreprises : contactez l'auteur.

Copyright © 2026 Simon Rosa.
