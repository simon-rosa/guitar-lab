# Guitar Lab

A tab and score editor for guitarists, bassists and professional musicians. It aims to be a complete, professional tool, with fast input, an open file format and a web version.

> The interface is available in **English and French**: View → Language. The documentation is in English.

- **Desktop**: Tauri 2 (Rust), on Windows, macOS and Linux.
- **Web**: the same interface runs in the browser.
- **Rendering and playback**: [alphaTab](https://alphatab.net) (MPL-2.0), Bravura font, SONiVOX SoundFont, MuseScore General instruments (MIT).
- **Home-made effects**: per-track amp and reverb, computed inside alphaTab's synthesizer (see "Sound" below).
- **Interface font**: Atkinson Hyperlegible Next (SIL OFL, licence in `apps/desktop/public/font/`).

## Download

Windows installer (`-setup.exe`) and other platforms: see the [Releases](https://github.com/simon-rosa/guitar-lab/releases) page. Windows installers are signed: free code signing provided by [SignPath.io](https://signpath.io), certificate by [SignPath Foundation](https://signpath.org). See the [code signing policy](CODE_SIGNING_POLICY.md) and the [privacy policy](PRIVACY.md).

## Getting started

```bash
npm install
npm run dev          # web version on http://localhost:1420
npm run tauri dev    # desktop application (requires Rust + Tauri prerequisites)
npm run tauri build  # desktop installers
```

**Installers**: push a tag (`git tag v0.1.0 && git push --tags`) or run the "Release" workflow in the Actions tab. GitHub then builds the Windows (`-setup.exe`), macOS and Linux installers and puts them in a draft release.

Desktop prerequisites: [Rust](https://rustup.rs) and the [Tauri system dependencies](https://v2.tauri.app/start/prerequisites/) (WebKitGTK on Linux, WebView2 on Windows, Xcode CLT on macOS).

## Checking

```bash
npm test             # TypeScript tests (core, alphaTab bridge, features)
npm run typecheck    # type checking of the whole monorepo
npm run test:rust    # Rust backend tests
npm run docs:features  # regenerates docs/FEATURES.md from the registry
```

The scripts in `apps/desktop/e2e` run with Node and Playwright against `npm run dev` (Chrome required). Use `locale: 'fr-FR'` for the scripts that look for French labels.

## What works today

The whole MVP of the specification is done (31 of 31 features; out of the 108 planned: 43 done, 29 partial — see docs/FEATURES.md):

- **Mouse input.** Click a string in the large tab: a picker offers frets 0 to 24 (with the note name), durations, rest and dead note. The cursor advances by itself so you can chain a melody.
- **Keyboard input, no mouse.** Digits = fret (two quick digits = 10 to 36), arrows = beats and strings, `=`/`-` = duration. Techniques have letters (`h` hammer, `s` slide, `b` bend, `v` vibrato, `p` palm mute, `x` dead note…).
- **A clear toolbar**: named durations (whole, half, quarter…), techniques spelled out, time signature and tempo editable in place. Quick-start guide on first launch (F1 to reopen it).
- **Linked tab and score**, multiple tracks, 4 voices, 4 to 10 string tunings, capo, transposition that changes string when needed.
- **Bars**: time signature, key signature, tempo, repeats, alternate endings, sections, pickup bar, automatic filling with rests.
- **Editing**: copy/cut/paste across several bars, unlimited undo.
- **Playback**: SoundFont, cursor, mixer (volume, pan, solo, mute), metronome, count-in, speed from 25 to 200%, loop with gradual speed-up (+5% per pass), virtual fretboard.
- **Formats**: native `.glab` (open JSON). Import of GP files (versions 3 to 8), MusicXML, MIDI and text tab; export to `.gp`, MIDI, text tab and PDF.
- **Interface**: light, dark and stage themes, configurable shortcuts (with a classic tab-editor preset), `Ctrl+K` command palette, microphone tuner, MIDI input, automatic saving, English and French.

### "Atelier" art direction (v0.6.0)

The interface borrows the materials of a guitar rather than the codes of notation software:

- **Braise** (default dark theme): warm charcoal and cream, like the front panel of an amp. **Crème** (light theme): warm paper, brown ink. **Stage**: black and white, big type.
- **Vermilion** = editing: cursor, selection; an active tool lights up with a vermilion dot, like an amp's indicator (no tinted tile). **Cream** = playback: Play button, playhead, played notes, active loop and metronome. You see at a glance whether you are writing or playing.
- Each track shows its strings as thin lines (6 for a guitar, 4 for a bass); only the active track unfolds its settings (sound, amp, reverb).
- Durations drawn with the Bravura engraving font, line icons, readable shortcuts (`Ctrl+↑` rather than `Ctrl+ArrowUp`).
- Ergonomics: targets of 32 px and more for frequent gestures, WCAG AA contrast checked by axe in the three themes, keyboard focus always visible, focus on the first field when a window opens, animations off if the system asks for it.

### Since v0.3 (current version: 0.8.0)

**Writing**
- Compact fret picker (a bar under the staff), opened on click, on double-click or never.
- Mouse selection by dragging, bar duplication (`Ctrl+D`), moving bars by drag and drop (⠿ handle) or `Alt+Shift+←/→`.
- Right-click → "Insert a note after" (`Shift+I`): an empty beat opens in the middle of a melody without rewriting everything.
- Split screen (View, Ctrl+\ or Ctrl+Shift+D): two tracks side by side, like VS Code's "Split Editor"; each pane is editable, they scroll together (or separately), and the bar being played is highlighted in the right pane.
- The + button at the start of each bar adds an empty bar after or before it (useful to put one before the first), in all tracks (the whole song shifts) or in the displayed track only (the other tracks do not move and get an empty bar at the end). Also on right-click. Ctrl+Z undoes.
- The − button offers the same choices for deleting a bar: in all tracks (the whole song moves back), or in the displayed track only (only that track moves back; a last bar that is empty everywhere is removed).
- Chord library (`C`): 18 types, positions computed for the tuning and capo.
- Finely adjustable bends and slides (bend, release, pre-bend… to the quarter tone), played exactly as written.
- D.C., D.S., Coda, Fine: displayed and honoured during playback.
- Bars completed automatically with rests, and the filling shown in beats ("3½ / 4 beats").
- Number above each bar.

**Playback**
- A bar longer than its signature (5 beats in a 4/4 bar) is played in full: all tracks wait for its end, the displayed signature does not change, MIDI and audio export follow. It is outlined with dots (can be hidden in View); right-click to turn it into 5/4 or carry the excess into the next bar.
- ▶ starts from the selected note; clicking a note during playback jumps to it without stopping the music.
- Reliable mixer: a track restored after a mute, a solo or a volume at 0 plays again.
- No more freezing on long songs.

**Files**
- MIDI import (`.mid`, `.midi`, `.kar`): one track per instrument, chords placed on the strings with a compact hand, triplets recognised, recorded playing snapped to the grid, tempo, signatures, key signatures and markers; 7 or 8-string guitar and 5-string bass chosen if the range requires it; keyboards and winds as score only.
- "My songs" (`Ctrl+Shift+O`): personal library, favourites, recent files, automatic saving.
- WAV or MP3 audio export (`Ctrl+Shift+E`) with the mix, amps and reverb of each track.

**Assembling two songs**
- File → Assemble with another song (from My songs or a GP file, .glab…): one then the other, the other then the one, both at the same time (from a given bar), or block by block like an interactive rebase (blocks by sections or by 4 / 8 bars: keep, remove, reorder, duplicate, play together with the previous block).
- Tracks: separate (default), everything in the tracks of the open song or of the other, or track by track (keep, merge into another, do not take).
- Differences handled: tunings (notes change string to keep their pitch), tempos (tempo change at the start of each part), sections at the start of each part, D.C./D.S. jumps removed, collisions (other voice, keep or replace); summary before assembling, Ctrl+Z, or result in a new song.

**Transcription**
- Tools → Transcribe a recording: a melody played into the microphone (count-in and metronome at the song's tempo) or an audio file (WAV, MP3…) becomes a tab. One note at a time: pitch (YIN), attacks (including hammer-ons and slides), estimated tempo, snapping to eighth or sixteenth notes, ties, and string choice according to hand position. For chords and arpeggios, tick "Chords and simultaneous notes": a small neural model (Basic Pitch, Apache-2.0, about 1 MB, runs locally) finds several notes at once, then Guitar Lab cleans them, groups them into chords and picks a playable fingering. This mode has only been checked on generated sound so far, not on real recordings, and full multi-track songs are not supported yet. Measured on rendered guitar clips (`npx tsx scripts/eval-transcribe.ts`): 98% of notes and rhythm exact on clean takes, 93% with a reverberant room, background noise and mains hum. The string is chosen by playability (pitch alone cannot tell it); fix it afterwards with the arrow keys.

**Working with others (no server)**
- Comments on bars (right-click → Comment the bar) with replies and resolution; 💬 bubble above the bar; they follow the bar when it is moved and travel in the .glab file.
- File → Share: send the file, get the comments of a received copy (merged without duplicates), MP3, text tab to paste.
- File → Version history: a version at each save and every 5 minutes of work, named versions, restore (the current state is kept first), open a copy.
- **Co-editing in real time** (File → Co-editing…): several people write the same song at once. Two people in different bars never get in each other's way; inserting or deleting bars and tracks merges; if two people change the very same bar at the same time, the last change wins. Everyone sees who is connected and which bar they are in. The Undo history restarts when someone else changes the song.
  - It needs a relay server. Run your own (free software, AGPL): `node packages/collab/server.mjs` (port 1234; `PORT=8080 DATA_DIR=./rooms` to choose the port and keep rooms across restarts). For public use put a TLS proxy in front (`wss://`).
  - The person who starts gives the invitation (`wss://server/SECRET-CODE`, or a link in the web version); anyone with it can join and edit.
  - Under the hood: the song is mirrored in a Yjs document (CRDT, `packages/collab`).
- Not yet: an online listening link, accounts and permissions (editor / reader), cursors drawn on the score.

**Help**
- Help → Sound diagnostic: a report to copy when no sound comes out.

## Sound

- **Sounds**: SONiVOX bank (Apache-2.0) as the base, plus optional more realistic MuseScore General instruments (MIT, Tools menu → "MuseScore instruments"), loaded per instrument as a song needs them; orchestral strings stay on the base bank; a safeguard flags when playback stays silent. The "Synth" track type, electric pianos and organs use this bank's General MIDI programs. Drums have a single kit (Standard).
- **Amp per track** (Tracks panel → Amp): Clean, Crunch, Lead, Metal, with a Gain knob. Equalised preamp, 4× oversampled saturation, noise gate, tone stack, simulated cabinet; volume matched from one amp to another. With an amp, start from the "Clean electric" sound.
- **Reverb**: room chosen at the bottom of the screen (Room, Studio, Hall, Large hall — 80s ballad, Cathedral) and overall amount; each track sets its own share (Tracks panel → Reverb). 8-line delay network with pre-delay and early reflections; the tail dies out completely at the end of exports.
- **How it is made**: alphaTab's synthesizer mixes all the notes into a single buffer. `apps/desktop/vite/alphatabPatch.ts` modifies it at build time to render each track in its own bus (engine in `vite/glReverb.js`); each replacement checks the original code, so an incompatible alphaTab update fails the build instead of silently cutting the effects. Application-side settings: `apps/desktop/src/audio/synthReverb.ts`.

The V1 and V2 features are in place as skeleton modules, with their interfaces and the list of what remains to do. The detailed state of each feature is in **[docs/FEATURES.md](docs/FEATURES.md)**, or in the app under Help → Roadmap.

## Structure

```
packages/core             Model, editing, history, formats (glab, alphaTex, ASCII, MIDI), shortcuts
packages/alphatab-bridge  Song ⇄ alphaTab: rendering, GP/MusicXML import, .gp export
packages/features         Registry of the 107 features + V1/V2 modules (tuner, MIDI, skeletons…)
apps/desktop              React + Vite interface; src-tauri = Rust backend (audio, VST, MIDI, sync)
apps/desktop/vite         alphaTab build patch + effects engine (amp, reverb)
apps/desktop/e2e          End-to-end tests (Playwright): playback, bends, mixer, amps, reverb…
docs/                     Specification, architecture, feature list
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). The interface is translated through `packages/core/src/i18n.ts` (French strings are the keys) and `i18n-en.ts` (English).

## Licence

Guitar Lab is free software, published under the **GNU Affero General Public License v3 (AGPL-3.0-or-later)**. The full text is in [`LICENSE`](LICENSE).

- You can use, study, modify and redistribute it, free of charge.
- If you modify Guitar Lab and offer it to others, including as an **online service**, you must publish your modified code under the same licence.
- The licences of third-party components (alphaTab, fonts, sounds, libraries) are listed in [`THIRD_PARTY_LICENSES.md`](THIRD_PARTY_LICENSES.md).
- To contribute, see [`CONTRIBUTING.md`](CONTRIBUTING.md).
- Windows installers are signed: see [`CODE_SIGNING_POLICY.md`](CODE_SIGNING_POLICY.md).
- A separate commercial licence, without the obligation to publish your code, may be offered to companies: contact the author.

Copyright © 2026 Simon Rosa.

Free code signing provided by [SignPath.io](https://signpath.io), certificate by [SignPath Foundation](https://signpath.org)
