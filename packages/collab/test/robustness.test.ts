import { describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import { createNote, createSong, uid } from '@guitar-lab/core';
import { readSong, writeSong } from '../src/sync';

const fresh = () => {
  const doc = new Y.Doc();
  writeSong(doc, createSong({ bars: 2 }));
  return doc;
};
const quiet = () => vi.spyOn(console, 'warn').mockImplementation(() => {});

describe('document de co-rédaction reçu d’une autre machine', () => {
  it('ignore une mesure dont le contenu n’est pas du JSON', () => {
    const w = quiet();
    const doc = fresh();
    doc.getArray<Y.Map<unknown>>('masters').get(0).set('d', 'pas du json');
    expect(readSong(doc)).toBeNull();
    w.mockRestore();
  });

  it('ignore une piste sans contenu', () => {
    const w = quiet();
    const doc = fresh();
    doc.getArray<Y.Map<unknown>>('tracks').get(0).delete('d');
    expect(readSong(doc)).toBeNull();
    w.mockRestore();
  });

  it('ignore une en-tête corrompue', () => {
    const w = quiet();
    const doc = fresh();
    doc.getMap<string>('head').set('d', '{"tempo":');
    expect(readSong(doc)).toBeNull();
    w.mockRestore();
  });

  it('refuse une case ou un tempo absurdes envoyés par un pair malveillant', () => {
    const w = quiet();
    const song = createSong({ bars: 2 });
    song.tracks[0].bars[0].voices[0].beats = [{ id: uid('b'), duration: 4, dots: 0, notes: [createNote(1, 5)], effects: {} }];
    const evil = structuredClone(song);
    evil.tracks[0].bars[0].voices[0].beats[0].notes[0].fret = 1e12;
    const doc = new Y.Doc();
    writeSong(doc, evil);
    expect(readSong(doc)).toBeNull();
    const doc2 = new Y.Doc();
    writeSong(doc2, { ...song, tempo: -3 });
    expect(readSong(doc2)).toBeNull();
    w.mockRestore();
  });

  it('un document valide reste lisible', () => {
    expect(readSong(fresh())?.masterBars).toHaveLength(2);
  });

  it('un document vide donne null sans erreur', () => {
    expect(readSong(new Y.Doc())).toBeNull();
  });
});

import { newRoomCode, parseInvite } from '../src/session';

describe('invitations', () => {
  it('n’accepte que ws:// et wss:// avec un code valide', () => {
    expect(parseInvite('wss://exemple.org/abcdefgh12345')).toEqual({ server: 'wss://exemple.org', room: 'abcdefgh12345' });
    expect(parseInvite('ws://127.0.0.1:1234/abcdefgh')).toEqual({ server: 'ws://127.0.0.1:1234', room: 'abcdefgh' });
    for (const bad of ['javascript:alert(1)', 'https://exemple.org/abcdefgh', 'file:///etc/passwd', 'wss://exemple.org/court', 'wss://exemple.org/abc defgh1', 'wss://exemple.org/../abcdefgh', '', 'wss://']) {
      expect(parseInvite(bad), bad).toBeNull();
    }
  });

  it('les codes de salle sont valides pour le serveur et ne se répètent pas', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 500; i++) {
      const c = newRoomCode();
      expect(c).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
      seen.add(c);
    }
    expect(seen.size).toBe(500);
  });
});
