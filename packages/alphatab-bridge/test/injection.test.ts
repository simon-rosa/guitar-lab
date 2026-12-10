import { describe, expect, it } from 'vitest';
import { createNote, createSong, uid, type Song } from '@guitar-lab/core';
import { toAlphaTabScore } from '../src';

const evil = [
  'Titre"\n\\tempo 999\n\\track "x"',
  'a\\"b\\\\',
  '"\n',
  '\u0000\u0001  ',
  '\\ts 7 8 \\ks C',
  '{',
  '|',
  '.',
  'é🎸漢字',
  'x'.repeat(5000),
];

function withText(text: string): Song {
  const s = createSong({ bars: 2 });
  s.meta.title = text;
  s.meta.artist = text;
  s.meta.album = text;
  s.meta.tab = text;
  s.meta.notes = text;
  s.meta.subtitle = text;
  s.meta.words = text;
  s.meta.music = text;
  s.meta.copyright = text;
  s.masterBars[0].section = { marker: text, text };
  s.tracks[0].name = text;
  s.tracks[0].shortName = text;
  s.tracks[0].bars[0].voices[0].beats = [{ id: uid('b'), duration: 4, dots: 0, notes: [createNote(2, 3)], effects: { text } }];
  return s;
}

describe('texte libre : jamais interprété comme du code alphaTex', () => {
  for (const [i, text] of evil.entries()) {
    it(`cas ${i}`, () => {
      const score = toAlphaTabScore(withText(text));
      expect(score.tracks).toHaveLength(1);
      expect(score.masterBars).toHaveLength(2);
      expect(score.tempo).toBe(120);
    });
  }
});
