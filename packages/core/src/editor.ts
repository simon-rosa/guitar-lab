/**
 * Opérations d'édition pures : (état) → nouvel état.
 * Toutes les fonctions sont immuables (immer) pour que l'historique
 * d'annulation soit une simple pile d'instantanés partagés.
 */
import { produce, type Draft } from 'immer';
import {
  DURATIONS,
  type Bar,
  type Beat,
  type BeatEffects,
  type Duration,
  type MasterBar,
  type Note,
  type NoteEffects,
  type ReverbType,
  type Song,
  type SongComment,
  type Track,
  type Tuplet,
} from './model';
import { cloneBeatsWithNewIds, createBar, createBeat, createMasterBar, createNote, createTrack, uid, type TrackOptions } from './factory';
import { barCapacityTicks, barPlaybackTicks, beatTicks, PPQ, ticksToDurations, voiceFillStatus, voiceTicks } from './timing';
import { tl } from './i18n';

export interface Cursor {
  track: number;
  bar: number;
  voice: number;
  /** Index du temps ; peut valoir `beats.length` (emplacement d'ajout). */
  beat: number;
  /** Corde courante (1 = aiguë). */
  string: number;
}

export interface EditorState {
  song: Song;
  cursor: Cursor;
  /** Point d'ancrage de la sélection (même piste, même voix). */
  anchor: Cursor | null;
  /** Durée utilisée pour les nouveaux temps. */
  inputDuration: Duration;
}

export function createEditorState(song: Song): EditorState {
  return { song, cursor: { track: 0, bar: 0, voice: 0, beat: 0, string: 1 }, anchor: null, inputDuration: 4 };
}

// ---------------------------------------------------------------- accès

export function currentTrack(s: EditorState): Track {
  return s.song.tracks[s.cursor.track];
}

export function currentBar(s: EditorState): Bar {
  return currentTrack(s).bars[s.cursor.bar];
}

export function currentBeats(s: EditorState): Beat[] {
  return currentBar(s).voices[s.cursor.voice]?.beats ?? [];
}

export function currentBeat(s: EditorState): Beat | undefined {
  return currentBeats(s)[s.cursor.beat];
}

export function currentNote(s: EditorState): Note | undefined {
  return currentBeat(s)?.notes.find((n) => n.string === s.cursor.string);
}

function stringCount(song: Song, track: number): number {
  return song.tracks[track].tuning.length;
}

function ensureVoice(bar: Draft<Bar>, voice: number) {
  while (bar.voices.length <= voice) bar.voices.push({ beats: [] });
}

function withSong(s: EditorState, recipe: (song: Draft<Song>) => void): EditorState {
  return { ...s, song: produce(s.song, recipe) };
}

/** Renvoie le temps sous le curseur dans le brouillon, en le créant si besoin. */
function beatAtCursor(song: Draft<Song>, c: Cursor, duration: Duration, create: boolean): Draft<Beat> | undefined {
  const bar = song.tracks[c.track].bars[c.bar];
  ensureVoice(bar, c.voice);
  const beats = bar.voices[c.voice].beats;
  if (c.beat < beats.length) {
    const b = beats[c.beat];
    // Écrire sur un silence automatique : il devient un vrai temps, à la durée choisie.
    if (create && b.autoRest) {
      delete b.autoRest;
      b.duration = duration;
      b.dots = 0;
      delete b.tuplet;
    }
    return b;
  }
  if (!create) return undefined;
  const b = createBeat(duration);
  beats.push(b);
  return beats[beats.length - 1];
}

// ---------------------------------------------------------------- saisie

/** Écrit une frette sur la corde du curseur (crée le temps si besoin). */
export function setFret(s: EditorState, fret: number): EditorState {
  if (fret < 0 || fret > 127) return s;
  const c = s.cursor;
  return withSong(s, (song) => {
    const beat = beatAtCursor(song, c, s.inputDuration, true)!;
    const existing = beat.notes.find((n) => n.string === c.string);
    if (existing) {
      existing.fret = fret;
      existing.effects.dead = undefined;
    } else {
      beat.notes.push(createNote(c.string, fret));
      beat.notes.sort((a, b) => a.string - b.string);
    }
  });
}

/** Supprime la note sous le curseur, ou le temps entier s'il n'y a pas de note. */
export function deleteAtCursor(s: EditorState): EditorState {
  const beat = currentBeat(s);
  if (!beat) return s;
  const c = s.cursor;
  const hasNote = beat.notes.some((n) => n.string === c.string);
  const next = withSong(s, (song) => {
    const beats = song.tracks[c.track].bars[c.bar].voices[c.voice].beats;
    if (hasNote) {
      const b = beats[c.beat];
      b.notes = b.notes.filter((n) => n.string !== c.string);
    } else {
      beats.splice(c.beat, 1);
    }
  });
  return next;
}

/** Insère un silence avant le temps courant. */
export function insertBeatBefore(s: EditorState): EditorState {
  const c = s.cursor;
  return withSong(s, (song) => {
    const bar = song.tracks[c.track].bars[c.bar];
    ensureVoice(bar, c.voice);
    const ref = bar.voices[c.voice].beats[c.beat];
    bar.voices[c.voice].beats.splice(c.beat, 0, createBeat(ref?.duration ?? s.inputDuration));
  });
}

/**
 * Insère un emplacement vide juste à droite du temps courant (même durée) et y place
 * le curseur : on peut glisser une note au milieu d'une mélodie sans rien réécrire.
 * Les notes suivantes se décalent vers la droite.
 */
export function insertBeatAfter(s: EditorState): EditorState {
  const c = s.cursor;
  const beats = currentBeats(s);
  // Déjà sur l'emplacement libre de fin de mesure : il est vide et saisissable.
  if (c.beat >= beats.length) return s;
  const st = withSong(s, (song) => {
    const bar = song.tracks[c.track].bars[c.bar];
    const ref = bar.voices[c.voice].beats[c.beat];
    bar.voices[c.voice].beats.splice(c.beat + 1, 0, createBeat(ref?.duration ?? s.inputDuration));
  });
  return { ...st, cursor: { ...c, beat: c.beat + 1 }, anchor: null };
}

