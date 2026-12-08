/**
 * Import MIDI (Standard MIDI File, types 0, 1 et 2).
 *
 * Étapes :
 *  1. lecture des pistes (statut courant, méta-événements, SysEx) ;
 *  2. une piste Guitar Lab par couple (piste MIDI, canal) contenant des notes ;
 *  3. quantification par noire : grille droite (doubles croches, ou triples croches si le
 *     fichier est exact) ou ternaire (croches de triolet, ou doubles de triolet si exact) ;
 *  4. découpe en temps (liaisons aux barres de mesure et autour des noires en triolets) ;
 *  5. placement des notes et accords sur les cordes (main la plus stable possible) ;
 *  6. tempo, signatures, armures et repères (marqueurs) mesure par mesure ;
 *     nuance par mesure d'après la vélocité médiane, accents sur les notes nettement plus fortes.
 */
import type { Bar, Beat, Duration, Dynamic, InstrumentKind, MasterBar, Note, Song, Track, Tuplet } from '../model';
import { FORMAT_VERSION } from '../model';
import { GM_PROGRAMS, INSTRUMENT_PRESETS, instrumentKindFromProgram, TRACK_COLORS } from '../instruments';
import { ALL_TUNINGS } from '../pitch';
import { createBar, createMasterBar, createTrack, uid } from '../factory';
import { barCapacityTicks, PPQ, ticksToDurations } from '../timing';
import { tl } from '../i18n';

// ---------------------------------------------------------------------------
// 1. Lecture du fichier
// ---------------------------------------------------------------------------

interface RawNote {
  tick: number;
  end: number;
  pitch: number;
  velocity: number;
  channel: number;
  track: number;
}

interface TimedValue<T> {
  tick: number;
  value: T;
}

interface ParsedMidi {
  format: number;
  notes: RawNote[];
  tempos: TimedValue<number>[]; // BPM
  timeSignatures: TimedValue<[number, number]>[];
  keySignatures: TimedValue<{ sf: number; minor: boolean }>[];
  markers: TimedValue<string>[];
  trackNames: string[];
  copyright?: string;
  /** Changements de programme par canal (0-15). */
  programs: Array<TimedValue<number>[]>;
  /** Volume (CC7) et panoramique (CC10) initiaux par canal. */
  volumes: Array<number | undefined>;
  pans: Array<number | undefined>;
  /** Dernier tick du fichier (déjà ramené à PPQ = 960). */
  lastTick: number;
}

class Reader {
  pos = 0;
  constructor(readonly b: Uint8Array) {}
  get eof() {
    return this.pos >= this.b.length;
  }
  u8() {
    if (this.pos >= this.b.length) throw new Error(tl('fichier MIDI tronqué'));
    return this.b[this.pos++];
  }
  u16() {
    return (this.u8() << 8) | this.u8();
  }
  u32() {
    return ((this.u8() << 24) >>> 0) + (this.u8() << 16) + (this.u8() << 8) + this.u8();
  }
  vlq() {
    let v = 0;
    for (let i = 0; i < 4; i++) {
      const c = this.u8();
      v = (v << 7) | (c & 0x7f);
      if (!(c & 0x80)) return v;
    }
    return v;
  }
  str(n: number) {
    const bytes = this.b.subarray(this.pos, this.pos + n);
    this.pos += n;
    return decodeText(bytes);
  }
  tag() {
    return String.fromCharCode(this.u8(), this.u8(), this.u8(), this.u8());
  }
}

/** UTF-8 si valide, sinon Latin-1 (fréquent dans les vieux fichiers). */
function decodeText(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/\0/g, '').trim();
  } catch {
    return String.fromCharCode(...bytes).replace(/\0/g, '').trim();
  }
}

export function isMidiFile(bytes: Uint8Array): boolean {
  if (bytes.length < 14) return false;
  const head = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  // RIFF-MIDI (.rmi) : l'en-tête MThd est un peu plus loin.
  return head === 'MThd' || (head === 'RIFF' && findMThd(bytes) >= 0);
}

function findMThd(bytes: Uint8Array): number {
  for (let i = 0; i + 4 <= Math.min(bytes.length, 64); i++) {
    if (bytes[i] === 0x4d && bytes[i + 1] === 0x54 && bytes[i + 2] === 0x68 && bytes[i + 3] === 0x64) return i;
  }
  return -1;
}

