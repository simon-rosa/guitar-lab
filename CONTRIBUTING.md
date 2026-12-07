# Contributing to Guitar Lab

Thank you for your interest! Guitar Lab is free software under the **AGPL-3.0-or-later** licence (see `LICENSE`).

## Before you start

- Open an *issue* to propose a feature or report a defect, especially if the change is significant.
- Code, documentation and commit messages are in English. The interface is available in English and French: French strings in the code are the translation keys (`tl('…')`), and their English version goes in `packages/core/src/i18n-en.ts`.
- Keep changes focused: one topic per *pull request*.

## Setting up

```bash
npm install
npx tsc -p tsconfig.json     # type checking
npx vitest run               # unit tests
cd apps/desktop && npx vite --port 1420   # interface in the browser
```

The end-to-end tests (Playwright) are in `apps/desktop/e2e/`. If you change the interface, attach a screenshot and check the contrast (`e2e/a11y-audit.mjs`).

## Project rules

- **Accessibility**: AA contrast, visible focus, everything usable from the keyboard.
- **Attribution**: the "♪ alphaTab.net" credit stays visible.
- **Dependencies**: any new dependency must have a licence compatible with the AGPL. Add it to `THIRD_PARTY_LICENSES.md`.
- Add or update the tests, the built-in help and the README when behaviour changes.

## Contribution agreement (CLA)

So that the project can stay free while also offering a commercial licence to companies, every contribution must come with the following agreement. By opening a *pull request*, you confirm that:

1. You are the author of your contribution, or you have the right to submit it, and it does not infringe the rights of a third party.
2. You keep ownership of your copyright.
3. You grant Simon Rosa, owner of the project, a worldwide, perpetual, royalty-free, non-exclusive licence to use, modify, reproduce, distribute and **sublicense** your contribution, including under other licences, notably a commercial licence.
4. Your contribution is also published under the project's AGPL-3.0-or-later licence.

Add this line to the description of your *pull request*:

> I accept the contribution agreement in CONTRIBUTING.md.

Without this line, the contribution cannot be merged.

*(This text is a simple template: it deserves a review by a lawyer before any commercial use.)*
