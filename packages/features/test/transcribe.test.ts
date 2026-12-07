import { describe, expect, it } from 'vitest';
import { PPQ, STANDARD_TUNING_PITCHES } from './helpers';
import { assignFrets, buildBars, detectNotes, estimateTempo, quantize } from '../src/input/transcribe';
import { beatTicks } from '@guitar-lab/core';

const SR = 44100;

/** Corde pincée (Karplus-Strong) : son proche d'une guitare, avec harmoniques et décroissance. */
function render(notes: Array<{ t: number; midi: number; dur: number; amp?: number }>, total: number, seed = 1) {
  const out = new Float32Array(Math.round(total * SR));
  let r = seed;
  const rand = () => ((r = (r * 16807) % 2147483647) / 2147483647) * 2 - 1;
  for (const n of notes) {
    const f = 440 * Math.pow(2, (n.midi - 69) / 12);
    const L = Math.round(SR / f);
    const buf = new Float32Array(L).map(() => rand());
    const s = Math.round(n.t * SR);
    const e = Math.min(out.length, s + Math.round(n.dur * SR));
    let i = 0;
    for (let k = s; k < e; k++) {
      const a = buf[i], b = buf[(i + 1) % L];
      buf[i] = 0.4993 * (a + b);
      i = (i + 1) % L;
      const fade = Math.min(1, (e - k) / (0.01 * SR));
      out[k] += a * (n.amp ?? 0.3) * fade;
    }
  }
  // Petit souffle, comme un micro.
  for (let k = 0; k < out.length; k++) out[k] += rand() * 0.002;
  return out;
}

describe('transcription', () => {
  // Mélodie à 100 BPM : croches et noires (Mi La Si Ré Mi Ré Si La).
  const bpm = 100;
  const q = 60 / bpm;
  const melody = [
    { beat: 0, len: 0.5, midi: 64 },
    { beat: 0.5, len: 0.5, midi: 69 },
    { beat: 1, len: 1, midi: 71 },
    { beat: 2, len: 0.5, midi: 74 },
    { beat: 2.5, len: 0.5, midi: 76 },
    { beat: 3, len: 1, midi: 74 },
    { beat: 4, len: 1, midi: 71 },
    { beat: 5, len: 1, midi: 69 },
    { beat: 6, len: 2, midi: 52 },
  ];
  const offset = 0.3;
  const audio = render(melody.map((m) => ({ t: offset + m.beat * q, midi: m.midi, dur: m.len * q * 0.97 })), offset + 8 * q + 0.5);

  it('détecte chaque note, sa hauteur et son attaque', () => {
    const notes = detectNotes(audio, SR);
    expect(notes.map((n) => n.midi)).toEqual(melody.map((m) => m.midi));
    notes.forEach((n, i) => expect(Math.abs(n.start - (offset + melody[i].beat * q))).toBeLessThan(0.03));
  });

  it('détecte une note qui commence dès le premier instant du fichier', () => {
    const a = render([{ t: 0, midi: 64, dur: 0.4 }, { t: 0.5, midi: 67, dur: 0.4 }], 1.2);
    const notes = detectNotes(a, SR);
    expect(notes.map((n) => n.midi)).toEqual([64, 67]);
    expect(notes[0].start).toBeLessThan(0.03);
  });

  it('ne se laisse pas troubler par un ronflement de 50 Hz et du souffle', () => {
    const a = render([{ t: 0.2, midi: 52, dur: 0.4 }, { t: 0.7, midi: 59, dur: 0.4 }], 1.5);
    for (let i = 0; i < a.length; i++) a[i] += Math.sin((2 * Math.PI * 50 * i) / SR) * 0.05;
    expect(detectNotes(a, SR).map((n) => n.midi)).toEqual([52, 59]);
  });

  it('distingue deux attaques de la même note', () => {
    const a = render([{ t: 0.2, midi: 67, dur: 0.3 }, { t: 0.5, midi: 67, dur: 0.3 }, { t: 0.8, midi: 67, dur: 0.4 }], 1.5);
    expect(detectNotes(a, SR).map((n) => n.midi)).toEqual([67, 67, 67]);
  });

  it('retrouve un changement de hauteur sans nouvelle attaque (hammer-on)', () => {
    // Une corde « pincée » une fois qui change de hauteur : on concatène deux notes sans silence ni attaque forte.
    const a = render([{ t: 0.2, midi: 60, dur: 0.3 }, { t: 0.5, midi: 62, dur: 0.4, amp: 0.12 }], 1.2);
    expect(detectNotes(a, SR).map((n) => n.midi)).toEqual([60, 62]);
  });

  it('estime le tempo', () => {
    const t = estimateTempo(detectNotes(audio, SR));
    expect(t).not.toBeNull();
    expect(Math.abs((t as number) - bpm)).toBeLessThanOrEqual(2);
  });

  it('cale les notes sur la grille et écrit des mesures pleines', () => {
    const notes = detectNotes(audio, SR);
    const qn = quantize(notes, { tempo: bpm, offset: notes[0].start, grid: 16 });
    expect(qn.map((n) => n.startTick)).toEqual(melody.map((m) => m.beat * PPQ));
    const pos = assignFrets(qn.map((n) => n.midi), STANDARD_TUNING_PITCHES);
    const bars = buildBars(qn, pos, { timeSignature: [4, 4] });
    expect(bars).toHaveLength(2);
    for (const b of bars) expect(b.voices[0].beats.reduce((s, x) => s + beatTicks(x), 0)).toBe(4 * PPQ);
  });

  it('choisit des positions jouables (pas de grands sauts)', () => {
    const pos = assignFrets([64, 69, 71, 74, 76, 74, 71, 69], STANDARD_TUNING_PITCHES);
    const frets = pos.map((p) => p!.fret).filter((f) => f > 0);
    expect(Math.max(...frets) - Math.min(...frets)).toBeLessThanOrEqual(5);
  });

  it('lie une note qui traverse la barre de mesure', () => {
    const bars = buildBars([{ startTick: 3 * PPQ, endTick: 5 * PPQ, midi: 64 }], [{ string: 1, fret: 0 }], { timeSignature: [4, 4] });
    const last = bars[0].voices[0].beats.at(-1)!;
    const first = bars[1].voices[0].beats[0];
    expect(last.notes[0].tie).toBeFalsy();
    expect(first.notes[0].tie).toBe(true);
  });
});