export function parseMidi(bytes: Uint8Array): ParsedMidi {
  const start = findMThd(bytes);
  if (start < 0) throw new Error(tl('ce n’est pas un fichier MIDI (en-tête MThd absent)'));
  const r = new Reader(bytes);
  r.pos = start + 4;
  const headerLen = r.u32();
  const format = r.u16();
  const trackCount = r.u16();
  const division = r.u16();
  r.pos = start + 8 + headerLen;
  // Division SMPTE (rare) : on la convertit en ticks par noire à 120 BPM.
  const filePpq = division & 0x8000 ? Math.max(1, ((256 - (division >> 8)) * (division & 0xff)) / 2) : division || 480;
  const scale = (t: number) => Math.round((t * PPQ) / filePpq);

  const out: ParsedMidi = {
    format,
    notes: [],
    tempos: [],
    timeSignatures: [],
    keySignatures: [],
    markers: [],
    trackNames: [],
    programs: Array.from({ length: 16 }, () => []),
    volumes: Array(16).fill(undefined),
    pans: Array(16).fill(undefined),
    lastTick: 0,
  };
  // Format 2 : pistes indépendantes jouées l'une après l'autre.
  let trackOffset = 0;

  for (let ti = 0; ti < trackCount && !r.eof; ti++) {
    let tag: string;
    let len: number;
    // On saute les blocs inconnus.
    for (;;) {
      if (r.pos + 8 > bytes.length) return finish(out);
      tag = r.tag();
      len = r.u32();
      if (tag === 'MTrk') break;
      r.pos += len;
    }
    const end = Math.min(bytes.length, r.pos + len);
    let tick = 0;
    let status = 0;
    const open = new Map<number, Array<{ tick: number; velocity: number }>>();
    let maxTick = 0;
    while (r.pos < end) {
      tick += r.vlq();
      let b = r.u8();
      if (b < 0x80) {
        // Statut courant.
        if (!status) continue;
        r.pos--;
        b = status;
      } else if (b < 0xf0) status = b;
      const abs = scale(tick) + trackOffset;
      maxTick = Math.max(maxTick, abs);
      const type = b & 0xf0;
      const ch = b & 0x0f;
      if (b === 0xff) {
        const meta = r.u8();
        const l = r.vlq();
        const p = r.pos;
        if (meta === 0x51 && l >= 3) {
          const us = (r.u8() << 16) | (r.u8() << 8) | r.u8();
          if (us > 0) out.tempos.push({ tick: abs, value: Math.min(1000, Math.max(10, 60_000_000 / us)) });
        } else if (meta === 0x58 && l >= 2) {
          const num = r.u8();
          const den = 2 ** r.u8();
          if (num > 0 && num <= 64 && den >= 1 && den <= 64) out.timeSignatures.push({ tick: abs, value: [num, den] });
        } else if (meta === 0x59 && l >= 2) {
          const sf = (r.u8() << 24) >> 24;
          const mi = r.u8();
          if (sf >= -7 && sf <= 7) out.keySignatures.push({ tick: abs, value: { sf, minor: mi === 1 } });
        } else if (meta === 0x03) {
          out.trackNames[ti] ??= r.str(l);
        } else if (meta === 0x02) {
          out.copyright ??= r.str(l);
        } else if (meta === 0x06) {
          const text = r.str(l);
          if (text) out.markers.push({ tick: abs, value: text });
        } else if (meta === 0x2f) {
          r.pos = p + l;
          break;
        }
        r.pos = p + l;
        status = 0;
      } else if (b === 0xf0 || b === 0xf7) {
        r.pos += r.vlq();
        status = 0;
      } else if (type === 0x90 || type === 0x80) {
        const pitch = r.u8() & 0x7f;
        const vel = r.u8() & 0x7f;
        const key = (ch << 7) | pitch;
        if (type === 0x90 && vel > 0) {
          const stack = open.get(key) ?? [];
          stack.push({ tick: abs, velocity: vel });
          open.set(key, stack);
        } else {
          const on = open.get(key)?.shift();
          if (on) out.notes.push({ tick: on.tick, end: abs, pitch, velocity: on.velocity, channel: ch, track: ti });
        }
      } else if (type === 0xa0 || type === 0xe0) {
        r.pos += 2;
      } else if (type === 0xb0) {
        const cc = r.u8();
        const v = r.u8();
        if (cc === 7 && out.volumes[ch] === undefined) out.volumes[ch] = v;
        if (cc === 10 && out.pans[ch] === undefined) out.pans[ch] = v;
      } else if (type === 0xc0) {
        out.programs[ch].push({ tick: abs, value: r.u8() & 0x7f });
      } else if (type === 0xd0) {
        r.pos += 1;
      } else {
        // Message système inattendu : 0 ou 1 octet de données, on continue.
        status = 0;
      }
    }
    // Notes jamais relâchées : fin de piste.
    for (const [key, stack] of open) {
      for (const on of stack) out.notes.push({ tick: on.tick, end: Math.max(maxTick, on.tick + PPQ / 4), pitch: key & 0x7f, velocity: on.velocity, channel: key >> 7, track: ti });
    }
    out.lastTick = Math.max(out.lastTick, maxTick);
    r.pos = end;
    if (format === 2) trackOffset = out.lastTick;
  }
  return finish(out);
}

