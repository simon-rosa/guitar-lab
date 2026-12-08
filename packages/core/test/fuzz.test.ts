import { describe, expect, it } from 'vitest';
import { createNote, createSong, exportAsciiTab, exportMidi, importAsciiTab, importMidiReport, uid, validateSong } from '../src';

/** Générateur pseudo-aléatoire reproductible. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}

const sample = () => {
  const s = createSong({ bars: 4 });
  s.tracks[0].bars[0].voices[0].beats = [1, 2, 3].map((n) => ({ id: uid('b'), duration: 8 as const, dots: 0 as const, notes: [createNote(n, n * 2)], effects: {} }));
  return s;
};

/** Un import peut refuser un fichier (Error), mais jamais boucler longtemps ni produire un morceau invalide. */
function tryImport(fn: () => { song: unknown } | unknown) {
  const t0 = Date.now();
  let out: unknown;
  try {
    out = fn();
  } catch (e) {
    expect(e).toBeInstanceOf(Error);
  }
  expect(Date.now() - t0).toBeLessThan(3000);
  return out;
}

describe('import de fichiers corrompus (fuzzing reproductible)', () => {
  it('MIDI : octets mutés', () => {
    const base = exportMidi(sample());
    const rand = rng(42);
    for (let i = 0; i < 300; i++) {
      const b = base.slice();
      for (let k = 0, n = 1 + Math.floor(rand() * 8); k < n; k++) b[Math.floor(rand() * b.length)] = Math.floor(rand() * 256);
      const out = tryImport(() => importMidiReport(rand() < 0.2 ? b.slice(0, Math.floor(rand() * b.length)) : b)) as { song: unknown } | undefined;
      if (out) expect(() => validateSong(out.song)).not.toThrow();
    }
  });

  it('MIDI : octets entièrement aléatoires', () => {
    const rand = rng(7);
    for (let i = 0; i < 200; i++) {
      const b = new Uint8Array(Math.floor(rand() * 400)).map(() => Math.floor(rand() * 256));
      tryImport(() => importMidiReport(b));
    }
  });

  it('MIDI : en-tête valide mais durées gigantesques ne gèlent pas l’application', () => {
    const base = exportMidi(sample());
    const b = new Uint8Array(base.length + 8);
    b.set(base);
    // Un delta-time de 4 × 0xFF… au milieu d’une piste : ne doit pas créer des millions de mesures.
    for (let i = 24; i < b.length - 8; i++) if (b[i] === 0x90) { b.set([0xff, 0xff, 0xff, 0x7f], i - 1); break; }
    const out = tryImport(() => importMidiReport(b)) as { song: { masterBars: unknown[] } } | undefined;
    if (out) expect(out.song.masterBars.length).toBeLessThanOrEqual(5000);
  });

  it('tablature texte : lignes aléatoires et très longues', () => {
    const rand = rng(99);
    const alphabet = 'e|B|G|D|A|E|-0123456789hpb/\\~()xX \n\t';
    for (let i = 0; i < 150; i++) {
      let t = '';
      for (let k = 0, n = Math.floor(rand() * 600); k < n; k++) t += alphabet[Math.floor(rand() * alphabet.length)];
      tryImport(() => importAsciiTab(t));
    }
    tryImport(() => importAsciiTab(('e|' + '-'.repeat(200000) + '|\n').repeat(6)));
  });

  it('tablature texte : l’export puis l’import redonne un morceau valide', () => {
    const song = importAsciiTab(exportAsciiTab(sample(), { track: 0 }));
    expect(() => validateSong(song)).not.toThrow();
  });
});

describe('MIDI : valeurs limites de mixage', () => {
  it('panoramique à fond à gauche : reste dans [-1, 1]', () => {
    const base = exportMidi(sample());
    // Piste avec CC10 = 0 (gauche) puis CC7 = 127.
    const events = [0x00, 0xb0, 10, 0, 0x00, 0xb0, 7, 127];
    const track = Uint8Array.from([0x4d, 0x54, 0x72, 0x6b, 0, 0, 0, events.length + 4, ...events, 0x00, 0xff, 0x2f, 0x00]);
    const merged = new Uint8Array(base.length + track.length);
    merged.set(base);
    merged.set(track, base.length);
    merged[11] = merged[11] + 1; // une piste de plus dans l'en-tête
    const { song } = importMidiReport(merged);
    for (const t of song.tracks) {
      expect(t.pan).toBeGreaterThanOrEqual(-1);
      expect(t.pan).toBeLessThanOrEqual(1);
    }
  });
});
