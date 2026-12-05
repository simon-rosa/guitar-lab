import { describe, expect, it } from 'vitest';
import { assembleSongs, createSong, presetBlocks, presetRoutes, splitBlocks, type AssembleOptions, type Song } from '../src';

/** Morceau de `bars` mesures : une noire par mesure, case = numéro de mesure + base, sur la corde 1. */
function song(title: string, bars: number, base: number, opts: Partial<{ tempo: number; tuning: number[]; name: string; sections: Record<number, string> }> = {}): Song {
  const s = createSong({ title, bars, tempo: opts.tempo ?? 120 });
  s.tracks[0].name = opts.name ?? 'Guitare';
  if (opts.tuning) s.tracks[0].tuning = opts.tuning;
  s.tracks[0].bars.forEach((b, i) => {
    b.voices = [{ beats: [{ id: `${title}${i}`, duration: 1, dots: 0, notes: [{ string: 1, fret: base + i, effects: {} }], effects: {} }] }];
  });
  for (const [i, text] of Object.entries(opts.sections ?? {})) s.masterBars[Number(i)].section = { marker: '', text };
  return s;
}
const frets = (s: Song, t = 0) => s.tracks[t].bars.map((b) => b.voices[0]?.beats[0]?.notes[0]?.fret ?? null);
const base = (a: Song, b: Song, over: Partial<AssembleOptions> = {}): AssembleOptions => ({
  blocks: presetBlocks(a, b, 'a-then-b', { a: 'A', b: 'B' }),
  ...presetRoutes(a, b, 'into-a'),
  keepPitch: true,
  sectionMarkers: true,
  collision: 'voice',
  stripDirections: true,
  ...over,
});

describe('assembler deux morceaux', () => {
  const A = song('A', 3, 0);
  const B = song('B', 2, 10, { tempo: 90 });

  it('le 1 puis le 2, dans les mêmes pistes, avec changement de tempo et section', () => {
    const r = assembleSongs(A, B, base(A, B));
    expect(frets(r.song)).toEqual([0, 1, 2, 10, 11]);
    expect(r.song.tracks).toHaveLength(1);
    expect(r.song.masterBars[3].tempo).toBe(90);
    expect(r.song.masterBars[3].section?.text).toBe('B');
  });

  it('le 2 puis le 1', () => {
    const r = assembleSongs(A, B, base(A, B, { blocks: presetBlocks(A, B, 'b-then-a', { a: 'A', b: 'B' }) }));
    expect(frets(r.song)).toEqual([10, 11, 0, 1, 2]);
    expect(r.song.tempo).toBe(90);
    expect(r.song.masterBars[2].tempo).toBe(120);
  });

  it('les deux en même temps, dans des pistes séparées, à partir de la mesure 2', () => {
    const r = assembleSongs(A, B, { ...base(A, B), blocks: presetBlocks(A, B, 'together', { a: 'A', b: 'B' }, 1), ...presetRoutes(A, B, 'separate') });
    expect(r.song.tracks).toHaveLength(2);
    expect(frets(r.song, 0)).toEqual([0, 1, 2]);
    expect(frets(r.song, 1)).toEqual([null, 10, 11]);
    expect(r.collisions).toBe(0);
  });

  it('ensemble dans la même piste : la seconde partie va en voix 2 (collision signalée)', () => {
    const r = assembleSongs(A, B, base(A, B, { blocks: presetBlocks(A, B, 'together', { a: 'A', b: 'B' }) }));
    expect(r.collisions).toBe(2);
    expect(r.song.tracks[0].bars[0].voices[1].beats[0].notes[0].fret).toBe(10);
    const keep = assembleSongs(A, B, base(A, B, { blocks: presetBlocks(A, B, 'together', { a: 'A', b: 'B' }), collision: 'keep' }));
    expect(frets(keep.song)).toEqual([0, 1, 2]);
  });

  it('bloc par bloc : réordonner, retirer, superposer (rebase interactif)', () => {
    const C = song('C', 4, 0, { sections: { 0: 'Intro', 2: 'Refrain' } });
    const D = song('D', 4, 20, { sections: { 0: 'Couplet', 2: 'Solo' } });
    const bc = splitBlocks(C, 'A', 'sections', 'C');
    const bd = splitBlocks(D, 'B', 'sections', 'D');
    expect(bc.map((x) => x.label)).toEqual(['Intro (m. 1–2)', 'Refrain (m. 3–4)']);
    // Intro de C, Solo de D, Refrain de C joué avec le couplet de D ; le reste retiré.
    const blocks = [bc[0], bd[1], bc[1], { ...bd[0], action: 'together' as const }];
    const r = assembleSongs(C, D, { ...base(C, D), blocks, ...presetRoutes(C, D, 'separate') });
    expect(frets(r.song, 0)).toEqual([0, 1, null, null, 2, 3]);
    expect(frets(r.song, 1)).toEqual([null, null, 22, 23, 20, 21]);
  });

  it('verse une piste dans une autre en gardant les hauteurs (accordage différent)', () => {
    const dropD = song('B', 1, 5, { tuning: [64, 59, 55, 50, 45, 38] });
    dropD.tracks[0].bars[0].voices[0].beats[0].notes[0] = { string: 6, fret: 0, effects: {} }; // Ré grave
    const r = assembleSongs(A, dropD, base(A, dropD));
    const n = r.song.tracks[0].bars[3].voices[0].beats[0].notes;
    // Ré grave (MIDI 38) introuvable en accordage standard (Mi grave = 40) : note retirée et signalée.
    expect(n).toHaveLength(0);
    expect(r.droppedNotes).toBe(1);
    dropD.tracks[0].bars[0].voices[0].beats[0].notes[0] = { string: 6, fret: 7, effects: {} }; // La (45)
    const r2 = assembleSongs(A, dropD, base(A, dropD));
    expect(r2.song.tracks[0].bars[3].voices[0].beats[0].notes[0]).toMatchObject({ string: 6, fret: 5 });
    const r3 = assembleSongs(A, dropD, base(A, dropD, { keepPitch: false }));
    expect(r3.song.tracks[0].bars[3].voices[0].beats[0].notes[0]).toMatchObject({ string: 6, fret: 7 });
  });

  it('dans les pistes de l’autre morceau', () => {
    const r = assembleSongs(A, B, { ...base(A, B), ...presetRoutes(A, B, 'into-b') });
    expect(r.song.tracks).toHaveLength(1);
    expect(frets(r.song)).toEqual([0, 1, 2, 10, 11]);
  });

  it('garde les commentaires du morceau ouvert sur leur mesure', () => {
    const C = song('C', 2, 0);
    C.masterBars[1].id = 'mb1';
    C.comments = [{ id: 'c1', barId: 'mb1', author: 'Simon', text: 'ici', at: 1 }];
    const r = assembleSongs(C, B, base(C, B, { blocks: presetBlocks(C, B, 'b-then-a', { a: 'C', b: 'B' }) }));
    expect(r.song.masterBars.findIndex((m) => m.id === 'mb1')).toBe(3);
    expect(r.song.comments).toHaveLength(1);
  });
});