function finish(p: ParsedMidi): ParsedMidi {
  const byTick = <T>(a: TimedValue<T>, b: TimedValue<T>) => a.tick - b.tick;
  p.tempos.sort(byTick);
  p.timeSignatures.sort(byTick);
  p.keySignatures.sort(byTick);
  p.markers.sort(byTick);
  p.notes.sort((a, b) => a.tick - b.tick || b.pitch - a.pitch);
  for (const n of p.notes) p.lastTick = Math.max(p.lastTick, n.end);
  return p;
}

// ---------------------------------------------------------------------------
// 2. Quantification
// ---------------------------------------------------------------------------

/** Pas de grille dans une noire : 240 = double croche, 120 = triple, 320 = croche de triolet, 160 = double de triolet. */
type Grid = 120 | 160 | 240 | 320;
const isTriplet = (g: Grid) => g === 160 || g === 320;

function chooseGrids(ticks: Array<{ t: number; w: number }>, quarters: number): Grid[] {
  const buckets: Array<Array<{ t: number; w: number }>> = Array.from({ length: quarters + 1 }, () => []);
  for (const x of ticks) {
    const q = Math.min(quarters, Math.max(0, Math.floor((x.t + 30) / PPQ)));
    buckets[q].push(x);
  }
  const err = (xs: Array<{ t: number; w: number }>, g: number) =>
    xs.reduce((s, x) => {
      const m = ((x.t % g) + g) % g;
      return s + Math.min(m, g - m) * x.w;
    }, 0);
  return buckets.map((xs): Grid => {
    if (xs.length === 0) return 240;
    const e240 = err(xs, 240);
    const e320 = err(xs, 320);
    if (e240 === 0) return 240;
    if (e320 === 0) return 320;
    if (err(xs, 120) === 0) return 120;
    if (err(xs, 160) === 0) return 160;
    // Jeu enregistré (imprécis) : ternaire seulement s'il colle nettement mieux.
    return e320 < e240 * 0.6 ? 320 : 240;
  });
}

// ---------------------------------------------------------------------------
// 3. Placement sur les cordes
// ---------------------------------------------------------------------------

interface Pos {
  string: number;
  fret: number;
}

/**
 * Place un accord (hauteurs distinctes) sur des cordes différentes.
 * Coût : écart entre frettes, déplacement de la main depuis l'accord précédent, frettes hautes.
 * Une note impossible à placer vaut `null`.
 */