/** Transforme le temps courant en silence (ou crée un silence). */
export function makeRest(s: EditorState): EditorState {
  const c = s.cursor;
  return withSong(s, (song) => {
    const beat = beatAtCursor(song, c, s.inputDuration, true)!;
    beat.notes = [];
  });
}

export function setDuration(s: EditorState, duration: Duration): EditorState {
  const beat = currentBeat(s);
  const next = { ...s, inputDuration: duration };
  if (!beat) return next;
  const c = s.cursor;
  return withSong(next, (song) => {
    const b = song.tracks[c.track].bars[c.bar].voices[c.voice].beats[c.beat];
    delete b.autoRest; // durée choisie à la main : ce silence est voulu
    b.duration = duration;
  });
}

/** `direction` = +1 pour une valeur plus courte (noire → croche), -1 plus longue. */
export function shiftDuration(s: EditorState, direction: 1 | -1): EditorState {
  const cur = currentBeat(s)?.duration ?? s.inputDuration;
  const i = DURATIONS.indexOf(cur) + direction;
  if (i < 0 || i >= DURATIONS.length) return s;
  return setDuration(s, DURATIONS[i]);
}

function updateBeat(s: EditorState, fn: (beat: Draft<Beat>) => void): EditorState {
  const c = s.cursor;
  return withSong(s, (song) => {
    const beat = beatAtCursor(song, c, s.inputDuration, true)!;
    fn(beat);
  });
}

export function toggleDot(s: EditorState): EditorState {
  return updateBeat(s, (b) => {
    b.dots = b.dots === 0 ? 1 : b.dots === 1 ? 2 : 0;
  });
}

export function toggleTuplet(s: EditorState, tuplet: Tuplet = 3): EditorState {
  return updateBeat(s, (b) => {
    b.tuplet = b.tuplet === tuplet ? undefined : tuplet;
  });
}

export function setBeatEffect<K extends keyof BeatEffects>(s: EditorState, key: K, value: BeatEffects[K] | undefined): EditorState {
  return updateBeat(s, (b) => {
    if (value === undefined || (b.effects as BeatEffects)[key] === value) delete (b.effects as BeatEffects)[key];
    else (b.effects as BeatEffects)[key] = value as never;
  });
}

function updateNote(s: EditorState, fn: (note: Draft<Note>) => void): EditorState {
  if (!currentNote(s)) return s;
  const c = s.cursor;
  return withSong(s, (song) => {
    const note = song.tracks[c.track].bars[c.bar].voices[c.voice].beats[c.beat].notes.find((n) => n.string === c.string)!;
    fn(note);
  });
}

/**
 * Bascule un effet de note. Si `value` est fourni et différent de la valeur
 * actuelle, il la remplace ; sinon l'effet est retiré.
 */
export function toggleNoteEffect<K extends keyof NoteEffects>(s: EditorState, key: K, value: NoteEffects[K] = true as NoteEffects[K]): EditorState {
  return updateNote(s, (n) => {
    const fx = n.effects as NoteEffects;
    if (fx[key] !== undefined && JSON.stringify(fx[key]) === JSON.stringify(value)) delete fx[key];
    else fx[key] = value;
  });
}

/** Fixe (ou retire avec `undefined`) un effet de note, sans bascule. */
export function setNoteEffect<K extends keyof NoteEffects>(s: EditorState, key: K, value: NoteEffects[K] | undefined): EditorState {
  return updateNote(s, (n) => {
    const fx = n.effects as NoteEffects;
    if (value === undefined) delete fx[key];
    else fx[key] = value;
  });
}

/**
 * Pose un accord entier sur le temps du curseur : `frets[k]` est la frette de la
 * corde k+1 (1 = aiguë), -1 pour une corde non jouée. Les notes déjà présentes
 * sur ce temps sont remplacées ; le nom peut être affiché au-dessus.
 */
export function applyChord(s: EditorState, frets: number[], name?: string): EditorState {
  const c = s.cursor;
  const st = withSong(s, (song) => {
    const track = song.tracks[c.track];
    const beat = beatAtCursor(song, c, s.inputDuration, true)!;
    beat.notes = [];
    frets.forEach((f, k) => {
      if (f >= 0 && k < track.tuning.length) beat.notes.push(createNote(k + 1, f) as Draft<Note>);
    });
    if (name) {
      beat.effects.chord = name;
      const diagram = { name, frets: frets.slice(0, track.tuning.length), firstFret: Math.max(1, Math.min(...frets.filter((f) => f > 0), 99)) };
      const existing = track.chords.findIndex((ch) => ch.name === name);
      if (existing >= 0) track.chords[existing] = diagram;
      else track.chords.push(diagram);
    } else {
      delete beat.effects.chord;
    }
  });
  // Le curseur se place sur la plus grave des cordes jouées.
  const played = frets.map((f, k) => (f >= 0 ? k + 1 : 0)).filter(Boolean);
  return played.length ? setCursor(st, { string: Math.max(...played) }) : st;
}

export function toggleTie(s: EditorState): EditorState {
  return updateNote(s, (n) => {
    n.tie = !n.tie || undefined;
  });
}

/** Note étouffée « x » : crée la note si elle n'existe pas. */
export function toggleDeadNote(s: EditorState): EditorState {
  const st = currentNote(s) ? s : setFret(s, 0);
  return toggleNoteEffect(st, 'dead');
}

// ---------------------------------------------------------------- navigation

function clampCursor(song: Song, c: Cursor): Cursor {
  const track = Math.max(0, Math.min(song.tracks.length - 1, c.track));
  const bar = Math.max(0, Math.min(song.masterBars.length - 1, c.bar));
  const beats = song.tracks[track].bars[bar].voices[c.voice]?.beats ?? [];
  return {
    track,
    bar,
    voice: Math.max(0, Math.min(3, c.voice)),
    beat: Math.max(0, Math.min(beats.length, c.beat)),
    string: Math.max(1, Math.min(stringCount(song, track), c.string)),
  };
}

