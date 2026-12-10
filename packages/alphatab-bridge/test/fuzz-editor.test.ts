import { describe, expect, it } from 'vitest';
import * as ed from '@guitar-lab/core';
import { createEditorState, createSong, deserializeSong, serializeSong, validateSong, type Duration, type EditorState } from '@guitar-lab/core';
import { toAlphaTabScore } from '../src';

function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}

const DUR: Duration[] = [1, 2, 4, 8, 16, 32, 64];
const TUP = [3, 5, 6, 7, 9] as const;

/** Vérifie que l'état est cohérent : curseur dans les bornes, une mesure par piste et par mesure maîtresse, morceau valide. */
function invariants(s: EditorState, label: string) {
  const song = s.song;
  expect(song.tracks.length, label).toBeGreaterThan(0);
  expect(song.masterBars.length, label).toBeGreaterThan(0);
  for (const t of song.tracks) expect(t.bars.length, `${label}: mesures de ${t.name}`).toBe(song.masterBars.length);
  const c = s.cursor;
  expect(c.track, `${label}: piste`).toBeGreaterThanOrEqual(0);
  expect(c.track, `${label}: piste`).toBeLessThan(song.tracks.length);
  expect(c.bar, `${label}: mesure`).toBeGreaterThanOrEqual(0);
  expect(c.bar, `${label}: mesure`).toBeLessThan(song.masterBars.length);
  const bar = song.tracks[c.track].bars[c.bar];
  // Une voix pas encore créée est admise (elle l'est à la première saisie), mais seulement la suivante.
  expect(c.voice, `${label}: voix`).toBeLessThanOrEqual(Math.max(bar.voices.length, 1));
  expect(c.beat, `${label}: temps`).toBeGreaterThanOrEqual(0);
  expect(c.beat, `${label}: temps`).toBeLessThanOrEqual(bar.voices[c.voice]?.beats.length ?? 0);
  expect(c.string, `${label}: corde`).toBeGreaterThanOrEqual(1);
  expect(c.string, `${label}: corde`).toBeLessThanOrEqual(song.tracks[c.track].tuning.length);
  validateSong(song);
}

describe('éditeur : suites d’opérations aléatoires (reproductibles)', () => {
  for (let seed = 1; seed <= 25; seed++) {
    it(`graine ${seed}`, () => {
      const rand = rng(seed * 7919);
      const pick = <T,>(a: readonly T[]) => a[Math.floor(rand() * a.length)];
      const int = (n: number) => Math.floor(rand() * n);
      let s = createEditorState(createSong({ bars: 1 + int(4), tempo: 60 + int(120) }));
      const ops: Array<[string, () => EditorState]> = [
        ['setFret', () => ed.setFret(s, int(25))],
        ['deleteAtCursor', () => ed.deleteAtCursor(s)],
        ['insertBeatBefore', () => ed.insertBeatBefore(s)],
        ['insertBeatAfter', () => ed.insertBeatAfter(s)],
        ['makeRest', () => ed.makeRest(s)],
        ['setDuration', () => ed.setDuration(s, pick(DUR))],
        ['shiftDuration', () => ed.shiftDuration(s, pick([1, -1] as const))],
        ['toggleDot', () => ed.toggleDot(s)],
        ['toggleTuplet', () => ed.toggleTuplet(s, pick(TUP))],
        ['toggleNoteEffect', () => ed.toggleNoteEffect(s, pick(['hammerPull', 'palmMute', 'letRing', 'vibrato'] as const))],
        ['toggleTie', () => ed.toggleTie(s)],
        ['toggleDeadNote', () => ed.toggleDeadNote(s)],
        ['applyChord', () => ed.applyChord(s, [-1, 3, 2, 0, 1, 0].slice(0, s.song.tracks[s.cursor.track].tuning.length))],
        ['moveRight', () => ed.moveRight(s, rand() < 0.3)],
        ['moveLeft', () => ed.moveLeft(s, rand() < 0.3)],
        ['moveString', () => ed.moveString(s, pick([1, -1, 2, -2]))],
        ['moveBar', () => ed.moveBar(s, pick([1, -1, 3]))],
        ['setVoice', () => ed.setVoice(s, int(2))],
        ['selectTrack', () => ed.selectTrack(s, int(s.song.tracks.length + 1))],
        ['insertBarAfter', () => ed.insertBarAfter(s, int(s.song.masterBars.length), 1 + int(2))],
        ['insertBarBefore', () => ed.insertBarBefore(s, int(s.song.masterBars.length))],
        ['deleteBars', () => ed.deleteBars(s, int(s.song.masterBars.length), int(s.song.masterBars.length))],
        ['duplicateBars', () => ed.duplicateBars(s, int(s.song.masterBars.length))],
        ['moveBars', () => ed.moveBars(s, 0, Math.min(1, s.song.masterBars.length - 1), int(s.song.masterBars.length))],
        ['updateMasterBar', () => ed.updateMasterBar(s, int(s.song.masterBars.length), { timeSignature: [1 + int(12), pick([2, 4, 8, 16])] })],
        ['fillBarWithRests', () => ed.fillBarWithRests(s)],
        ['fillAllIncompleteBars', () => ed.fillAllIncompleteBars(s)],
        ['completeBars', () => ed.completeBars(s)],
        ['addTrack', () => (s.song.tracks.length < 6 ? ed.addTrack(s) : s)],
        ['removeTrack', () => (s.song.tracks.length > 1 ? ed.removeTrack(s, int(s.song.tracks.length)) : s)],
        ['moveTrack', () => ed.moveTrack(s, int(s.song.tracks.length), pick([1, -1]))],
        ['setTuning', () => ed.setTuning(s, int(s.song.tracks.length), [64, 59, 55, 50, 45, 40 - int(3)], rand() < 0.5)],
        ['transpose', () => ed.transpose(s, int(25) - 12)],
        ['copyPaste', () => ed.pasteBeats(s, ed.copySelection(s))],
        ['deleteSelection', () => ed.deleteSelection(s)],
        ['spillOverflow', () => ed.spillOverflow(s, s.cursor.track, s.cursor.bar)],
        ['setSongTempo', () => ed.setSongTempo(s, 10 + int(300))],
      ];
      let last = '';
      for (let i = 0; i < 60; i++) {
        const [name, run] = pick(ops);
        last += ` ${name}`;
        let next: EditorState;
        try {
          next = run();
        } catch (e) {
          throw new Error(`${name} a levé une erreur après :${last}\n${(e as Error).stack}`);
        }
        s = next;
        invariants(s, `après ${name} (étape ${i}, graine ${seed})`);
        if (i % 10 === 9) {
          expect(() => toAlphaTabScore(s.song), `rendu après :${last}`).not.toThrow();
          expect(JSON.parse(JSON.stringify(deserializeSong(serializeSong(s.song)))), 'aller-retour du fichier').toEqual(JSON.parse(JSON.stringify(s.song)));
        }
      }
    });
  }
});