export function placeChord(pitches: number[], tuning: number[], capo: number, maxFret: number, hand: number): Array<Pos | null> {
  const options = pitches.map((p) => {
    const o: Pos[] = [];
    tuning.forEach((open, i) => {
      const f = p - open - capo;
      if (f >= 0 && f <= maxFret) o.push({ string: i + 1, fret: f });
    });
    return o;
  });
  const order = pitches.map((_, i) => i).sort((a, b) => options[a].length - options[b].length);
  let best: Array<Pos | null> = pitches.map(() => null);
  let bestCost = Infinity;
  const cur: Array<Pos | null> = pitches.map(() => null);
  const used = new Set<number>();
  let steps = 0;
  const cost = (dropped: number) => {
    const fretted = cur.filter((p): p is Pos => !!p && p.fret > 0).map((p) => p.fret);
    let c = dropped * 100;
    if (fretted.length) {
      const lo = Math.min(...fretted);
      const hi = Math.max(...fretted);
      const span = hi - lo;
      c += span * 2 + Math.max(0, span - 3) * 12;
      c += Math.abs((lo + hi) / 2 - hand) * (hand > 0 ? 0.6 : 0.15);
      c += fretted.reduce((s, f) => s + f, 0) * 0.04;
    }
    return c;
  };
  const go = (k: number, dropped: number) => {
    if (++steps > 20_000 || dropped * 100 >= bestCost) return;
    if (k === order.length) {
      const c = cost(dropped);
      if (c < bestCost) {
        bestCost = c;
        best = cur.slice();
      }
      return;
    }
    const i = order[k];
    for (const o of options[i]) {
      if (used.has(o.string)) continue;
      used.add(o.string);
      cur[i] = o;
      go(k + 1, dropped);
      used.delete(o.string);
      cur[i] = null;
    }
    go(k + 1, dropped + 1);
  };
  go(0, 0);
  return best;
}

// ---------------------------------------------------------------------------
// 4. Construction du morceau
// ---------------------------------------------------------------------------

export interface MidiImportReport {
  song: Song;
  /** Notes lues dans le fichier. */
  notes: number;
  /** Notes impossibles à placer (trop de notes simultanées pour les cordes, hors tessiture). */
  dropped: number;
  /** Notes déplacées d'une ou plusieurs octaves pour tenir sur l'instrument. */
  transposed: number;
  /** Au moins un passage en triolets reconnu. */
  triplets: boolean;
}