export function setCursor(s: EditorState, c: Partial<Cursor>, extendSelection = false): EditorState {
  const cursor = clampCursor(s.song, { ...s.cursor, ...c });
  return { ...s, cursor, anchor: extendSelection ? s.anchor ?? s.cursor : null };
}

/**
 * Déplacement libre vers la droite (flèche →), comme dans les éditeurs classiques :
 * après la dernière note vient toujours un emplacement libre dans la même
 * mesure, même si elle est pleine. On peut donc écrire autant de notes que
 * voulu ; une mesure dont le total ne colle pas est signalée, pas bloquée.
 */
export function moveRightFree(s: EditorState): EditorState {
  const c = s.cursor;
  if (c.beat < currentBeats(s).length) return setCursor(s, { beat: c.beat + 1 });
  let st = s;
  if (c.bar + 1 >= s.song.masterBars.length) st = insertBarAfter(s, c.bar);
  return setCursor(st, { bar: c.bar + 1, beat: 0 });
}

/**
 * Avance après une saisie : temps suivant, ou mesure suivante quand la
 * mesure courante est pleine (pour enchaîner une mélodie sans y penser).
 */
export function moveRight(s: EditorState, extendSelection = false): EditorState {
  const c = s.cursor;
  const beats = currentBeats(s);
  const mb = s.song.masterBars[c.bar];
  const voice = currentBar(s).voices[c.voice] ?? { beats: [] };
  const atAppend = c.beat >= beats.length;
  const canAppend = voiceFillStatus(voice, mb) === 'incomplete' || voiceFillStatus(voice, mb) === 'empty';
  if (!atAppend && (c.beat + 1 < beats.length || canAppend)) {
    return setCursor(s, { beat: c.beat + 1 }, extendSelection);
  }
  let st = s;
  if (c.bar + 1 >= s.song.masterBars.length) {
    if (extendSelection) return s;
    st = insertBarAfter(s, c.bar);
  }
  return setCursor(st, { bar: c.bar + 1, beat: 0 }, extendSelection);
}

export function moveLeft(s: EditorState, extendSelection = false): EditorState {
  const c = s.cursor;
  if (c.beat > 0) return setCursor(s, { beat: c.beat - 1 }, extendSelection);
  if (c.bar === 0) return s;
  const prevBeats = s.song.tracks[c.track].bars[c.bar - 1].voices[c.voice]?.beats ?? [];
  return setCursor(s, { bar: c.bar - 1, beat: Math.max(0, prevBeats.length - 1) }, extendSelection);
}

export function moveString(s: EditorState, delta: number): EditorState {
  return setCursor(s, { string: s.cursor.string + delta });
}

export function moveBar(s: EditorState, delta: number): EditorState {
  return setCursor(s, { bar: s.cursor.bar + delta, beat: 0 });
}

export function setVoice(s: EditorState, voice: number): EditorState {
  return setCursor(s, { voice, beat: 0 });
}

export function selectTrack(s: EditorState, track: number): EditorState {
  return setCursor(s, { track, beat: 0, voice: 0 });
}

// ---------------------------------------------------------------- mesures

export function insertBarAfter(s: EditorState, barIndex: number, count = 1): EditorState {
  const st = withSong(s, (song) => {
    const ref = song.masterBars[barIndex];
    for (let k = 0; k < count; k++) {
      song.masterBars.splice(barIndex + 1, 0, createMasterBar(ref as MasterBar));
      for (const t of song.tracks) t.bars.splice(barIndex + 1, 0, createBar());
    }
  });
  // Le curseur suit son contenu quand on insère avant sa mesure.
  return barIndex < s.cursor.bar ? setCursor(st, { bar: s.cursor.bar + count }) : st;
}

/**
 * Insère une mesure vide dans UNE seule piste, après `barIndex` : la suite de cette piste
 * se décale d'une mesure, les autres pistes ne bougent pas. Pour que toutes les pistes
 * gardent le même nombre de mesures, une mesure vide est ajoutée à la fin des autres
 * (sauf si la dernière mesure de la piste modifiée était vide : elle est simplement consommée).
 */
export function insertBarInTrack(s: EditorState, trackIndex: number, barIndex: number): EditorState {
  const track = s.song.tracks[trackIndex];
  if (!track) return s;
  const last = track.bars[track.bars.length - 1];
  const lastEmpty = !!last && last.voices.every((v) => v.beats.every((b) => b.autoRest || b.notes.length === 0));
  return withSong(s, (song) => {
    const t = song.tracks[trackIndex];
    t.bars.splice(barIndex + 1, 0, createBar());
    if (lastEmpty && t.bars.length > song.masterBars.length) {
      t.bars.pop();
      return;
    }
    song.masterBars.push(createMasterBar(song.masterBars[song.masterBars.length - 1] as MasterBar));
    song.tracks.forEach((other, i) => {
      if (i !== trackIndex) other.bars.push(createBar());
    });
  });
}

/**
 * Supprime la mesure `barIndex` d'une seule piste : ses mesures suivantes reculent d'un cran
 * et une mesure vide la remplace à la fin ; les autres pistes ne bougent pas.
 * Si la dernière mesure du morceau devient vide dans toutes les pistes (et ne porte ni section,
 * ni reprise), elle est retirée.
 */
export function deleteBarInTrack(s: EditorState, trackIndex: number, barIndex: number): EditorState {
  const track = s.song.tracks[trackIndex];
  if (!track || !track.bars[barIndex]) return s;
  const isEmpty = (b: Bar | undefined) => !b || b.voices.every((v) => v.beats.every((x) => x.autoRest || x.notes.length === 0));
  return withSong(s, (song) => {
    const t = song.tracks[trackIndex];
    t.bars.splice(barIndex, 1);
    t.bars.push(createBar());
    const n = song.masterBars.length;
    const lastMb = song.masterBars[n - 1];
    if (n > 1 && !lastMb.section && !lastMb.repeat && !lastMb.directions?.length && song.tracks.every((x) => isEmpty(x.bars[n - 1]))) {
      song.masterBars.pop();
      for (const x of song.tracks) x.bars.pop();
    }
  });
}

