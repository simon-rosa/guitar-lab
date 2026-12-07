/**
 * Transcription audio → tablature, une note à la fois (mélodie, solo, riff joué note par note).
 *
 * Tout se fait en local, sans modèle d'IA :
 * 1. détection des notes : hauteur par YIN (comme l'accordeur), attaques par la montée
 *    d'énergie et par les changements de hauteur (hammer-on, pull-off, slide) ;
 * 2. mise en rythme : les notes sont calées sur une grille (croches ou doubles croches)
 *    au tempo du morceau, puis découpées en durées écrites (avec liaisons au passage des barres) ;
 * 3. choix des cordes : le chemin le plus jouable (le moins de déplacements de la main).
 *
 * Fonctions pures, testables sans micro ; l'interface est dans
 * apps/desktop/src/components/TranscribeDialog.tsx.
 */
import { barCapacityTicks, createNote, PPQ, ticksToDurations, uid, type Bar, type Beat, type MasterBar, type Note } from '@guitar-lab/core';
import { tl, getLang } from '@guitar-lab/core';

/** Note détectée dans l'enregistrement. */
export interface DetectedNote {
  /** Début et fin, en secondes. */
  start: number;
  end: number;
  /** Hauteur MIDI (arrondie) et écart en cents mesuré. */
  midi: number;
  cents: number;
  /** Niveau de crête de la note (dB, 0 = plein volume). */
  level: number;
}

export interface DetectOptions {
  /** Plage de hauteurs attendue (MIDI) : 40 (Mi grave) à 88 (Mi aigu, 24e case) pour une guitare. */
  minMidi?: number;
  maxMidi?: number;
  /**
   * Moments (s) des clics du métronome entendus par le micro : un pic d'aigus à ces moments
   * n'est pas pris pour une attaque (une attaque franche après un silence l'est toujours).
   */
  ignoreOnsets?: number[];
}

const ANALYSIS_RATE = 16000;
const HOP = 128; // 8 ms
const WINDOW = 1024; // 64 ms

/** Ramène le signal à 16 kHz (filtre anti-repliement puis interpolation). */
export function resample(samples: Float32Array, rate: number, target = ANALYSIS_RATE): Float32Array {
  if (rate === target) return samples;
  // Passe-bas d'ordre 4 (deux biquads) sous la nouvelle fréquence de Nyquist.
  const fc = (target * 0.45) / rate;
  const filtered = new Float32Array(samples.length);
  for (const q of [0.54, 1.31]) {
    const w = 2 * Math.PI * Math.min(0.49, fc);
    const cw = Math.cos(w);
    const alpha = Math.sin(w) / (2 * q);
    const a0 = 1 + alpha;
    const b0 = (1 - cw) / 2 / a0, b1 = (1 - cw) / a0, b2 = b0, a1 = (-2 * cw) / a0, a2 = (1 - alpha) / a0;
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    const src = q === 0.54 ? samples : filtered;
    for (let i = 0; i < src.length; i++) {
      const x = src[i];
      const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
      x2 = x1; x1 = x; y2 = y1; y1 = y;
      filtered[i] = y;
    }
  }
  const n = Math.floor((samples.length * target) / rate);
  const out = new Float32Array(n);
  const ratio = rate / target;
  for (let i = 0; i < n; i++) {
    const p = i * ratio;
    const k = Math.floor(p);
    const f = p - k;
    out[i] = filtered[k] * (1 - f) + (filtered[k + 1] ?? filtered[k]) * f;
  }
  return out;
}

const midiToHz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
const hzToMidi = (f: number) => 69 + 12 * Math.log2(f / 440);

