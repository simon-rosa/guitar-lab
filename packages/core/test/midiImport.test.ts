import { describe, expect, it } from 'vitest';
import {
  beatTicks,
  barCapacityTicks,
  createBeat,
  createNote,
  createSong,
  exportMidi,
  importMidi,
  importMidiReport,
  isMidiFile,
  notePitch,
  placeChord,
  parsePitch,
  type Song,
} from '../src';

// --- Petit générateur de fichiers MIDI pour les tests ------------------------
const vlq = (n: number) => {
  const b = [n & 0x7f];
  while ((n >>= 7)) b.unshift((n & 0x7f) | 0x80);
  return b;
};
const u32 = (n: number) => [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];
type Ev = { t: number; d: number[] };
function track(evs: Ev[], runningStatus = false): number[] {
  evs.sort((a, b) => a.t - b.t);
  const body: number[] = [];
  let last = 0;
  let status = -1;
  for (const e of evs) {
    body.push(...vlq(e.t - last));
    last = e.t;
    if (runningStatus && e.d[0] < 0xf0 && e.d[0] === status) body.push(...e.d.slice(1));
    else body.push(...e.d);
    status = e.d[0] < 0xf0 ? e.d[0] : -1;
  }
  body.push(0, 0xff, 0x2f, 0);
  return [0x4d, 0x54, 0x72, 0x6b, ...u32(body.length), ...body];
}
function file(format: number, ppq: number, tracks: number[][]) {
  return new Uint8Array([0x4d, 0x54, 0x68, 0x64, ...u32(6), 0, format, 0, tracks.length, ppq >> 8, ppq & 0xff, ...tracks.flat()]);
}
/** Note sur `ch` : attaque à `t`, longueur `len`, avec note-off codés en note-on vélocité 0. */
const note = (ch: number, pitch: number, t: number, len: number, vel = 90): Ev[] => [
  { t, d: [0x90 | ch, pitch, vel] },
  { t: t + len, d: [0x90 | ch, pitch, 0] },
];
const tempo = (bpm: number, t = 0): Ev => {
  const us = Math.round(60_000_000 / bpm);
  return { t, d: [0xff, 0x51, 3, (us >> 16) & 0xff, (us >> 8) & 0xff, us & 0xff] };
};
const name = (s: string): Ev => ({ t: 0, d: [0xff, 0x03, s.length, ...[...s].map((c) => c.charCodeAt(0))] });

/** Hauteurs jouées (accords triés) et durées en ticks, liaisons fusionnées. */
function played(song: Song, ti = 0) {
  const t = song.tracks[ti];
  const out: Array<{ at: number; pitches: number[]; len: number }> = [];
  let pos = 0;
  song.masterBars.forEach((mb, bi) => {
    let p = pos;
    for (const b of t.bars[bi].voices[0].beats) {
      const len = beatTicks(b);
      if (b.notes.length) {
        const pitches = b.notes.map((n) => (t.kind === 'drums' ? n.fret : notePitch(t.tuning, t.capo, n.string, n.fret))).sort((a, c) => a - c);
        if (b.notes.every((n) => n.tie) && out.length) out[out.length - 1].len += len;
        else out.push({ at: p, pitches, len });
      }
      p += len;
    }
    pos += barCapacityTicks(mb);
  });
  return out;
}