/**
 * Duplique les mesures `from`..`to` (toutes les pistes) juste après `to`.
 * Les copies gardent signature, armure, tempo et feeling ; les sections, reprises
 * et renvois ne sont pas recopiés pour ne pas dérouter la lecture.
 */
export function duplicateBars(s: EditorState, from: number, to = from): EditorState {
  const [a, b] = from <= to ? [from, to] : [to, from];
  // Copies préparées hors du brouillon immer (structuredClone ne traverse pas ses proxys).
  const masters = s.song.masterBars.slice(a, b + 1).map((mb) => {
    const copy = structuredClone(mb);
    delete copy.section;
    delete copy.repeat;
    delete copy.directions;
    delete copy.id; // les commentaires restent sur la mesure d'origine
    return copy;
  });
  const barsByTrack = s.song.tracks.map((t) =>
    t.bars.slice(a, b + 1).map((bar): Bar => ({ voices: bar.voices.map((v) => ({ beats: cloneBeatsWithNewIds(v.beats) })) })),
  );
  const st = withSong(s, (song) => {
    song.masterBars.splice(b + 1, 0, ...masters);
    song.tracks.forEach((t, ti) => t.bars.splice(b + 1, 0, ...barsByTrack[ti]));
  });
  return { ...setCursor(st, { bar: b + 1, beat: 0 }), anchor: null };
}

/**
 * Déplace les mesures `from`..`to` (toutes les pistes, avec leur signature, section,
 * reprises…) pour qu'elles commencent avant la mesure `dest` (indice d'origine,
 * 0 à nombre de mesures). La sélection suit les mesures déplacées.
 */
export function moveBars(s: EditorState, from: number, to: number, dest: number): EditorState {
  const [a, b] = from <= to ? [from, to] : [to, from];
  const n = s.song.masterBars.length;
  if (a < 0 || b >= n || dest < 0 || dest > n) return s;
  if (dest >= a && dest <= b + 1) return s; // déposé sur place
  const count = b - a + 1;
  const newStart = dest > b ? dest - count : dest;
  const move = <T,>(arr: T[]) => {
    const block = arr.splice(a, count);
    arr.splice(newStart, 0, ...block);
  };
  const st = withSong(s, (song) => {
    move(song.masterBars);
    for (const t of song.tracks) move(t.bars);
  });
  const shift = newStart - a;
  const inBlock = (bar: number) => bar >= a && bar <= b;
  const anchor = s.anchor && inBlock(s.anchor.bar) ? { ...s.anchor, bar: s.anchor.bar + shift } : null;
  const cursorBar = inBlock(s.cursor.bar) ? s.cursor.bar + shift : newStart;
  return { ...st, cursor: { ...s.cursor, bar: cursorBar, beat: inBlock(s.cursor.bar) ? s.cursor.beat : 0 }, anchor };
}

export function insertBarBefore(s: EditorState, barIndex: number): EditorState {
  const st = withSong(s, (song) => {
    song.masterBars.splice(barIndex, 0, createMasterBar(song.masterBars[barIndex] as MasterBar));
    for (const t of song.tracks) t.bars.splice(barIndex, 0, createBar());
  });
  // Le curseur se place sur la mesure vide créée (son ancien temps n'y existerait pas).
  return setCursor(st, { bar: barIndex, beat: 0 });
}

export function deleteBars(s: EditorState, from: number, to = from): EditorState {
  const count = to - from + 1;
  if (s.song.masterBars.length - count < 1) {
    // On garde toujours au moins une mesure : on la vide.
    return withSong(s, (song) => {
      for (const t of song.tracks) t.bars[0] = createBar();
    });
  }
  const st = withSong(s, (song) => {
    song.masterBars.splice(from, count);
    for (const t of song.tracks) t.bars.splice(from, count);
  });
  return setCursor(st, { bar: Math.min(from, st.song.masterBars.length - 1), beat: 0 });
}

/** Propriétés qui « durent » d'une mesure à l'autre (les autres sont ponctuelles). */
const PERSISTENT_KEYS = new Set<keyof MasterBar>(['timeSignature', 'keySignature', 'keyMode', 'tripletFeel']);

/**
 * Modifie une mesure. Avec `applyToFollowing`, seules les propriétés durables
 * (signature, armure, feeling) sont propagées aux mesures suivantes ; leurs
 * sections, tempos et reprises restent intacts.
 */
export function updateMasterBar(s: EditorState, barIndex: number, patch: Partial<MasterBar>, applyToFollowing = false): EditorState {
  return withSong(s, (song) => {
    const end = applyToFollowing ? song.masterBars.length : barIndex + 1;
    for (let i = barIndex; i < end; i++) {
      const mb = song.masterBars[i];
      for (const [k, v] of Object.entries(patch) as Array<[keyof MasterBar, unknown]>) {
        if (i > barIndex && !PERSISTENT_KEYS.has(k)) continue;
        if (v === undefined) delete (mb as Record<string, unknown>)[k];
        else (mb as Record<string, unknown>)[k] = v;
      }
    }
  });
}

/** Complète la voix courante avec des silences jusqu'à la fin de la mesure. */
export function fillBarWithRests(s: EditorState, barIndex = s.cursor.bar): EditorState {
  const c = s.cursor;
  return withSong(s, (song) => {
    const bar = song.tracks[c.track].bars[barIndex];
    ensureVoice(bar, c.voice);
    const voice = bar.voices[c.voice];
    const missing = barCapacityTicks(song.masterBars[barIndex] as MasterBar) - voiceTicks(voice as never);
    for (const d of ticksToDurations(missing)) voice.beats.push({ ...createBeat(d.duration), dots: d.dots as 0 | 1 });
  });
}

