# Contribuer à Guitar Lab

Merci de votre intérêt ! Guitar Lab est un logiciel libre sous licence **AGPL-3.0-or-later** (voir `LICENSE`).

## Avant de commencer

- Ouvrez une *issue* pour proposer une fonctionnalité ou signaler un défaut, surtout si le changement est important.
- Le projet est en français : les messages de l'interface, de l'aide et des commits sont en français.
- Gardez les changements ciblés : un sujet par *pull request*.

## Mettre en place

```bash
npm install
npx tsc -p tsconfig.json     # vérification des types
npx vitest run               # tests unitaires
cd apps/desktop && npx vite --port 1420   # interface dans le navigateur
```

Les tests de bout en bout (Playwright) sont dans `apps/desktop/e2e/`. Si vous changez l'interface, joignez une capture et vérifiez les contrastes (`e2e/a11y-audit.mjs`).

## Règles du projet

- **Accessibilité** : contrastes AA, focus visible, tout est utilisable au clavier.
- **Attribution** : la mention « ♪ alphaTab.net » reste visible.
- **Dépendances** : toute nouvelle dépendance doit avoir une licence compatible avec l'AGPL. Ajoutez-la à `THIRD_PARTY_LICENSES.md`.
- Ajoutez ou mettez à jour les tests, l'aide intégrée et le README quand le comportement change.

## Accord de contribution (CLA)

Pour que le projet puisse rester libre tout en proposant aussi une licence commerciale à des entreprises, chaque contribution doit être accompagnée de l'accord suivant. En ouvrant une *pull request*, vous confirmez que :

1. Vous êtes l'auteur de votre contribution, ou vous avez le droit de la proposer, et elle ne viole pas les droits d'un tiers.
2. Vous conservez la propriété de vos droits d'auteur.
3. Vous accordez à Simon Rosa, titulaire du projet, une licence mondiale, perpétuelle, gratuite et non exclusive pour utiliser, modifier, reproduire, distribuer et **concéder en sous-licence** votre contribution, y compris sous d'autres licences, notamment une licence commerciale.
4. Votre contribution est aussi publiée sous la licence AGPL-3.0-or-later du projet.

Ajoutez cette ligne à la description de votre *pull request* :

> J'accepte l'accord de contribution de CONTRIBUTING.md.

Sans cette ligne, la contribution ne pourra pas être intégrée.

*(Ce texte est un modèle simple : il mérite une relecture par un juriste avant toute exploitation commerciale.)*
