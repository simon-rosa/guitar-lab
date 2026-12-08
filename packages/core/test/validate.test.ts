import { describe, expect, it } from 'vitest';
import { createNote, createSong, deserializeSong, LIMITS, NativeFormatError, safeFileName, serializeSong, uid, validateSong, type Song } from '../src';

const good = (): Song => {
  const s = createSong({ bars: 3 });
  s.tracks[0].bars[0].voices[0].beats = [{ id: uid('b'), duration: 8, dots: 1, notes: [createNote(2, 5)], effects: {} }];
  return s;
};
const file = (song: unknown) => JSON.stringify({ app: 'guitar-lab', formatVersion: 1, savedAt: '', song });

describe('contrôle d’un morceau venu de l’extérieur', () => {
  it('accepte un morceau normal et un aller-retour de fichier', () => {
    expect(() => validateSong(good())).not.toThrow();
    expect(deserializeSong(serializeSong(good())).tracks).toHaveLength(1);
  });

  const mutations: Array<[string, (s: Song) => void]> = [
    ['tempo nul', (s) => { s.tempo = 0; }],
    ['tempo NaN', (s) => { s.tempo = Number.NaN; }],
    ['aucune piste', (s) => { s.tracks = []; }],
    ['aucune mesure', (s) => { s.masterBars = []; }],
    ['trop de pistes', (s) => { s.tracks = Array.from({ length: LIMITS.tracks + 1 }, () => structuredClone(s.tracks[0])); }],
    ['case négative', (s) => { s.tracks[0].bars[0].voices[0].beats[0].notes[0].fret = -1; }],
    ['case énorme', (s) => { s.tracks[0].bars[0].voices[0].beats[0].notes[0].fret = 1e9; }],
    ['case décimale', (s) => { s.tracks[0].bars[0].voices[0].beats[0].notes[0].fret = 2.5; }],
    ['corde 0', (s) => { s.tracks[0].bars[0].voices[0].beats[0].notes[0].string = 0; }],
    ['durée inconnue', (s) => { (s.tracks[0].bars[0].voices[0].beats[0] as { duration: number }).duration = 7; }],
    ['points invalides', (s) => { (s.tracks[0].bars[0].voices[0].beats[0] as { dots: number }).dots = 5; }],
    ['trop de notes sur un temps', (s) => { s.tracks[0].bars[0].voices[0].beats[0].notes = Array.from({ length: LIMITS.notesPerBeat + 1 }, () => createNote(1, 0)); }],
    ['titre gigantesque', (s) => { s.meta.title = 'x'.repeat(LIMITS.text + 1); }],
    ['signature 0/4', (s) => { s.masterBars[0].timeSignature = [0, 4]; }],
    ['programme hors limites', (s) => { s.tracks[0].program = 4000; }],
    ['accordage vide', (s) => { s.tracks[0].tuning = []; }],
  ];
  for (const [name, mutate] of mutations) {
    it(`refuse : ${name}`, () => {
      const s = good();
      mutate(s);
      expect(() => validateSong(s)).toThrow();
      expect(() => deserializeSong(file(s))).toThrow(NativeFormatError);
    });
  }

  it('refuse proprement les fichiers qui ne sont pas des morceaux', () => {
    for (const bad of ['{', 'null', '[]', '{"app":"guitar-lab","song":{}}', '{"app":"guitar-lab","song":{"masterBars":1,"tracks":2}}', file('x'), file(null)]) {
      expect(() => deserializeSong(bad), bad).toThrow(NativeFormatError);
    }
  });

  it('ne se laisse pas polluer par __proto__', () => {
    const text = file(good()).replace('"meta"', '"__proto__":{"polluted":true},"meta"');
    deserializeSong(text);
    expect(({} as { polluted?: boolean }).polluted).toBeUndefined();
  });
});

describe('noms de fichier', () => {
  it('remplace les caractères interdits et les noms réservés Windows', () => {
    expect(safeFileName('a/b\\c:d*e?f"g<h>i|j')).not.toMatch(/[\\/:*?"<>|]/);
    expect(safeFileName('CON')).not.toMatch(/^con$/i);
    expect(safeFileName('nul')).not.toMatch(/^nul$/i);
    expect(safeFileName('Lpt1')).not.toMatch(/^lpt1$/i);
  });
  it('supprime points et espaces en fin, points en tête, contrôles', () => {
    expect(safeFileName('Riff. . ')).toBe('Riff');
    expect(safeFileName('..')).toBe('morceau');
    expect(safeFileName('..\\..\\secret')).not.toMatch(/[\\/]/);
    expect(safeFileName('a\u0000b\u001fc')).toBe('a-b-c');
  });
  it('plafonne la longueur et gère le vide', () => {
    expect(safeFileName('x'.repeat(500)).length).toBeLessThanOrEqual(80);
    expect(safeFileName('')).toBe('morceau');
    expect(safeFileName('   ')).toBe('morceau');
  });
});