/** YIN sur une fenêtre : fréquence et confiance (0..1), ou null. */
function yin(x: Float32Array, start: number, minLag: number, maxLag: number, diff: Float32Array): { f: number; clarity: number } | null {
  const half = WINDOW / 2;
  for (let tau = 1; tau <= maxLag; tau++) {
    let sum = 0;
    for (let i = 0; i < half; i++) {
      const d = x[start + i] - x[start + i + tau];
      sum += d * d;
    }
    diff[tau] = sum;
  }
  let running = 0;
  let best = -1;
  let bestVal = 1;
  for (let tau = 1; tau <= maxLag; tau++) {
    running += diff[tau];
    const v = running === 0 ? 1 : (diff[tau] * tau) / running;
    diff[tau] = v; // réutilisé comme différence cumulée normalisée
  }
  for (let t = minLag; t <= maxLag; t++) {
    if (diff[t] < 0.15) {
      while (t + 1 <= maxLag && diff[t + 1] < diff[t]) t++;
      best = t;
      bestVal = diff[t];
      break;
    }
  }
  if (best < 0) return null;
  const x0 = diff[best - 1] ?? diff[best];
  const x2 = best < maxLag ? diff[best + 1] : diff[best];
  const den = 2 * (2 * diff[best] - x2 - x0);
  const tau = den !== 0 ? best + (x2 - x0) / den : best;
  return { f: ANALYSIS_RATE / tau, clarity: 1 - bestVal };
}

export interface FrameAnalysis {
  /** Niveau (dB) et hauteur (MIDI, NaN si aucune) par tranche de 8 ms. */
  db: Float32Array;
  /** Niveau des aigus (dB) : l'attaque du médiator y fait un pic net, même si la corde sonne encore. */
  hf: Float32Array;
  midi: Float32Array;
  clarity: Float32Array;
  hop: number;
}

/** Niveau et hauteur toutes les 8 ms. */
/** Passe-haut (deux biquads, ≈ 24 dB/octave) : ronflement du secteur, bruits de manipulation du micro. */
export function highPass(x: Float32Array, rate: number, fc: number): Float32Array {
  const out = new Float32Array(x.length);
  const w = (2 * Math.PI * fc) / rate;
  const cw = Math.cos(w);
  for (const q of [0.54, 1.31]) {
    const alpha = Math.sin(w) / (2 * q);
    const a0 = 1 + alpha;
    const b0 = (1 + cw) / 2 / a0, b1 = -(1 + cw) / a0, b2 = b0, a1 = (-2 * cw) / a0, a2 = (1 - alpha) / a0;
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    const src = q === 0.54 ? x : out;
    for (let i = 0; i < src.length; i++) {
      const v = src[i];
      const y = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
      x2 = x1; x1 = v; y2 = y1; y1 = y;
      out[i] = y;
    }
  }
  return out;
}

export function analyzeFrames(samples: Float32Array, sampleRate: number, opts: DetectOptions = {}): FrameAnalysis {
  const minMidiHp = opts.minMidi ?? 38;
  // Coupure juste sous la note la plus grave attendue (au moins 55 Hz) : le ronflement ne fausse plus ni le niveau ni la hauteur.
  const x = highPass(resample(samples, sampleRate), ANALYSIS_RATE, Math.max(55, midiToHz(minMidiHp) * 0.85));
  const minMidi = opts.minMidi ?? 38;
  const maxMidi = opts.maxMidi ?? 90;
  const minLag = Math.max(2, Math.floor(ANALYSIS_RATE / midiToHz(maxMidi + 1)));
  const maxLag = Math.min(WINDOW / 2 - 1, Math.ceil(ANALYSIS_RATE / midiToHz(minMidi - 1)));
  const frames = Math.max(0, Math.floor((x.length - WINDOW) / HOP));
  const db = new Float32Array(frames);
  const hf = new Float32Array(frames);
  const midi = new Float32Array(frames).fill(Number.NaN);
  const clarity = new Float32Array(frames);
  const diff = new Float32Array(maxLag + 2);
  for (let i = 0; i < frames; i++) {
    const s = i * HOP;
    // Niveau sur la tranche de 8 ms centrée dans la fenêtre (réagit vite aux attaques).
    let e = 0;
    const c = s + WINDOW / 2 - HOP;
    for (let k = 0; k < HOP * 2; k++) e += x[c + k] * x[c + k];
    db[i] = 10 * Math.log10(e / (HOP * 2) + 1e-12);
    let h = 0;
    for (let k = 1; k < HOP; k++) {
      const d = x[c + k] - x[c + k - 1];
      h += d * d;
    }
    hf[i] = 10 * Math.log10(h / HOP + 1e-12);
    if (db[i] < -65) continue;
    const r = yin(x, s, minLag, maxLag, diff);
    if (r) {
      const m = hzToMidi(r.f);
      if (m >= minMidi - 0.5 && m <= maxMidi + 0.5) {
        midi[i] = m;
        clarity[i] = r.clarity;
      }
    }
  }
  return { db, hf, midi, clarity, hop: HOP / ANALYSIS_RATE };
}

