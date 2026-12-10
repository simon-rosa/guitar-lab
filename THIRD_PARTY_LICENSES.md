# Third-party components

Guitar Lab is published under **AGPL-3.0-or-later** (see `LICENSE`). It bundles or uses the following components, which keep their own licence. This list is maintained by hand: when in doubt, the licence shipped with each component prevails.

## Rendering, playback and sound

| Component | Role | Licence |
|---|---|---|
| [alphaTab](https://alphatab.net) (`@coderline/alphatab`) | Score rendering, playback, synthesizer | MPL-2.0 |
| Bravura (Steinberg Media Technologies GmbH) | Music notation font (SMuFL) | SIL OFL 1.1 — `apps/desktop/public/font/Bravura-OFL.txt` |
| Atkinson Hyperlegible Next (Braille Institute) | Interface font | SIL OFL 1.1 — `apps/desktop/public/font/AtkinsonHyperlegibleNext-OFL.txt` |
| MuseScore General / "MS Basic" (MuseScore, from `@jean-is/sounds`) | Sound bank (all instruments and drums), one file per instrument loaded on demand | MIT — `apps/desktop/public/soundfont/msbasic/LICENSE.txt` (includes the notices of Frank Wen, Michael Cowgill, S. Christian Collins, Ethan Winer and Michael Schorsch) |

## JavaScript libraries

| Component | Licence |
|---|---|
| React, React DOM, zustand, immer | MIT |
| `@tauri-apps/api`, `@tauri-apps/plugin-dialog`, `@tauri-apps/plugin-fs` | MIT or Apache-2.0 |
| `yjs`, `y-websocket`, `y-protocols`, `lib0` (co-editing), `ws` (co-editing server) | MIT |
| `@breezystack/lamejs` (MP3 export) | LGPL-3.0 — LGPL v3 is compatible with AGPL v3; this library's code remains modifiable and replaceable |

## Desktop application (Rust, Tauri 2)

The Rust dependencies of the Windows application are under permissive licences (MIT, Apache-2.0, BSD, Zlib, Unlicense, Unicode-3.0) or MPL-2.0 (5 packages). No GPL or AGPL dependency is linked into the executable. The exact list can be generated with `cargo metadata` in `apps/desktop/src-tauri`.

## Updating this list

For each new dependency, check its licence and add it here. "Source-available" licences (BSL, SSPL, etc.) or licences incompatible with the AGPL must not be added.