/** Complète toutes les mesures incomplètes de toutes les pistes (voix 1). */
export function fillAllIncompleteBars(s: EditorState): EditorState {
  return withSong(s, (song) => {
    song.masterBars.forEach((mb, i) => {
      if (mb.anacrusis) return;
      for (const t of song.tracks) {
        const voice = t.bars[i].voices[0];
        const missing = barCapacityTicks(mb as MasterBar) - voiceTicks(voice as never);
        if (missing <= 0) continue;
        for (const d of ticksToDurations(missing)) voice.beats.push({ ...createBeat(d.duration), dots: d.dots as 0 | 1 });
      }
    });
  });
}

// ---------------------------------------------------------------- pistes

export function addTrack(s: EditorState, opts: TrackOptions = {}): EditorState {
  const st = withSong(s, (song) => {
    song.tracks.push(createTrack(song.masterBars.length, { index: song.tracks.length, ...opts }) as Draft<Track>);
  });
  return selectTrack(st, st.song.tracks.length - 1);
}

/**
 * Écrit des mesures dans une piste à partir de `startBar` (leur contenu est remplacé) ;
 * le morceau est rallongé si besoin (mesures vides dans les autres pistes).
 */
export function placeBars(s: EditorState, trackIndex: number, startBar: number, bars: Bar[]): EditorState {
  const st = withSong(s, (song) => {
    const need = startBar + bars.length;
    while (song.masterBars.length < need) {
      song.masterBars.push(createMasterBar(song.masterBars[song.masterBars.length - 1]) as Draft<MasterBar>);
      for (const t of song.tracks) t.bars.push(createBar() as Draft<Bar>);
    }
    bars.forEach((b, i) => {
      song.tracks[trackIndex].bars[startBar + i] = structuredClone(b) as Draft<Bar>;
    });
  });
  return { ...st, cursor: { ...st.cursor, track: trackIndex, bar: startBar, voice: 0, beat: 0 }, anchor: null };
}

export function removeTrack(s: EditorState, index: number): EditorState {
  if (s.song.tracks.length <= 1) return s;
  const st = withSong(s, (song) => {
    song.tracks.splice(index, 1);
  });
  return selectTrack(st, Math.min(s.cursor.track, st.song.tracks.length - 1));
}

export function moveTrack(s: EditorState, index: number, delta: number): EditorState {
  const target = index + delta;
  if (target < 0 || target >= s.song.tracks.length) return s;
  const st = withSong(s, (song) => {
    const [t] = song.tracks.splice(index, 1);
    song.tracks.splice(target, 0, t);
  });
  return selectTrack(st, target);
}

export function updateTrack(s: EditorState, index: number, patch: Partial<Omit<Track, 'bars' | 'id'>>): EditorState {
  return withSong(s, (song) => {
    Object.assign(song.tracks[index], patch);
  });
}

/**
 * Change l'accordage. Les notes sur des cordes qui disparaissent sont supprimées ;
 * avec `keepPitch`, les frettes sont recalculées pour conserver la hauteur sonnante.
 */
export function setTuning(s: EditorState, index: number, tuning: number[], keepPitch = false): EditorState {
  const st = withSong(s, (song) => {
    const t = song.tracks[index];
    const old = [...t.tuning];
    t.tuning = [...tuning];
    for (const bar of t.bars)
      for (const v of bar.voices)
        for (const b of v.beats) {
          b.notes = b.notes.filter((n) => n.string <= tuning.length);
          if (keepPitch)
            for (const n of b.notes) {
              const delta = (old[n.string - 1] ?? tuning[n.string - 1]) - tuning[n.string - 1];
              n.fret = Math.max(0, n.fret + delta);
            }
        }
  });
  return setCursor(st, {});
}

// ---------------------------------------------------------------- sélection, copier/coller

export interface BeatRef {
  bar: number;
  beat: number;
}

/** Temps sélectionnés (dans l'ordre), entre l'ancre et le curseur. */
export function selectedBeats(s: EditorState): BeatRef[] {
  const a = s.anchor ?? s.cursor;
  const c = s.cursor;
  const [from, to] = a.bar < c.bar || (a.bar === c.bar && a.beat <= c.beat) ? [a, c] : [c, a];
  const out: BeatRef[] = [];
  const track = s.song.tracks[c.track];
  for (let bar = from.bar; bar <= to.bar; bar++) {
    const beats = track.bars[bar].voices[c.voice]?.beats ?? [];
    const start = bar === from.bar ? from.beat : 0;
    const end = bar === to.bar ? Math.min(to.beat, beats.length - 1) : beats.length - 1;
    for (let i = start; i <= end; i++) out.push({ bar, beat: i });
  }
  return out;
}

export function copySelection(s: EditorState): Beat[] {
  const track = currentTrack(s);
  return selectedBeats(s).map((r) => {
    const b = structuredClone(track.bars[r.bar].voices[s.cursor.voice].beats[r.beat]);
    // Copiés, les silences de complément deviennent de vrais silences : le rythme est gardé tel quel.
    delete b.autoRest;
    return b;
  });
}

export function deleteSelection(s: EditorState): EditorState {
  const refs = selectedBeats(s);
  if (refs.length === 0) return s;
  const c = s.cursor;
  const st = withSong(s, (song) => {
    // Du dernier au premier pour garder des index valides.
    for (const r of [...refs].reverse()) song.tracks[c.track].bars[r.bar].voices[c.voice].beats.splice(r.beat, 1);
  });
  const first = refs[0];
  return { ...setCursor(st, { bar: first.bar, beat: first.beat }), anchor: null };
}

/**
 * Colle des temps au curseur, en les répartissant mesure par mesure : dès qu'une mesure est
 * pleine, la suite passe à la mesure suivante. Les silences de complément ne comptent pas
 * (c'est de la place libre). Une mesure suivante qui contient déjà de la musique n'est pas
 * écrasée : une mesure vide est insérée devant elle, et la musique existante est décalée.
 * Ce qui suivait le curseur dans sa mesure est replacé après le collage.
 */