const median = (v: number[]) => {
  const s = [...v].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : Number.NaN;
};

/** Notes jouées dans l'enregistrement (une à la fois). */
export function detectNotes(samples: Float32Array, sampleRate: number, opts: DetectOptions = {}): DetectedNote[] {
  // Un peu de silence avant l'enregistrement : une note qui démarre dès le premier instant
  // (fichier coupé net) a alors, comme les autres, une montée d'attaque à repérer.
  const PAD = 0.12;
  const padded = new Float32Array(samples.length + Math.round(PAD * sampleRate));
  padded.set(samples, Math.round(PAD * sampleRate));
  return detectPadded(padded, sampleRate, opts).map((n) => ({ ...n, start: Math.max(0, n.start - PAD), end: Math.max(0, n.end - PAD) }));
}

function detectPadded(samples: Float32Array, sampleRate: number, opts: DetectOptions): DetectedNote[] {
  const a = analyzeFrames(samples, sampleRate, opts);
  const n = a.db.length;
  if (!n) return [];
  const dt = a.hop;
  // Moment d'une tranche : centre de sa fenêtre de niveau (la fenêtre d'analyse fait 64 ms).
  const at = (i: number) => i * dt + WINDOW / 2 / ANALYSIS_RATE - HOP / ANALYSIS_RATE;
  let peak = -120;
  for (const v of a.db) peak = Math.max(peak, v);
  // En dessous : silence ou souffle (relatif au passage le plus fort, borné pour les prises calmes).
  const floor = Math.max(-60, peak - 42);
  const ms = (t: number) => Math.round(t / 1000 / dt);
  const good = (i: number) => !Number.isNaN(a.midi[i]) && a.clarity[i] > 0.8;
  const clicks = opts.ignoreOnsets ?? [];

  // 1. Attaques : montée rapide du niveau des aigus (bruit d'attaque), ou du niveau tout court.
  const onsets = new Set<number>();
  let last = -1000;
  for (let i = 1; i < n; i++) {
    if (a.db[i] < floor + 6) continue;
    let lo = a.hf[i];
    let loDb = a.db[i];
    for (let k = Math.max(0, i - ms(40)); k < i; k++) {
      lo = Math.min(lo, a.hf[k]);
      loDb = Math.min(loDb, a.db[k]);
    }
    // Le niveau général doit aussi remonter un peu (sinon : simple fluctuation des aigus).
    let after = a.db[i];
    for (let k = i; k < Math.min(n, i + ms(24)); k++) after = Math.max(after, a.db[k]);
    const nearClick = clicks.some((c) => Math.abs(c - at(i)) < 0.03);
    // Même note rejouée : la corde résonne encore, la montée est discrète mais nette par rapport
    // au niveau récent (les 40 ms d'avant, sans les 12 dernières ms).
    let recentDb = -120;
    let recentHf = -120;
    for (let k = Math.max(0, i - ms(40)); k <= i - ms(12); k++) {
      recentDb = Math.max(recentDb, a.db[k]);
      recentHf = Math.max(recentHf, a.hf[k]);
    }
    const restrike = a.db[i] - recentDb > 3.2 && a.hf[i] - recentHf > 2 && !nearClick;
    if (((a.hf[i] - lo > 9 && after - loDb > 1.5 && !nearClick) || a.db[i] - loDb > 7 || restrike) && i - last > ms(60)) {
      // Repère le haut de la montée (dans les 24 ms suivantes).
      let j = i;
      while (j + 1 < n && j - i < ms(24) && a.hf[j + 1] > a.hf[j]) j++;
      onsets.add(i);
      last = j;
      i = j;
    }
  }

  // 2. Changements de hauteur sans nouvelle attaque (legato) : hauteur stable différente.
  const ref = new Float32Array(n).fill(Number.NaN);
  for (let i = 2; i < n - 2; i++) {
    const w = [i - 2, i - 1, i, i + 1, i + 2].filter(good).map((k) => a.midi[k]);
    if (w.length >= 4) ref[i] = median(w);
  }
  const sortedOnsets = () => [...onsets].sort((x, y) => x - y);
  {
    let cur = Number.NaN;
    let lastOn = -1000;
    const os = new Set(onsets);
    for (let i = 0; i < n; i++) {
      if (os.has(i)) {
        cur = Number.NaN;
        lastOn = i;
      }
      const r = ref[i];
      if (Number.isNaN(r) || a.db[i] < floor) continue;
      if (Number.isNaN(cur)) {
        // Hauteur de référence prise après l'attaque (la note d'avant résonne encore un instant).
        if (i - lastOn > ms(40)) cur = Math.round(r);
        continue;
      }
      // Saut d'octave (ou de quinte d'harmonique) : erreur de détection fréquente en fin de note.
      const jump = Math.abs(r - cur);
      const harmonic = [12, 19, 24].some((h) => Math.abs(jump - h) < 0.6);
      if (jump >= 0.75 && !harmonic) {
        // Confirmée sur 40 ms ?
        let stable = 0;
        for (let k = i; k < Math.min(n, i + ms(40)); k++) if (!Number.isNaN(ref[k]) && Math.abs(ref[k] - r) < 0.6) stable++;
        if (stable >= ms(40) - 1 && i - lastOn > ms(60)) {
          onsets.add(i);
          lastOn = i;
          cur = Math.round(r);
        }
      }
    }
  }

  // 3. Une note par attaque : hauteur médiane du corps de la note, fin au retour au silence.
  const list = sortedOnsets();
  const notes: DetectedNote[] = [];
  for (let k = 0; k < list.length; k++) {
    const s = list[k];
    const next = k + 1 < list.length ? list[k + 1] : n;
    let pk = -120;
    for (let i = s; i < Math.min(next, s + ms(80)); i++) pk = Math.max(pk, a.db[i]);
    let e = s;
    while (e + 1 < next && a.db[e + 1] > Math.max(floor, pk - 32)) e++;
    // Hauteur : on saute l'attaque (bruit du médiator), on garde le corps de la note.
    const from = s + ms(20);
    const to = Math.min(e, s + ms(320));
    const pitches: number[] = [];
    for (let i = from; i <= to; i++) if (good(i)) pitches.push(a.midi[i]);
    if (pitches.length < Math.max(3, ((to - from + 1) * 0.35))) continue;
    if ((e - s + 1) * dt < 0.05) continue;
    const m = median(pitches);
    const midi = Math.round(m);
    notes.push({ start: Math.max(0, at(s)), end: at(e + 1), midi, cents: Math.round((m - midi) * 100), level: Math.round(pk) });
  }
  return notes;
}