describe('import MIDI', () => {
  it('reconnaît un fichier MIDI', () => {
    expect(isMidiFile(file(1, 480, [track([])]))).toBe(true);
    expect(isMidiFile(new TextEncoder().encode('pas du tout un fichier midi'))).toBe(false);
  });

  it('relit exactement un fichier exporté par Guitar Lab', () => {
    const song = createSong({ title: 'Aller-retour', bars: 2, tempo: 96 });
    const v0 = song.tracks[0].bars[0].voices[0];
    const v1 = song.tracks[0].bars[1].voices[0];
    v0.beats = [createBeat(8, [createNote(6, 0)]), createBeat(8, [createNote(6, 3)]), createBeat(4, [createNote(5, 2), createNote(4, 2)]), createBeat(2, [createNote(1, 0)])];
    v1.beats = [createBeat(16, [createNote(2, 1)]), createBeat(16, [createNote(2, 3)]), createBeat(8), createBeat(2, [createNote(3, 0)]), createBeat(4, [createNote(1, 12)])];
    const back = importMidi(exportMidi(song));
    expect(back.tempo).toBe(96);
    expect(back.masterBars).toHaveLength(2);
    expect(back.tracks[0].kind).toBe('guitar');
    expect(played(back)).toEqual(played(song));
  });

  it('lit le statut courant, plusieurs canaux en format 0, la batterie et le tempo', () => {
    const evs: Ev[] = [tempo(140), name('Démo'), { t: 0, d: [0xc0, 33] }, { t: 0, d: [0xc1, 0] }];
    for (let i = 0; i < 4; i++) {
      evs.push(...note(0, 40 + i * 2, i * 480, 480)); // basse
      evs.push(...note(9, i % 2 ? 38 : 36, i * 480, 240)); // batterie
      evs.push(...note(1, 60, i * 480, 400), ...note(1, 64, i * 480, 400), ...note(1, 67, i * 480, 400)); // piano
    }
    const song = importMidi(file(0, 480, [track(evs, true)]));
    expect(song.tempo).toBe(140);
    expect(song.meta.title).toBe('Démo');
    const kinds = song.tracks.map((t) => t.kind).sort();
    expect(kinds).toEqual(['bass', 'drums', 'keys']);
    const drums = song.tracks.findIndex((t) => t.kind === 'drums');
    expect(song.tracks[drums].channel).toBe(10);
    expect(played(song, drums).map((n) => n.pitches[0])).toEqual([36, 38, 36, 38]);
    const keys = song.tracks.findIndex((t) => t.kind === 'keys');
    expect(played(song, keys)[0].pitches).toEqual([60, 64, 67]);
    expect(song.tracks[keys].showTablature).toBe(false);
  });

  it('reconnaît les triolets', () => {
    const evs: Ev[] = [];
    // Noire, puis trois croches de triolet, puis une blanche.
    evs.push(...note(0, 64, 0, 480));
    for (let i = 0; i < 3; i++) evs.push(...note(0, 65 + i, 480 + i * 160, 160));
    evs.push(...note(0, 72, 960, 960));
    const r = importMidiReport(file(1, 480, [track(evs)]));
    expect(r.triplets).toBe(true);
    const beats = r.song.tracks[0].bars[0].voices[0].beats;
    expect(beats.map((b) => [b.duration, b.tuplet ?? 0])).toEqual([[4, 0], [8, 3], [8, 3], [8, 3], [2, 0]]);
  });

  it('cale un jeu enregistré imprécis sur la grille', () => {
    const evs: Ev[] = [];
    const jitter = [12, -9, 15, -14, 7, -11, 4, 10];
    for (let i = 0; i < 8; i++) evs.push(...note(0, 60 + i, i * 240 + jitter[i], 200));
    const song = importMidi(file(1, 480, [track(evs)]));
    const notes = played(song);
    expect(notes.map((n) => n.at)).toEqual([0, 480, 960, 1440, 1920, 2400, 2880, 3360]);
    expect(notes.every((n) => n.len === 480)).toBe(true);
  });

  it('lie les notes qui traversent la barre de mesure et met des silences', () => {
    const evs: Ev[] = [...note(0, 64, 960 * 3, 960 * 2), ...note(0, 67, 960 * 6, 480)];
    const song = importMidi(file(1, 960, [track(evs)]));
    const b0 = song.tracks[0].bars[0].voices[0].beats;
    expect(b0[0].notes).toHaveLength(0); // silence avant la note
    expect(b0[b0.length - 1].notes[0].tie).toBeUndefined();
    expect(song.tracks[0].bars[1].voices[0].beats[0].notes[0].tie).toBe(true);
    expect(played(song)).toEqual([
      { at: 2880, pitches: [64], len: 1920 },
      { at: 5760, pitches: [67], len: 480 },
    ]);
  });

  it('suit les changements de signature et de tempo', () => {
    const ts = (n: number, d: number, t: number): Ev => ({ t, d: [0xff, 0x58, 4, n, Math.log2(d), 24, 8] });
    const evs: Ev[] = [tempo(100), ts(3, 4, 0), ts(6, 8, 480 * 3), tempo(80, 480 * 6), ...note(0, 60, 0, 480), ...note(0, 62, 480 * 6, 480)];
    const song = importMidi(file(1, 480, [track(evs)]));
    expect(song.masterBars[0].timeSignature).toEqual([3, 4]);
    expect(song.masterBars[1].timeSignature).toEqual([6, 8]);
    expect(song.masterBars[2].tempo).toBe(80);
  });

  it('place les accords sur des cordes différentes avec une main compacte', () => {
    const std = [64, 59, 55, 50, 45, 40];
    // Do majeur ouvert : C3 E3 G3 C4 E4.
    const c = ['E4', 'C4', 'G3', 'E3', 'C3'].map(parsePitch);
    const pos = placeChord(c, std, 0, 24, 0);
    expect(pos.map((p) => p && `${p.string}:${p.fret}`)).toEqual(['1:0', '2:1', '3:0', '4:2', '5:3']);
    // Une basse trop grave pour une guitare 6 cordes passe en 7 cordes.
    const low = importMidi(file(1, 480, [track([{ t: 0, d: [0xc0, 30] }, ...note(0, 36, 0, 480), ...note(0, 60, 480, 480)])]));
    expect(low.tracks[0].tuning).toHaveLength(7);
  });

  it('refuse un fichier sans note', () => {
    expect(() => importMidi(file(1, 480, [track([tempo(120)])]))).toThrow(/aucune note/);
  });
});

describe('import MIDI : silence initial', () => {
  it('retire les longues mesures vides du début', () => {
    const song = importMidi(file(1, 480, [track([tempo(90, 480 * 4 * 3), ...note(0, 64, 480 * 4 * 10 + 480, 480)])]));
    expect(song.masterBars).toHaveLength(1);
    expect(song.tempo).toBe(90);
    expect(played(song)[0].at).toBe(960);
  });
});