export function pasteBeats(s: EditorState, beats: Beat[]): EditorState {
  if (beats.length === 0) return s;
  const c = s.cursor;
  const copies = cloneBeatsWithNewIds(beats).map((b) => {
    delete b.autoRest;
    return b;
  });
  let endBar = c.bar;
  let endBeat = 0;
  const st = withSong(s, (song) => {
    const voiceOf = (barIdx: number) => {
      const bar = song.tracks[c.track].bars[barIdx];
      ensureVoice(bar, c.voice);
      const v = bar.voices[c.voice];
      v.beats = v.beats.filter((b) => !b.autoRest); // place libre
      return v;
    };
    const insertEmptyBar = (at: number) => {
      const ref = song.masterBars[Math.max(0, at - 1)] as MasterBar;
      song.masterBars.splice(at, 0, createMasterBar(ref));
      for (const t of song.tracks) t.bars.splice(at, 0, createBar() as Draft<Bar>);
    };
    let barIdx = c.bar;
    let voice = voiceOf(barIdx);
    let insertAt = Math.min(c.beat, voice.beats.length);
    // La fin de la mesure de départ sera replacée après les temps collés.
    const tail = voice.beats.splice(insertAt);
    const queue = [...(copies as Draft<Beat>[]), ...tail];
    let pasted = 0;
    for (const beat of queue) {
      const cap = barCapacityTicks(song.masterBars[barIdx] as MasterBar);
      const used = voice.beats.reduce((sum, b) => sum + beatTicks(b), 0);
      if (used >= cap && insertAt > 0) {
        barIdx++;
        if (barIdx >= song.masterBars.length) insertEmptyBar(barIdx);
        else if (song.tracks[c.track].bars[barIdx].voices[c.voice]?.beats.some((b) => !b.autoRest)) insertEmptyBar(barIdx);
        voice = voiceOf(barIdx);
        insertAt = 0;
      }
      voice.beats.splice(insertAt, 0, beat);
      insertAt++;
      pasted++;
      if (pasted === copies.length) {
        endBar = barIdx;
        endBeat = insertAt - 1;
      }
    }
  });
  // Curseur sur le dernier temps collé.
  return { ...st, cursor: { ...c, bar: endBar, beat: endBeat }, anchor: null };
}

// ---------------------------------------------------------------- transposition

export interface TransposeOptions {
  /** Piste(s) concernée(s) ; par défaut toutes. */
  tracks?: number[];
  /** Restreindre à la sélection courante. */
  selectionOnly?: boolean;
  /** Frette maximale autorisée. */
  maxFret?: number;
}

/**
 * Transpose de `semitones` demi-tons. Si une note sort du manche,
 * elle est déplacée sur une autre corde libre quand c'est possible.
 */
export function transpose(s: EditorState, semitones: number, opts: TransposeOptions = {}): EditorState {
  const maxFret = opts.maxFret ?? 24;
  const selection = opts.selectionOnly ? new Set(selectedBeats(s).map((r) => `${r.bar}:${r.beat}`)) : null;
  const tracks = opts.selectionOnly ? [s.cursor.track] : opts.tracks ?? s.song.tracks.map((_, i) => i);
  return withSong(s, (song) => {
    for (const ti of tracks) {
      const t = song.tracks[ti];
      if (t.kind === 'drums') continue;
      t.bars.forEach((bar, bi) =>
        bar.voices.forEach((v, vi) =>
          v.beats.forEach((b, beatIdx) => {
            if (selection && (vi !== s.cursor.voice || !selection.has(`${bi}:${beatIdx}`))) return;
            const used = new Set<number>();
            const moved: Note[] = [];
            for (const n of b.notes) {
              const pitch = t.tuning[n.string - 1] + n.fret + semitones;
              let target = { string: n.string, fret: n.fret + semitones };
              if (target.fret < 0 || target.fret > maxFret || used.has(target.string)) {
                const alt = t.tuning
                  .map((open, i) => ({ string: i + 1, fret: pitch - open }))
                  .filter((o) => o.fret >= 0 && o.fret <= maxFret && !used.has(o.string))
                  .sort((x, y) => Math.abs(x.string - n.string) - Math.abs(y.string - n.string))[0];
                if (!alt) continue; // note impossible à placer : retirée
                target = alt;
              }
              used.add(target.string);
              moved.push({ ...(n as Note), string: target.string, fret: target.fret });
            }
            b.notes = moved.sort((x, y) => x.string - y.string) as Draft<Note>[];
          }),
        ),
      );
    }
  });
}

// ---------------------------------------------------------------- divers

export function updateSongMeta(s: EditorState, patch: Partial<Song['meta']>): EditorState {
  return withSong(s, (song) => {
    Object.assign(song.meta, patch);
  });
}

export function setSongTempo(s: EditorState, tempo: number): EditorState {
  return withSong(s, (song) => {
    song.tempo = Math.max(10, Math.min(400, Math.round(tempo)));
  });
}

/** Réverbération générale de la lecture (0 à 1). */
export function setSongReverb(s: EditorState, reverb: number, type?: ReverbType): EditorState {
  return withSong(s, (song) => {
    if (type) song.reverbType = type;
    song.reverb = Math.max(0, Math.min(1, Math.round(reverb * 100) / 100));
  });
}

export function replaceSong(s: EditorState, song: Song): EditorState {
  return { ...createEditorState(song), inputDuration: s.inputDuration };
}

// ------------------------------------------------------------ commentaires

/** Indice de la mesure commentée (-1 si elle a été supprimée). */
export function commentBarIndex(song: Song, c: SongComment): number {
  return song.masterBars.findIndex((mb) => mb.id === c.barId);
}

