/**
 * Transcription de plusieurs notes à la fois (accords, arpèges).
 *
 * Le modèle d'apprentissage (Basic Pitch, voir apps/desktop/src/audio/polyModel.ts) donne des notes
 * éventuellement simultanées ; ce module, sans dépendance au modèle, les nettoie, les regroupe en
 * accords, les cale sur la grille, choisit un doigté jouable (une note par corde, main resserrée)
 * et écrit les mesures.
 */
import { barCapacityTicks, createNote, PPQ, ticksToDurations, uid, type Bar, type Beat, type MasterBar, type Note } from '@guitar-lab/core';
import type { DetectedNote, Position, QuantizeOptions } from './transcribe';

/** Note brute du modèle. `onset` : probabilité d'attaque (0..1) à son début. */
export interface RawPolyNote {
  start: number;
  end: number;
  midi: number;
  amp: number;
  onset: number;
}

export interface CleanOptions {
  minMidi?: number;
  maxMidi?: number;
  /** Probabilité d'attaque exigée pour une nouvelle note (hauteur qui ne sonne pas déjà). */
  newOnset?: number;
  /** … pour une note qui résonne encore : sans attaque nette, c'est la même note qui sonne. */
  ringOnset?: number;
  /** Durée minimale d'une note (s). */
  minDuration?: number;
}

/** Retire les notes hors tessiture, trop brèves, et les « fausses réattaques » de cordes qui résonnent encore. */
export function cleanPolyNotes(raw: RawPolyNote[], o: CleanOptions = {}): DetectedNote[] {
  const { minMidi = 40, maxMidi = 88, newOnset = 0.5, ringOnset = 0.9, minDuration = 0.06 } = o;
  const sorted = raw.filter((n) => n.midi >= minMidi && n.midi <= maxMidi && n.end - n.start >= minDuration).sort((a, b) => a.start - b.start || b.amp - a.amp);
  const kept: RawPolyNote[] = [];
  for (const n of sorted) {
    const ringing = kept.some((k) => k.midi === n.midi && k.end + 0.15 > n.start);
    if (n.onset < (ringing ? ringOnset : newOnset)) continue;
    // Harmonique d'une note simultanée nettement plus forte (quinte + octaves) : parasite.
    const ghost = sorted.some((m) => m !== n && Math.abs(m.start - n.start) < 0.07 && [19, 24, 28].includes(n.midi - m.midi) && n.amp < m.amp * 0.7);
    if (ghost) continue;
    kept.push(n);
  }
  return kept.map((n) => ({ start: n.start, end: n.end, midi: n.midi, cents: 0, level: Math.round(20 * Math.log10(Math.max(1e-3, n.amp))) }));
}

/** Notes dont les attaques sont à moins de `tol` secondes de la première du groupe : un accord. */
export function groupChords(notes: DetectedNote[], tol = 0.07): DetectedNote[][] {
  const sorted = [...notes].sort((a, b) => a.start - b.start || a.midi - b.midi);
  const groups: DetectedNote[][] = [];
  for (const n of sorted) {
    const g = groups[groups.length - 1];
    if (g && n.start - g[0].start <= tol) {
      if (!g.some((x) => x.midi === n.midi)) g.push(n);
    } else groups.push([n]);
  }
  return groups;
}

export interface QuantizedChord {
  startTick: number;
  endTick: number;
  midis: number[];
}

/** Cale les accords sur la grille ; un accord dure jusqu'au suivant si l'écart est court. */
export function quantizeChords(groups: DetectedNote[][], o: QuantizeOptions): QuantizedChord[] {
  const step = (PPQ * 4) / o.grid;
  const tps = (PPQ * o.tempo) / 60;
  const q = (t: number) => Math.round(((t - o.offset) * tps) / step) * step;
  const out: QuantizedChord[] = [];
  for (const g of groups) {
    const s = q(g.reduce((a, n) => a + n.start, 0) / g.length);
    if (s < 0) continue;
    const e = Math.max(s + step, q(Math.max(...g.map((n) => n.end))));
    const midis = [...new Set(g.map((n) => n.midi))].sort((a, b) => a - b);
    const prev = out[out.length - 1];
    if (prev && s <= prev.startTick) {
      for (const m of midis) if (!prev.midis.includes(m)) prev.midis.push(m);
      prev.midis.sort((a, b) => a - b);
      continue;
    }
    if (prev && prev.endTick > s) prev.endTick = s;
    out.push({ startTick: s, endTick: e, midis });
  }
  for (let i = 0; i + 1 < out.length; i++) {
    const gap = out[i + 1].startTick - out[i].endTick;
    if (gap > 0 && gap < PPQ / 2) out[i].endTick = out[i + 1].startTick;
  }
  return out;
}

interface Fingering {
  /** Position de chaque note (même ordre que les hauteurs de l'accord). */
  positions: Array<Position | null>;
  /** Case de l'index (position de la main) : 0 si toutes les cordes sont à vide. */
  hand: number;
  cost: number;
}

