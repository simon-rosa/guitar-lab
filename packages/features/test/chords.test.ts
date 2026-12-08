import { describe, expect, it } from 'vitest';
import { validateSong, createSong, type Song } from '@guitar-lab/core';
import { assignChordFrets, buildBarsChords, cleanPolyNotes, groupChords, quantizeChords, type RawPolyNote } from '../src/input/chords';
import fixture from './poly-fixture.json';

const STANDARD = [64, 59, 55, 50, 45, 40];
const n = (start: number, midi: number, end = start + 0.5) => ({ start, end, midi, cents: 0, level: -10 });

function score(est: Array<{ start: number; midi: number }>, truth: Array<{ t: number; midi: number }>) {
  const used = new Set<number>();
  let tp = 0;
  for (const t of truth) {
    const k = est.findIndex((e, i) => !used.has(i) && e.midi === t.midi && Math.abs(e.start - t.t) < 0.08);
    if (k >= 0) { used.add(k); tp++; }
  }
  return { precision: tp / est.length, recall: tp / truth.length };
}

describe('nettoyage des notes du modèle', () => {
  it('améliore nettement la précision sans perdre de notes justes', () => {
    const raw = fixture.raw as RawPolyNote[];
    const before = score(raw.map((r) => ({ start: r.start, midi: r.midi })), fixture.truth);
    const cleaned = cleanPolyNotes(raw);
    const after = score(cleaned, fixture.truth);
    expect(after.precision).toBeGreaterThan(before.precision + 0.2);
    expect(after.recall).toBeGreaterThanOrEqual(before.recall - 0.01);
    expect(after.recall).toBeGreaterThan(0.8);
  });

  it('retire les notes hors tessiture de guitare et les notes très brèves', () => {
    const raw: RawPolyNote[] = [
      { start: 0, end: 1, midi: 36, amp: 1, onset: 1 },
      { start: 0, end: 1, midi: 100, amp: 1, onset: 1 },
      { start: 0, end: 0.02, midi: 60, amp: 1, onset: 1 },
      { start: 0, end: 1, midi: 60, amp: 1, onset: 1 },
    ];
    expect(cleanPolyNotes(raw).map((x) => x.midi)).toEqual([60]);
  });

  it('une note qui résonne encore n’est réattaquée que si l’attaque est nette', () => {
    const raw: RawPolyNote[] = [
      { start: 0, end: 1, midi: 52, amp: 1, onset: 1 },
      { start: 0.5, end: 1, midi: 52, amp: 1, onset: 0.6 },
      { start: 1.2, end: 2, midi: 52, amp: 1, onset: 0.99 },
    ];
    expect(cleanPolyNotes(raw).map((x) => x.start)).toEqual([0, 1.2]);
  });

  it('retire l’harmonique faible d’une note simultanée mais garde un doublage d’octave', () => {
    const raw: RawPolyNote[] = [
      { start: 0, end: 1, midi: 45, amp: 1, onset: 1 },
      { start: 0.01, end: 1, midi: 64, amp: 0.3, onset: 1 },
      { start: 0.01, end: 1, midi: 57, amp: 0.9, onset: 1 },
    ];
    expect(cleanPolyNotes(raw).map((x) => x.midi).sort()).toEqual([45, 57]);
  });
});

describe('accords', () => {
  it('regroupe les notes d’un strum et sépare les arpèges', () => {
    const g = groupChords([n(0.2, 48), n(0.212, 52), n(0.224, 55), n(0.5, 60), n(0.8, 64), n(0.81, 64)]);
    expect(g.map((x) => x.length)).toEqual([3, 1, 1]);
  });

  it('cale les accords sur la grille et fusionne ceux qui tombent au même endroit', () => {
    const q = quantizeChords(groupChords([n(0.0, 48, 0.9), n(0.01, 52, 0.9), n(0.25, 55, 1.0)]), { tempo: 120, offset: 0, grid: 8 });
    expect(q.map((x) => x.midis)).toEqual([[48, 52], [55]]);
    expect(q[0].startTick).toBe(0);
    expect(q[1].startTick).toBe(480);
  });

  it('trouve le doigté ouvert de Do majeur', () => {
    const [pos] = assignChordFrets([[48, 52, 55, 60, 64]], STANDARD);
    expect(pos).toEqual([
      { string: 5, fret: 3 },
      { string: 4, fret: 2 },
      { string: 3, fret: 0 },
      { string: 2, fret: 1 },
      { string: 1, fret: 0 },
    ]);
  });

  it('une note par corde et pas plus de 4 cases d’écart', () => {
    const chords = [[40, 47, 52, 56, 59, 64], [43, 47, 50, 55, 59, 67], [45, 52, 57, 60, 64]];
    for (const fs of assignChordFrets(chords, STANDARD)) {
      const placed = fs.filter(Boolean) as Array<{ string: number; fret: number }>;
      expect(new Set(placed.map((p) => p.string)).size).toBe(placed.length);
      const fr = placed.map((p) => p.fret).filter((f) => f > 0);
      if (fr.length) expect(Math.max(...fr) - Math.min(...fr)).toBeLessThanOrEqual(3);
    }
  });

  it('retire la note injouable au lieu de renoncer à tout l’accord', () => {
    const [pos] = assignChordFrets([[48, 52, 20]], STANDARD);
    expect(pos[2]).toBeNull();
    expect(pos[0]).not.toBeNull();
    expect(pos[1]).not.toBeNull();
  });

  it('ne place jamais deux notes sur la même corde même s’il y a plus de notes que de cordes', () => {
    const [pos] = assignChordFrets([[40, 41, 45, 46, 50, 51, 55]], STANDARD);
    const placed = pos.filter(Boolean) as Array<{ string: number }>;
    expect(new Set(placed.map((p) => p.string)).size).toBe(placed.length);
  });

  it('écrit des mesures valides avec plusieurs notes par temps', () => {
    const q = quantizeChords(groupChords([n(0, 48, 1), n(0.01, 52, 1), n(0.02, 55, 1), n(1, 43, 2), n(1.01, 47, 2)]), { tempo: 120, offset: 0, grid: 8 });
    const f = assignChordFrets(q.map((c) => c.midis), STANDARD);
    const bars = buildBarsChords(q, f, { timeSignature: [4, 4] });
    expect(bars[0].voices[0].beats[0].notes).toHaveLength(3);
    const song: Song = createSong({ bars: bars.length });
    song.tracks[0].bars = bars;
    expect(() => validateSong(song)).not.toThrow();
  });
});