/** Commentaires par indice de mesure (non résolus et résolus). */
export function commentsByBar(song: Song): Map<number, SongComment[]> {
  const out = new Map<number, SongComment[]>();
  for (const c of song.comments ?? []) {
    const i = commentBarIndex(song, c);
    if (i < 0) continue;
    if (!out.has(i)) out.set(i, []);
    out.get(i)!.push(c);
  }
  return out;
}

/** Ajoute un commentaire sur une mesure. */
export function addComment(s: EditorState, barIndex: number, text: string, author: string, trackId?: string): EditorState {
  const t = text.trim();
  if (!t || !s.song.masterBars[barIndex]) return s;
  return withSong(s, (song) => {
    const mb = song.masterBars[barIndex];
    if (!mb.id) mb.id = uid('mb');
    (song.comments ??= []).push({ id: uid('c'), barId: mb.id, trackId, author: author.trim() || tl('Moi'), text: t, at: Date.now() });
  });
}

export function replyToComment(s: EditorState, id: string, text: string, author: string): EditorState {
  const t = text.trim();
  if (!t) return s;
  return withSong(s, (song) => {
    const c = song.comments?.find((x) => x.id === id);
    if (c) (c.replies ??= []).push({ author: author.trim() || tl('Moi'), text: t, at: Date.now() });
  });
}

export function setCommentResolved(s: EditorState, id: string, resolved: boolean): EditorState {
  return withSong(s, (song) => {
    const c = song.comments?.find((x) => x.id === id);
    if (c) c.resolved = resolved || undefined;
  });
}

export function editComment(s: EditorState, id: string, text: string): EditorState {
  const t = text.trim();
  if (!t) return s;
  return withSong(s, (song) => {
    const c = song.comments?.find((x) => x.id === id);
    if (c) c.text = t;
  });
}

export function deleteComment(s: EditorState, id: string): EditorState {
  return withSong(s, (song) => {
    if (!song.comments) return;
    song.comments = song.comments.filter((x) => x.id !== id);
    if (!song.comments.length) delete song.comments;
  });
}

/**
 * Ajoute à ce morceau les commentaires et réponses d'une autre copie du même morceau
 * (reçue d'un musicien du groupe), sans doublons. Les commentaires dont la mesure
 * n'existe pas ici sont gardés et signalés comme « mesure introuvable ».
 */
export function mergeComments(s: EditorState, other: Song): { state: EditorState; added: number; replies: number } {
  let added = 0;
  let replies = 0;
  const state = withSong(s, (song) => {
    const mine = (song.comments ??= []);
    // Les mesures de l'autre copie sont retrouvées par identifiant, sinon par position.
    for (const c of other.comments ?? []) {
      const existing = mine.find((x) => x.id === c.id);
      if (existing) {
        const have = new Set((existing.replies ?? []).map((r) => `${r.author}|${r.at}|${r.text}`));
        for (const r of c.replies ?? []) {
          if (!have.has(`${r.author}|${r.at}|${r.text}`)) {
            (existing.replies ??= []).push({ ...r });
            replies++;
          }
        }
        existing.replies?.sort((a, b) => a.at - b.at);
        if (c.resolved) existing.resolved = true;
        continue;
      }
      let barId = c.barId;
      if (!song.masterBars.some((mb) => mb.id === barId)) {
        const idx = other.masterBars.findIndex((mb) => mb.id === c.barId);
        const here = song.masterBars[idx];
        if (here) {
          if (!here.id) here.id = c.barId;
          barId = here.id;
        }
      }
      mine.push({ ...structuredClone(c), barId });
      added++;
    }
    if (!mine.length) delete song.comments;
  });
  return { state, added, replies };
}

export { uid };

// ---------------------------------------------------------------- mesures complètes

/** Silences alignés sur les temps pour aller de `start` à `end` ticks (noire, puis blanche…). */
function restsBetween(start: number, end: number): Beat[] {
  const out: Beat[] = [];
  const sizes = ([1, 2, 4, 8, 16, 32, 64] as Duration[]).map((d) => ({ d, t: beatTicks({ duration: d, dots: 0 }) }));
  let pos = start;
  let guard = 0;
  while (end - pos >= sizes[sizes.length - 1].t && guard++ < 64) {
    const fit = sizes.filter((x) => x.t <= end - pos);
    const aligned = fit.find((x) => pos % x.t === 0) ?? fit[0];
    out.push({ ...createBeat(aligned.d), autoRest: true });
    pos += aligned.t;
  }
  return out;
}

/**
 * Complète chaque mesure par des silences automatiques pour que son total soit juste :
 * on retire les anciens silences automatiques, puis on comble ce qui manque à la fin.
 * Une mesure trop longue reste trop longue (rien n'est supprimé de ce qu'on a écrit).
 * Les voix 2 à 4 ne sont complétées que si elles contiennent quelque chose.
 * Le curseur et la sélection suivent les temps qui ont bougé.
 */
export function completeBars(s: EditorState): EditorState {
  type Change = { t: number; b: number; v: number; beats: Beat[]; map: (i: number) => number };
  const changes: Change[] = [];
  s.song.tracks.forEach((track, t) => {
    track.bars.forEach((bar, b) => {
      const mb = s.song.masterBars[b];
      if (!mb || mb.anacrusis) return;
      const cap = barCapacityTicks(mb);
      bar.voices.forEach((voice, v) => {
        const real = voice.beats.filter((x) => !x.autoRest);
        if (v > 0 && real.length === 0) {
          if (voice.beats.length) changes.push({ t, b, v, beats: [], map: () => 0 });
          return;
        }
        const used = real.reduce((n, x) => n + beatTicks(x), 0);
        const fill = used < cap ? restsBetween(used, cap) : [];
        const old = voice.beats.filter((x) => x.autoRest);
        const same = old.length === fill.length && old.every((x, i) => x.duration === fill[i].duration && x.dots === 0 && !x.tuplet) && voice.beats.slice(real.length).every((x) => x.autoRest);
        if (same) return;
        // Position d'un ancien indice dans la nouvelle liste.
        const realBefore = (i: number) => voice.beats.slice(0, i).filter((x) => !x.autoRest).length;
        changes.push({ t, b, v, beats: [...real, ...fill], map: (i) => realBefore(i) });
      });
    });
  });
  if (!changes.length) return s;
  const st = withSong(s, (song) => {
    for (const ch of changes) song.tracks[ch.t].bars[ch.b].voices[ch.v].beats = ch.beats as Draft<Beat>[];
  });
  const remap = (c: Cursor): Cursor => {
    const ch = changes.find((x) => x.t === c.track && x.b === c.bar && x.v === c.voice);
    return ch ? { ...c, beat: ch.map(c.beat) } : c;
  };
  return { ...st, cursor: remap(s.cursor), anchor: s.anchor ? remap(s.anchor) : null };
}

