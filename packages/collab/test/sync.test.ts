import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { createSong, createBar, createNote, uid, type Song } from '@guitar-lab/core';
import { readSong, writeSong, diffLists } from '../src/sync';

/** Relie deux documents comme le ferait le serveur (échange des mises à jour dans les deux sens). */
function link(a: Y.Doc, b: Y.Doc) {
  let on = true;
  a.on('update', (u: Uint8Array, o: unknown) => on && o !== 'remote' && Y.applyUpdate(b, u, 'remote'));
  b.on('update', (u: Uint8Array, o: unknown) => on && o !== 'remote' && Y.applyUpdate(a, u, 'remote'));
  return { pause: () => (on = false), resume: () => { on = true; Y.applyUpdate(b, Y.encodeStateAsUpdate(a), 'remote'); Y.applyUpdate(a, Y.encodeStateAsUpdate(b), 'remote'); } };
}

const withNote = (song: Song, bar: number, fret: number): Song => {
  const s = structuredClone(song);
  s.tracks[0].bars[bar].voices[0].beats = [{ id: uid('b'), duration: 4, dots: 0, notes: [createNote(1, fret)], effects: {} }];
  return s;
};

describe('co-rédaction (document partagé)', () => {
  it('écrit puis relit le même morceau', () => {
    const doc = new Y.Doc();
    const song = withNote(createSong({ bars: 4 }), 1, 5);
    writeSong(doc, song);
    expect(readSong(doc)).toEqual(song);
  });

  it('ne produit aucune opération quand rien ne change', () => {
    const doc = new Y.Doc();
    const song = createSong({ bars: 4 });
    writeSong(doc, song);
    let updates = 0;
    doc.on('update', () => updates++);
    writeSong(doc, structuredClone(song));
    expect(updates).toBe(0);
  });

  it('deux personnes écrivent dans des mesures différentes sans se gêner', () => {
    const a = new Y.Doc(), b = new Y.Doc();
    const base = createSong({ bars: 4 });
    writeSong(a, base);
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
    const l = link(a, b);
    l.pause();
    writeSong(a, withNote(readSong(a)!, 0, 3));
    writeSong(b, withNote(readSong(b)!, 3, 7));
    l.resume();
    for (const d of [a, b]) {
      const s = readSong(d)!;
      expect(s.tracks[0].bars[0].voices[0].beats[0].notes[0].fret).toBe(3);
      expect(s.tracks[0].bars[3].voices[0].beats[0].notes[0].fret).toBe(7);
    }
    expect(readSong(a)).toEqual(readSong(b));
  });

  it('insertions simultanées de mesures : tout est conservé et les deux côtés convergent', () => {
    const a = new Y.Doc(), b = new Y.Doc();
    writeSong(a, createSong({ bars: 3 }));
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
    const l = link(a, b);
    l.pause();
    const insert = (s: Song, at: number): Song => {
      const c = structuredClone(s);
      c.masterBars.splice(at, 0, structuredClone(c.masterBars[0]));
      c.tracks.forEach((t) => t.bars.splice(at, 0, createBar()));
      return c;
    };
    writeSong(a, insert(readSong(a)!, 1));
    writeSong(b, insert(readSong(b)!, 2));
    l.resume();
    const sa = readSong(a)!, sb = readSong(b)!;
    expect(sa).toEqual(sb);
    expect(sa.masterBars.length).toBe(5);
    expect(sa.tracks[0].bars.length).toBe(5);
  });

  it("supprimer une mesure garde l'identité des autres (une modification concurrente survit)", () => {
    const a = new Y.Doc(), b = new Y.Doc();
    writeSong(a, withNote(withNote(createSong({ bars: 4 }), 0, 1), 2, 2));
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
    const l = link(a, b);
    l.pause();
    const del = (s: Song): Song => { const c = structuredClone(s); c.masterBars.splice(0, 1); c.tracks.forEach((t) => t.bars.splice(0, 1)); return c; };
    writeSong(a, del(readSong(a)!));
    writeSong(b, withNote(readSong(b)!, 3, 9));
    l.resume();
    const s = readSong(a)!;
    expect(readSong(b)).toEqual(s);
    expect(s.masterBars.length).toBe(3);
    expect(s.tracks[0].bars[2].voices[0].beats[0].notes[0].fret).toBe(9);
    expect(s.tracks[0].bars[1].voices[0].beats[0].notes[0].fret).toBe(2);
  });

  it('reconnaît une modification (même position) et pas un remplacement', () => {
    const d = diffLists(
      [{ key: null, d: 'a' }, { key: null, d: 'b' }, { key: null, d: 'c' }],
      [{ key: null, d: 'a' }, { key: null, d: 'B' }, { key: null, d: 'c' }],
    );
    expect(d.matchOfNew).toEqual([0, 1, 2]);
    expect(d.deleted).toEqual([]);
  });

  it('ajouter une piste puis régler son volume', () => {
    const a = new Y.Doc();
    const s0 = createSong({ bars: 2 });
    writeSong(a, s0);
    const s1 = structuredClone(s0);
    s1.tracks.push({ ...structuredClone(s0.tracks[0]), id: uid('t'), name: 'Basse' });
    writeSong(a, s1);
    const s2 = structuredClone(s1);
    s2.tracks[1].volume = 0.3;
    writeSong(a, s2);
    expect(readSong(a)).toEqual(s2);
  });
});