/** Tempo le plus probable (BPM) d'après les écarts entre attaques, ou null. */
export function estimateTempo(notes: DetectedNote[], min = 60, max = 180): number | null {
  if (notes.length < 4) return null;
  const on = notes.map((x) => x.start);
  let best = 0;
  let bestBpm = 0;
  for (let bpm = min; bpm <= max; bpm += 1) {
    // Score : les attaques tombent-elles sur la grille des doubles croches à ce tempo (phase libre) ?
    const step = 60 / bpm / 4;
    let sc = 0, ss = 0;
    for (const t of on) {
      const ph = (2 * Math.PI * t) / step;
      sc += Math.cos(ph);
      ss += Math.sin(ph);
    }
    // Légère préférence pour les tempos moyens (évite les doubles / moitiés de tempo).
    const score = Math.hypot(sc, ss) / on.length - Math.abs(Math.log2(bpm / 100)) * 0.08;
    if (score > best) {
      best = score;
      bestBpm = bpm;
    }
  }
  return best > 0.35 ? bestBpm : null;
}

export interface Position {
  string: number;
  fret: number;
}

/**
 * Corde et case de chaque note : le chemin le plus jouable (programmation dynamique).
 * On suit la position de la main (l'index posé sur une case, quatre doigts pour quatre cases) :
 * rester dans une position ne coûte presque rien, déplacer la main coûte selon la distance.
 * `tuning` : hauteurs à vide, corde 1 (aiguë) → corde N (grave).
 */