const VELOCITY_DYNAMICS: Array<[number, Dynamic]> = [
  [28, 'ppp'], [43, 'pp'], [57, 'p'], [72, 'mp'], [88, 'mf'], [104, 'f'], [120, 'ff'], [128, 'fff'],
];
const dynamicOf = (v: number): Dynamic => VELOCITY_DYNAMICS.find(([max]) => v < max)![1];
const median = (v: number[]) => {
  const s = [...v].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

const tuningById = (id: string) => ALL_TUNINGS.find((t) => t.id === id)!.pitches;

interface Group {
  tick: number;
  notes: Array<{ pitch: number; end: number; velocity: number; pos: Pos }>;
}

interface Segment {
  start: number;
  len: number;
  /** Indice du groupe joué (null = silence), et si c'est une prolongation liée. */
  group: Group | null;
  tie: boolean;
  letRing: boolean;
}

export function importMidiReport(bytes: Uint8Array, opts: { title?: string } = {}): MidiImportReport {
  const midi = parseMidi(bytes);
  if (midi.notes.length === 0) throw new Error(tl('le fichier MIDI ne contient aucune note'));

  trimLeadingSilence(midi);

  // --- Mesures --------------------------------------------------------------
  const masterBars: MasterBar[] = [];
  const barStarts: number[] = [];
  const firstTempo = [...midi.tempos].reverse().find((t) => t.tick <= 0)?.value ?? midi.tempos[0]?.value ?? 120;
  const songTempo = Math.round(firstTempo);
  {
    let tick = 0;
    let ts: [number, number] = [4, 4];
    let key = { sf: 0, minor: false };
    let tempo = songTempo;
    let tsi = 0;
    let ksi = 0;
    let mi = 0;
    while (tick < midi.lastTick - PPQ / 8 || masterBars.length === 0) {
      while (tsi < midi.timeSignatures.length && midi.timeSignatures[tsi].tick <= tick) ts = midi.timeSignatures[tsi++].value;
      while (ksi < midi.keySignatures.length && midi.keySignatures[ksi].tick <= tick) key = midi.keySignatures[ksi++].value;
      const mb = createMasterBar();
      mb.timeSignature = [...ts];
      mb.keySignature = key.sf;
      mb.keyMode = key.minor ? 'minor' : 'major';
      const cap = barCapacityTicks(mb);
      // Tempo en vigueur au début de la mesure (un léger retard de l'événement est toléré).
      const t = [...midi.tempos].reverse().find((e) => e.tick <= tick + cap / 8);
      const bpm = Math.round(t?.value ?? songTempo);
      if (bpm !== tempo) {
        mb.tempo = bpm;
        tempo = bpm;
      }
      // Repère (marqueur) le plus proche du début de la mesure.
      while (mi < midi.markers.length && midi.markers[mi].tick < tick + cap - cap / 8) {
        mb.section = { marker: '', text: midi.markers[mi++].value.slice(0, 40) };
      }
      masterBars.push(mb);
      barStarts.push(tick);
      tick += cap;
      if (masterBars.length > 5000) break;
    }
  }
  const songEnd = barStarts[barStarts.length - 1] + barCapacityTicks(masterBars[masterBars.length - 1]);
  const barIndexAt = (t: number) => {
    let lo = 0;
    let hi = barStarts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (barStarts[mid] <= t) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  };

  // --- Pistes ---------------------------------------------------------------
  const byKey = new Map<string, RawNote[]>();
  for (const n of midi.notes) {
    const k = midi.format === 0 || midi.format === 2 ? `c${n.channel}` : `${n.track}:${n.channel}`;
    if (!byKey.has(k)) byKey.set(k, []);
    byKey.get(k)!.push(n);
  }
  const channelsPerTrack = new Map<number, Set<number>>();
  for (const n of midi.notes) {
    if (!channelsPerTrack.has(n.track)) channelsPerTrack.set(n.track, new Set());
    channelsPerTrack.get(n.track)!.add(n.channel);
  }

  let dropped = 0;
  let transposed = 0;
  let anyTriplet = false;
  const quarters = Math.ceil(songEnd / PPQ);
  const tracks: Track[] = [];
  const usedChannels = new Set<number>();

  for (const [, raw] of byKey) {
    const channel = raw[0].channel;
    const isDrums = channel === 9;
    const progEvents = midi.programs[channel];
    const program = ([...progEvents].reverse().find((p) => p.tick <= raw[0].tick) ?? progEvents[0])?.value ?? 0;
    const minPitch = Math.min(...raw.map((n) => n.pitch));
    const maxPitch = Math.max(...raw.map((n) => n.pitch));
    let kind: InstrumentKind = instrumentKindFromProgram(program, isDrums);

    // Instrument et accordage.
    let presetId = 'piano';
    let tuning: number[];
    let maxFret = 24;
    if (kind === 'guitar') {
      presetId = program === 24 ? 'ag-nylon' : program === 25 ? 'ag-steel' : program === 29 ? 'eg-drive' : program === 30 ? 'eg-dist' : 'eg-clean';
      tuning = tuningById(minPitch >= 40 ? 'standard' : minPitch >= 35 ? '7-standard' : '8-standard');
    } else if (kind === 'bass') {
      presetId = program === 34 ? 'bass-pick' : program === 36 || program === 37 ? 'bass-slap' : 'bass-finger';
      tuning = tuningById(minPitch >= 28 ? 'bass-4' : 'bass-5');
    } else if (kind === 'drums') {
      presetId = 'drums';
      tuning = [64, 59, 55, 50, 45, 40];
      maxFret = 127;
    } else {
      // Clavier, vents, voix… : cordes « virtuelles » pour couvrir la tessiture (portée seule).
      presetId = kind === 'voice' ? 'voice' : kind === 'strings' ? 'strings' : kind === 'synth' ? (program >= 88 ? 'synth-pad' : 'synth-lead') : 'piano';
      // Les cordes partent sous la note la plus grave pour que chaque note ait plusieurs cordes possibles.
      maxFret = 36;
      const n = Math.min(10, Math.max(6, maxPolyphony(raw)));
      const top = Math.max(minPitch, maxPitch - maxFret);
      const low = Math.max(0, Math.min(minPitch, top - (n - 1) * 5));
      const step = Math.max(1, Math.ceil((top - low) / (n - 1)));
      tuning = Array.from({ length: n }, (_, i) => low + (n - 1 - i) * step);
    }
    if (kind === 'other' && !isDrums) kind = 'keys';

    // Grille par noire, d'après les attaques (poids 1) et les fins (poids ½).
    const grids = chooseGrids(raw.flatMap((n) => [{ t: n.tick, w: 1 }, { t: n.end, w: 0.5 }]), quarters);
    const gridAt = (t: number) => grids[Math.min(grids.length - 1, Math.max(0, Math.floor(t / PPQ)))];
    const snap = (t: number) => {
      const g = gridAt(t + 30);
      return Math.max(0, Math.round(t / g) * g);
    };
    if (grids.some(isTriplet)) anyTriplet = true;

    // Groupes de notes attaquées ensemble.
    const groupMap = new Map<number, Map<number, { pitch: number; end: number; velocity: number }>>();
    for (const n of raw) {
      const t = Math.min(snap(n.tick), songEnd - 60);
      let e = Math.min(snap(n.end), songEnd);
      if (e <= t) e = t + gridAt(t);
      if (!groupMap.has(t)) groupMap.set(t, new Map());
      const g = groupMap.get(t)!;
      const prev = g.get(n.pitch);
      if (!prev || prev.end < e) g.set(n.pitch, { pitch: n.pitch, end: e, velocity: Math.max(prev?.velocity ?? 0, n.velocity) });
    }
    const groups: Group[] = [];
    let hand = 0;
    for (const t of [...groupMap.keys()].sort((a, b) => a - b)) {
      const notes = [...groupMap.get(t)!.values()].sort((a, b) => b.pitch - a.pitch);
      const g: Group = { tick: t, notes: [] };
      if (isDrums) {
        for (const n of notes) g.notes.push({ ...n, pos: { string: 1, fret: n.pitch } });
      } else {
        // Trop de notes pour les cordes : on garde la basse et les plus aiguës.
        let keep = notes;
        if (keep.length > tuning.length) {
          dropped += keep.length - tuning.length;
          keep = [...notes.slice(0, tuning.length - 1), notes[notes.length - 1]];
        }
        // Hors tessiture : déplacement par octaves.
        const lo = tuning[tuning.length - 1];
        const hi = tuning[0] + maxFret;
        const pitches = keep.map((n) => {
          let p = n.pitch;
          while (p < lo) p += 12;
          while (p > hi) p -= 12;
          if (p !== n.pitch) transposed++;
          return p;
        });
        // Deux notes ramenées à la même hauteur : une seule suffit.
        const unique = [...new Set(pitches)];
        const placed = placeChord(unique, tuning, 0, maxFret, hand);
        keep.forEach((n, i) => {
          const pos = placed[unique.indexOf(pitches[i])];
          if (!pos || g.notes.some((x) => x.pos.string === pos.string)) {
            if (!pos) dropped++;
            return;
          }
          g.notes.push({ ...n, pitch: pitches[i], pos });
        });
        const fretted = g.notes.map((n) => n.pos.fret).filter((f) => f > 0);
        if (fretted.length) hand = (Math.min(...fretted) + Math.max(...fretted)) / 2;
      }
      if (g.notes.length) groups.push(g);
    }

    // Segments : notes (avec prolongations liées) et silences.
    const regions: Array<{ start: number; end: number; group: Group | null; letRing: boolean }> = [];
    let cursor = 0;
    groups.forEach((g, i) => {
      if (g.tick > cursor) regions.push({ start: cursor, end: g.tick, group: null, letRing: false });
      const next = groups[i + 1]?.tick ?? Infinity;
      const noteEnd = Math.max(...g.notes.map((n) => n.end));
      const sound = Math.min(noteEnd, next, songEnd);
      // Note qui sonne nettement au-delà de l'attaque suivante : « laisser sonner » (guitare, basse).
      const ring = (kind === 'guitar' || kind === 'bass') && noteEnd - next >= PPQ / 2;
      regions.push({ start: g.tick, end: sound, group: g, letRing: ring });
      cursor = sound;
    });
    if (cursor < songEnd) regions.push({ start: cursor, end: songEnd, group: null, letRing: false });

    // Points de coupe : barres de mesure et bords des noires en triolets.
    const cuts = new Set<number>(barStarts);
    grids.forEach((g, q) => {
      if (isTriplet(g)) {
        cuts.add(q * PPQ);
        cuts.add((q + 1) * PPQ);
      }
    });
    const cutList = [...cuts].filter((c) => c <= songEnd).sort((a, b) => a - b);

    const segments: Segment[] = [];
    let ci = 0;
    for (const reg of regions) {
      let s = reg.start;
      let first = true;
      while (ci < cutList.length && cutList[ci] <= s) ci++;
      let k = ci;
      while (s < reg.end) {
        const stop = Math.min(reg.end, k < cutList.length ? cutList[k] : Infinity);
        segments.push({ start: s, len: stop - s, group: reg.group, tie: !first, letRing: reg.letRing });
        first = false;
        s = stop;
        k++;
      }
    }

    // Nuance par mesure (vélocité médiane), accents.
    const barVel: number[][] = masterBars.map(() => []);
    for (const g of groups) for (const n of g.notes) barVel[barIndexAt(g.tick)].push(n.velocity);
    const barMedian = barVel.map((v) => (v.length ? median(v) : 0));
    // Nuance stable : on ne change que pour un écart net (2 crans) ou un écart d'un cran qui dure 2 mesures.
    const ORDER = VELOCITY_DYNAMICS.map(([, d]) => d);
    const levels = barMedian.map((m) => (m ? ORDER.indexOf(dynamicOf(m)) : -1));
    const barDyn: Array<Dynamic | null> = [];
    {
      let cur = ORDER.indexOf('f');
      levels.forEach((l, i) => {
        if (l < 0) return barDyn.push(null);
        const nextL = levels.slice(i + 1).find((x) => x >= 0) ?? l;
        if (Math.abs(l - cur) >= 2 || (l !== cur && Math.sign(nextL - cur) === Math.sign(l - cur) && nextL !== cur)) cur = l;
        barDyn.push(ORDER[cur]);
      });
    }

    const bars: Bar[] = masterBars.map(() => createBar());
    let currentDyn: Dynamic = 'f';
    const dynDone = new Set<number>();
    for (const seg of segments) {
      const bi = barIndexAt(seg.start);
      const beats = toBeats(seg.len, isTriplet(gridAt(seg.start)));
      beats.forEach((d, j) => {
        const beat: Beat = { id: uid('b'), duration: d.duration, dots: d.dots, notes: [], effects: {} };
        if (d.tuplet) beat.tuplet = d.tuplet;
        if (seg.group) {
          const tied = seg.tie || j > 0;
          for (const n of seg.group.notes) {
            const note: Note = { string: n.pos.string, fret: n.pos.fret, effects: {} };
            if (tied) note.tie = true;
            else {
              if (seg.letRing) note.effects.letRing = true;
              if (!isDrums && barMedian[bi] && n.velocity >= Math.max(100, barMedian[bi] + 30)) note.effects.accent = 'normal';
            }
            beat.notes.push(note);
          }
          beat.notes.sort((a, b) => a.string - b.string);
          if (!tied && !dynDone.has(bi) && barDyn[bi]) {
            dynDone.add(bi);
            const dyn = barDyn[bi]!;
            if (dyn !== currentDyn) {
              beat.effects.dynamic = dyn;
              currentDyn = dyn;
            }
          }
        }
        bars[bi].voices[0].beats.push(beat);
      });
    }

    const index = tracks.length;
    const t = createTrack(masterBars.length, { presetId, index });
    t.bars = bars;
    t.kind = kind;
    t.program = program;
    t.tuning = tuning;
    if (kind !== 'guitar' && kind !== 'bass') t.displayTranspose = 0;
    t.showTablature = kind === 'guitar' || kind === 'bass';
    t.showStandard = true;
    t.color = TRACK_COLORS[index % TRACK_COLORS.length];
    if (isDrums) t.channel = 10;
    else {
      // Canal d'origine si libre (les pistes gardent leur son), sinon le suivant disponible.
      let ch = channel + 1;
      while (usedChannels.has(ch) || ch === 10) ch = (ch % 16) + 1;
      usedChannels.add(ch);
      t.channel = ch;
    }
    const vol = midi.volumes[channel];
    if (vol !== undefined) t.volume = Math.round((vol / 127) * 100) / 100;
    const pan = midi.pans[channel];
    if (pan !== undefined) t.pan = Math.max(-1, Math.min(1, Math.round(((pan - 64) / 63) * 100) / 100));
    const name = midi.trackNames[raw[0].track];
    const multi = (channelsPerTrack.get(raw[0].track)?.size ?? 1) > 1 && midi.format === 1;
    const fallback = isDrums ? tl('Batterie') : INSTRUMENT_PRESETS.find((p) => p.id === presetId && p.program === program)?.name ?? GM_PROGRAMS[program];
    t.name = (name && midi.format === 1 ? (multi ? `${name} (${fallback})` : name) : fallback).slice(0, 60);
    tracks.push(t);
  }

  // Titre : nom de la première piste (sans notes) en format 1, ou de la piste unique en format 0.
  const conductorName = midi.format === 1 && !midi.notes.some((n) => n.track === 0) ? midi.trackNames[0] : midi.format === 0 ? midi.trackNames[0] : undefined;
  const song: Song = {
    formatVersion: FORMAT_VERSION,
    meta: { title: conductorName || opts.title || tl('Sans titre'), artist: '', copyright: midi.copyright || undefined },
    tempo: songTempo,
    masterBars,
    tracks,
  };
  return { song, notes: midi.notes.length, dropped, transposed, triplets: anyTriplet };
}

export function importMidi(bytes: Uint8Array, opts: { title?: string } = {}): Song {
  return importMidiReport(bytes, opts).song;
}

/**
 * Silence de plus de deux mesures avant la première note (décalage laissé par un séquenceur) :
 * on retire ces mesures entières, en gardant le tempo, la signature et l'armure en vigueur.
 */
function trimLeadingSilence(midi: ParsedMidi) {
  const first = Math.min(...midi.notes.map((n) => n.tick));
  let tick = 0;
  let ts: [number, number] = [4, 4];
  let tsi = 0;
  let bars = 0;
  for (;;) {
    while (tsi < midi.timeSignatures.length && midi.timeSignatures[tsi].tick <= tick) ts = midi.timeSignatures[tsi++].value;
    const cap = Math.round((PPQ * 4 * ts[0]) / ts[1]);
    if (tick + cap > first) break;
    tick += cap;
    bars++;
  }
  if (bars < 2) return;
  for (const n of midi.notes) {
    n.tick -= tick;
    n.end -= tick;
  }
  for (const list of [midi.tempos, midi.timeSignatures, midi.keySignatures, midi.markers] as Array<TimedValue<unknown>[]>) {
    for (const e of list) e.tick = Math.max(0, e.tick - tick);
  }
  for (const list of midi.programs) for (const e of list) e.tick = Math.max(0, e.tick - tick);
  midi.lastTick -= tick;
}

function maxPolyphony(notes: RawNote[]): number {
  const ev = notes.flatMap((n) => [[n.tick, 1], [n.end, -1]] as Array<[number, number]>).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let cur = 0;
  let max = 0;
  for (const [, d] of ev) max = Math.max(max, (cur += d));
  return max;
}

/** Durées d'un segment. En triolets : noire de triolet, croche de triolet, double de triolet. */
function toBeats(len: number, triplet: boolean): Array<{ duration: Duration; dots: 0 | 1; tuplet?: Tuplet }> {
  if (!triplet) return ticksToDurations(len).map((d) => ({ duration: d.duration, dots: d.dots as 0 | 1 }));
  const out: Array<{ duration: Duration; dots: 0 | 1; tuplet?: Tuplet }> = [];
  let rest = len;
  const cands: Array<{ ticks: number; duration: Duration; tuplet?: Tuplet }> = [
    { ticks: PPQ, duration: 4 },
    { ticks: (PPQ * 2) / 3, duration: 4, tuplet: 3 },
    { ticks: PPQ / 3, duration: 8, tuplet: 3 },
    { ticks: PPQ / 6, duration: 16, tuplet: 3 },
  ];
  while (rest > 0) {
    const c = cands.find((x) => x.ticks <= rest + 1);
    if (!c) break;
    out.push({ duration: c.duration, dots: 0, tuplet: c.tuplet });
    rest -= c.ticks;
  }
  if (rest >= 60) out.push(...ticksToDurations(rest).map((d) => ({ duration: d.duration, dots: d.dots as 0 | 1 })));
  return out;
}
