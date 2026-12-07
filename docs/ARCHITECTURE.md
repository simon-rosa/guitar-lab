# Architecture

## Principle

The **Guitar Lab model** (`packages/core/src/model.ts`) is the single source of truth. Everything else derives from it:

```
          input (keyboard, mouse, MIDI)
                     │
                     ▼
  EditorState { song, cursor, anchor }  ──►  history (immer, unlimited undo)
                     │
         ┌───────────┼───────────────┬──────────────┐
         ▼           ▼               ▼              ▼
     alphaTex     .glab (JSON)     MIDI (SMF)    ASCII tab
         │
         ▼
  alphaTab Score ──► SVG rendering + SoundFont synth + clickable bounds
```

- **Why alphaTex**: the model is converted to alphaTex text and then parsed by alphaTab. Coupling stays loose, the conversion is tested by round trip (`packages/alphatab-bridge/test`), and the rendering engine can be replaced without touching the model.
- **Import**: alphaTab reads GP3 to GP8, MusicXML and Capella files. `fromAlphaTabScore` then converts the result into a `Song`.
- **Immutability**: each change produces a new `Song` (immer). Unchanged parts keep their identity. The player uses this to avoid redrawing when only the mixer moves, and the history costs almost nothing in memory.

## Packages

| Package | Role | Depends on |
| --- | --- | --- |
| `@guitar-lab/core` | Model, pure editing operations, timing, tunings, shortcuts, formats, i18n | immer |
| `@guitar-lab/alphatab-bridge` | Song ⇄ alphaTab Score, Guitar Pro import/export | core, alphaTab |
| `@guitar-lab/features` | Feature registry; V1/V2 modules | core |
| `@guitar-lab/desktop` | React interface, player, files; Tauri backend | all |

## Model conventions

- Strings are numbered as in tablature: **1 = the highest**. alphaTab uses the opposite; the bridge converts.
- `tuning` lists the MIDI pitches from string 1 to string N.
- A note sounds at `tuning[string-1] + capo + fret`. The fret is relative to the capo.
- `displayTranspose` = written transposition. It is 12 for guitar and bass, which are written an octave above the real sound.
- Drums: the "fret" carries the General MIDI key (36 bass drum, 38 snare, 42 hi-hat…).
- Properties shared by all tracks for a bar (signature, tempo, repeats, sections) live in `MasterBar`.

## Internationalisation

French strings in the source code are the translation keys. `tl(fr, args?)` (`packages/core/src/i18n.ts`) returns the English text from `i18n-en.ts` when the language is English, and replaces `{0}`, `{1}`… with `args`. The language is read at startup (`localStorage`, then the browser language) and changing it reloads the app, so module-level constants are always consistent. Unknown texts fall back to French.

## Application (`apps/desktop/src`)

| Folder | Content |
| --- | --- |
| `app/store.ts` | zustand state: history, preferences, player state |
| `app/actions.ts` | Action execution (shortcuts, menus, palette) |
| `app/keyboard.ts` | Global keyboard, digit entry, pedal board |
| `app/files.ts`, `platform.ts` | Open / save / export (native dialogs under Tauri, download in the browser) |
| `audio/player.ts` | Single alphaTab instance: rendering, playback, loop, cursor bounds |
| `components/` | Toolbar, score, tracks and mixer, fretboard, transport, dialogs |

## Rust backend (`apps/desktop/src-tauri`)

Today it is only used for files (`dialog` and `fs` plugins). The native modules are already in place with their Tauri commands:

- `audio/`: contract of the low-latency engine (cpal), effects chain (gain and overdrive already working);
- `plugins.rs`: VST3, CLAP and AU plugin scan (working); hosting them remains to be written;
- `midi.rs`: native MIDI (midir), Program Change messages;
- `sync.rs`: MIDI Clock and Ableton Link.

## Adding a feature

1. Put the pure logic in `packages/core` or `packages/features`, with its tests.
2. Wire the interface in `apps/desktop`.
3. Update its status in `packages/features/src/registry.ts`, then run `npm run docs:features`.

The `registry › points to files that exist` test checks that each feature references a real file.