export function assignFrets(midis: number[], tuning: number[], capo = 0, maxFret = 22): Array<Position | null> {
  interface State { pos: Position; hand: number }
  const statesOf = (m: number): State[] => {
    const out: State[] = [];
    tuning.forEach((open, i) => {
      const fret = m - open - capo;
      if (fret < 0 || fret > maxFret) return;
      const pos = { string: i + 1, fret };
      // Corde à vide : la main peut être n'importe où. Sinon l'index est 0 à 3 cases sous la note.
      if (fret === 0) for (let h = 1; h <= maxFret - 3; h++) out.push({ pos, hand: h });
      else for (let h = Math.max(1, fret - 3); h <= Math.min(fret, maxFret - 3); h++) out.push({ pos, hand: h });
    });
    return out;
  };
  const nodeCost = (s: State) => 0.02 * s.hand + (s.pos.fret > 12 ? 0.05 * (s.pos.fret - 12) : 0) + (s.pos.fret === 0 ? 0.15 : 0) + (s.pos.fret - s.hand) * 0.01;
  const moveCost = (a: State, b: State) => {
    const d = Math.abs(a.hand - b.hand);
    return (d ? 0.3 + d * 0.35 : 0) + Math.abs(a.pos.string - b.pos.string) * 0.1;
  };
  const out: Array<Position | null> = midis.map(() => null);
  const states = midis.map(statesOf);
  let i = 0;
  while (i < midis.length) {
    if (!states[i].length) {
      i++;
      continue;
    }
    let j = i;
    while (j + 1 < midis.length && states[j + 1].length) j++;
    let prev = states[i].map(nodeCost);
    const back: number[][] = [];
    for (let k = i + 1; k <= j; k++) {
      const cur: number[] = [];
      const b: number[] = [];
      for (const s of states[k]) {
        let bv = Infinity, bi = 0;
        states[k - 1].forEach((q, qi) => {
          const v = prev[qi] + moveCost(q, s);
          if (v < bv) {
            bv = v;
            bi = qi;
          }
        });
        cur.push(bv + nodeCost(s));
        b.push(bi);
      }
      back.push(b);
      prev = cur;
    }
    let bi = prev.indexOf(Math.min(...prev));
    for (let k = j; k >= i; k--) {
      out[k] = states[k][bi].pos;
      if (k > i) bi = back[k - i - 1][bi];
    }
    i = j + 1;
  }
  return out;
}

export type Grid = 8 | 16;

export interface QuantizeOptions {
  tempo: number;
  /** Moment (s) du premier temps de la première mesure. */
  offset: number;
  grid: Grid;
}