/** Doigtés possibles d'un accord : une note par corde, au plus 4 cases d'écart. */
function fingeringsOf(midis: number[], tuning: number[], capo: number, maxFret: number): Fingering[] {
  const options = midis.map((m) => {
    const o: Position[] = [];
    tuning.forEach((open, i) => {
      const fret = m - open - capo;
      if (fret >= 0 && fret <= maxFret) o.push({ string: i + 1, fret });
    });
    return o;
  });
  if (options.some((o) => !o.length)) return [];
  const out: Fingering[] = [];
  const cur: Position[] = [];
  const used = new Set<number>();
  const rec = (i: number) => {
    if (out.length > 4000) return;
    if (i === midis.length) {
      const fretted = cur.filter((p) => p.fret > 0).map((p) => p.fret);
      const lo = fretted.length ? Math.min(...fretted) : 0;
      const hi = fretted.length ? Math.max(...fretted) : 0;
      if (hi - lo > 3) return;
      const stretch = hi - lo;
      const high = fretted.reduce((a, f) => a + (f > 12 ? 0.05 * (f - 12) : 0), 0);
      const open = cur.filter((p) => p.fret === 0).length * 0.05;
      out.push({ positions: cur.map((p) => ({ ...p })), hand: lo, cost: 0.02 * lo + stretch * 0.08 + high + open });
      return;
    }
    for (const p of options[i]) {
      if (used.has(p.string)) continue;
      used.add(p.string);
      cur.push(p);
      rec(i + 1);
      cur.pop();
      used.delete(p.string);
    }
  };
  rec(0);
  return out.sort((a, b) => a.cost - b.cost).slice(0, 40);
}

/**
 * Doigté de chaque accord : chemin le plus jouable (peu de déplacements de la main).
 * Si un accord est injouable en entier, on retire une note à la fois (celle qui a le moins de choix) ;
 * les notes retirées donnent `null`.
 */
export function assignChordFrets(chords: number[][], tuning: number[], capo = 0, maxFret = 22): Array<Array<Position | null>> {
  const cands: Fingering[][] = chords.map((midis) => {
    let keep = midis.map((_, i) => i);
    for (;;) {
      if (!keep.length) return [];
      const f = fingeringsOf(keep.map((i) => midis[i]), tuning, capo, maxFret);
      if (f.length) {
        return f.map((x) => {
          const positions: Array<Position | null> = midis.map(() => null);
          keep.forEach((idx, k) => (positions[idx] = x.positions[k]));
          return { ...x, positions };
        });
      }
      const choices = keep.map((i) => tuning.filter((open) => midis[i] - open - capo >= 0 && midis[i] - open - capo <= maxFret).length);
      keep = keep.filter((_, k) => k !== choices.indexOf(Math.min(...choices)));
    }
  });
  const out: Array<Array<Position | null>> = chords.map((m) => m.map(() => null));
  const move = (a: Fingering, b: Fingering) => {
    const d = Math.abs(a.hand - b.hand);
    return a.hand === 0 || b.hand === 0 ? 0.1 : d ? 0.3 + d * 0.35 : 0;
  };
  let i = 0;
  while (i < chords.length) {
    if (!cands[i].length) {
      i++;
      continue;
    }
    let j = i;
    while (j + 1 < chords.length && cands[j + 1].length) j++;
    let prev = cands[i].map((c) => c.cost);
    const back: number[][] = [];
    for (let k = i + 1; k <= j; k++) {
      const cur: number[] = [];
      const b: number[] = [];
      for (const c of cands[k]) {
        let bv = Infinity;
        let bi = 0;
        cands[k - 1].forEach((q, qi) => {
          const v = prev[qi] + move(q, c);
          if (v < bv) {
            bv = v;
            bi = qi;
          }
        });
        cur.push(bv + c.cost);
        b.push(bi);
      }
      back.push(b);
      prev = cur;
    }
    let bi = prev.indexOf(Math.min(...prev));
    for (let k = j; k >= i; k--) {
      out[k] = cands[k][bi].positions;
      if (k > i) bi = back[k - i - 1][bi];
    }
    i = j + 1;
  }
  return out;
}

/** Mesures écrites à partir des accords calés (plusieurs notes par temps), avec liaisons au passage des barres. */
export function buildBarsChords(chords: QuantizedChord[], fingerings: Array<Array<Position | null>>, mb: Pick<MasterBar, 'timeSignature'>, minBars = 1): Bar[] {
  const cap = barCapacityTicks(mb as MasterBar);
  const endTick = chords.length ? Math.max(...chords.map((x) => x.endTick)) : 0;
  const barCount = Math.max(minBars, Math.ceil(endTick / cap));
  const bars: Bar[] = Array.from({ length: barCount }, () => ({ voices: [{ beats: [] as Beat[] }] }));
  const push = (bar: number, ticks: number, pos: Position[], tie: boolean) => {
    let first = true;
    for (const d of ticksToDurations(ticks)) {
      const notes: Note[] = pos.map((p) => ({ ...createNote(p.string, p.fret), ...(tie || !first ? { tie: true } : {}) }));
      bars[bar].voices[0].beats.push({ id: uid('b'), duration: d.duration, dots: d.dots, notes, effects: {} });
      first = false;
    }
  };
  const fill = (from: number, to: number, pos: Position[]) => {
    let t = from;
    let first = true;
    while (t < to) {
      const bar = Math.floor(t / cap);
      const end = Math.min(to, (bar + 1) * cap);
      if (bar < barCount) push(bar, end - t, pos, pos.length > 0 && !first);
      t = end;
      first = false;
    }
  };
  let t = 0;
  chords.forEach((c, i) => {
    if (c.startTick > t) fill(t, c.startTick, []);
    fill(c.startTick, c.endTick, (fingerings[i] ?? []).filter((p): p is Position => !!p));
    t = c.endTick;
  });
  if (t < barCount * cap) fill(t, barCount * cap, []);
  return bars;
}