// ---------------------------------------------------------------- mesures trop longues

/**
 * Donne à la mesure la signature de ce qui y est écrit : 5 noires en 4/4 → 5/4,
 * 4 noires et une croche → 9/8. Seule cette mesure change (la suivante garde sa signature) ;
 * les pistes plus courtes y seront complétées par des silences.
 */
export function fitTimeSignatureToContent(s: EditorState, barIndex: number): EditorState {
  const mb = s.song.masterBars[barIndex];
  if (!mb) return s;
  const ticks = barPlaybackTicks(s.song, barIndex);
  if (ticks <= barCapacityTicks(mb)) return s;
  for (const den of [mb.timeSignature[1], 4, 8, 16, 32].filter((d) => d >= mb.timeSignature[1])) {
    const unit = (PPQ * 4) / den;
    if (ticks % unit === 0) return updateMasterBar(s, barIndex, { timeSignature: [ticks / unit, den] }, false);
  }
  return s;
}

/** Signature que prendrait la mesure avec fitTimeSignatureToContent (pour le libellé du menu). */
export function contentTimeSignature(song: Song, barIndex: number): [number, number] | null {
  const mb = song.masterBars[barIndex];
  if (!mb) return null;
  const ticks = barPlaybackTicks(song, barIndex);
  if (ticks <= barCapacityTicks(mb)) return null;
  for (const den of [mb.timeSignature[1], 4, 8, 16, 32].filter((d) => d >= mb.timeSignature[1])) {
    const unit = (PPQ * 4) / den;
    if (ticks % unit === 0) return [ticks / unit, den];
  }
  return null;
}

/** Temps de même contenu, d'une durée donnée (en ticks) : les notes sont liées à celles d'avant si `tied`. */
function beatsOfLength(model: Draft<Beat>, ticks: number, tied: boolean): Draft<Beat>[] {
  return ticksToDurations(ticks).map((d, i) => {
    const b = createBeat(d.duration) as Draft<Beat>;
    b.dots = d.dots as 0 | 1;
    const tie = tied || i > 0;
    b.notes = model.notes.map((n) => (tie ? { ...n, tie: true, effects: {} } : { ...n, effects: { ...n.effects } })) as Draft<Beat>['notes'];
    if (!tie) b.effects = { ...model.effects };
    return b;
  });
}

/**
 * Reporte ce qui dépasse de la mesure au début de la mesure suivante, dans cette piste
 * seulement. Une note à cheval sur la barre est coupée en deux et liée. Si la mesure
 * suivante déborde à son tour, ses silences de fin absorbent le surplus ; sinon on
 * recommence plus loin, et une mesure est ajoutée à la fin du morceau s'il le faut.
 */
export function spillOverflow(s: EditorState, trackIndex: number, barIndex: number): EditorState {
  return withSong(s, (song) => {
    const track = song.tracks[trackIndex];
    if (!track) return;
    const voices = track.bars[barIndex]?.voices.length ?? 0;
    for (let v = 0; v < voices; v++) {
      for (let b = barIndex; b < song.masterBars.length; b++) {
        const cap = barCapacityTicks(song.masterBars[b] as MasterBar);
        ensureVoice(track.bars[b], v);
        const voice = track.bars[b].voices[v];
        if (voiceTicks(voice as never) <= cap) break;
        // Les silences automatiques ne sont que du remplissage : ils cèdent la place en premier.
        voice.beats = voice.beats.filter((x) => !x.autoRest);
        if (b > barIndex) absorbTrailingRests(voice.beats, voiceTicks(voice as never) - cap);
        if (voiceTicks(voice as never) <= cap) break;
        // Découpe à la barre de mesure.
        const keep: Draft<Beat>[] = [];
        const moved: Draft<Beat>[] = [];
        let pos = 0;
        for (const beat of voice.beats) {
          const len = beatTicks(beat);
          if (pos + len <= cap) keep.push(beat);
          else if (pos >= cap || beat.tuplet) moved.push(beat);
          else {
            keep.push(...beatsOfLength(beat, cap - pos, false));
            moved.push(...beatsOfLength(beat, pos + len - cap, true));
          }
          pos += len;
        }
        voice.beats = keep;
        if (b + 1 >= song.masterBars.length) {
          song.masterBars.push(createMasterBar(song.masterBars[b] as MasterBar) as Draft<MasterBar>);
          for (const t of song.tracks) t.bars.push(createBar() as Draft<Bar>);
        }
        ensureVoice(track.bars[b + 1], v);
        const next = track.bars[b + 1].voices[v];
        next.beats = [...moved, ...next.beats.filter((x) => !x.autoRest)];
      }
    }
  });
}

/** Retire ou raccourcit les silences de fin d'une voix pour gagner `excess` ticks (au plus). */
function absorbTrailingRests(beats: Draft<Beat>[], excess: number) {
  while (excess > 0 && beats.length && beats[beats.length - 1].notes.length === 0) {
    const last = beats.pop()!;
    const len = beatTicks(last);
    if (len > excess) {
      beats.push(...beatsOfLength(last, len - excess, false));
      excess = 0;
    } else excess -= len;
  }
}