export interface QuantizedNote {
  startTick: number;
  endTick: number;
  midi: number;
}

/** Cale les notes sur la grille ; une note dure jusqu'à la suivante si l'écart est court (jeu lié). */
export function quantize(notes: DetectedNote[], o: QuantizeOptions): QuantizedNote[] {
  const step = (PPQ * 4) / o.grid;
  const tps = (PPQ * o.tempo) / 60; // ticks par seconde
  const q = (t: number) => Math.round(((t - o.offset) * tps) / step) * step;
  const out: QuantizedNote[] = [];
  for (const nt of notes) {
    const s = q(nt.start);
    if (s < 0) continue;
    const e = Math.max(s + step, q(nt.end));
    const prev = out[out.length - 1];
    if (prev && s <= prev.startTick) continue; // deux notes sur la même case : on garde la première
    if (prev && prev.endTick > s) prev.endTick = s;
    out.push({ startTick: s, endTick: e, midi: nt.midi });
  }
  // Notes liées : on comble les petits trous (moins d'une croche) avec la note précédente.
  for (let i = 0; i + 1 < out.length; i++) {
    const gap = out[i + 1].startTick - out[i].endTick;
    if (gap > 0 && gap < PPQ / 2) out[i].endTick = out[i + 1].startTick;
  }
  return out;
}

/**
 * Mesures écrites à partir des notes calées : durées standard, liaisons au passage des barres,
 * silences entre les notes. Mesures toutes au chiffrage `mb`.
 */
export function buildBars(notes: QuantizedNote[], positions: Array<Position | null>, mb: Pick<MasterBar, 'timeSignature'>, minBars = 1): Bar[] {
  const cap = barCapacityTicks(mb as MasterBar);
  const endTick = notes.length ? Math.max(...notes.map((x) => x.endTick)) : 0;
  const barCount = Math.max(minBars, Math.ceil(endTick / cap));
  const bars: Bar[] = Array.from({ length: barCount }, () => ({ voices: [{ beats: [] as Beat[] }] }));
  const push = (bar: number, ticks: number, note: Note | null, tie: boolean) => {
    let first = true;
    for (const d of ticksToDurations(ticks)) {
      const notesOf: Note[] = note ? [{ ...createNote(note.string, note.fret), ...(tie || !first ? { tie: true } : {}) }] : [];
      bars[bar].voices[0].beats.push({ id: uid('b'), duration: d.duration, dots: d.dots, notes: notesOf, effects: {} });
      first = false;
    }
  };
  // Remplit [from, to) avec la note (ou un silence), en coupant aux barres de mesure.
  const fill = (from: number, to: number, note: Note | null) => {
    let t = from;
    let first = true;
    while (t < to) {
      const bar = Math.floor(t / cap);
      const barEnd = (bar + 1) * cap;
      const end = Math.min(to, barEnd);
      if (bar < barCount) push(bar, end - t, note, note !== null && !first);
      t = end;
      first = false;
    }
  };
  let t = 0;
  notes.forEach((nt, i) => {
    const pos = positions[i];
    if (nt.startTick > t) fill(t, nt.startTick, null);
    if (pos) fill(nt.startTick, nt.endTick, createNote(pos.string, pos.fret));
    else fill(nt.startTick, nt.endTick, null);
    t = nt.endTick;
  });
  if (t < barCount * cap) fill(t, barCount * cap, null);
  return bars;
}

/** Nom d'une note MIDI : solfège en français (« Mi4 »), lettres en anglais (« E4 »). */
export function noteName(midi: number): string {
  const names = getLang() === 'fr' ? ['Do', 'Do♯', 'Ré', 'Ré♯', 'Mi', 'Fa', 'Fa♯', 'Sol', 'Sol♯', 'La', 'La♯', 'Si'] : ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
  return `${names[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`;
}
