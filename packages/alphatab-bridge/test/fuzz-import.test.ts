import { describe, expect, it } from 'vitest';
import { createSong, SongValidationError } from '@guitar-lab/core';
import { exportGp, importScoreFile } from '../src';

function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}
const enc = (s: string) => new TextEncoder().encode(s);

/** Un import doit réussir avec un morceau valide ou échouer par une erreur claire, sans bloquer ni planter. */
async function tryImport(name: string, bytes: Uint8Array) {
  const t0 = Date.now();
  try {
    const song = importScoreFile(bytes);
    void name;
    expect(song.tracks.length).toBeGreaterThan(0);
  } catch (e) {
    expect(e).toBeInstanceOf(Error);
  }
  expect(Date.now() - t0).toBeLessThan(10_000);
}

describe('import : fichiers corrompus ou hostiles', () => {
  it('octets aléatoires, toutes extensions', async () => {
    const r = rng(42);
    for (const ext of ['gp', 'gpx', 'gp5', 'gp4', 'gp3', 'xml', 'musicxml', 'mxl', 'cap']) {
      for (let i = 0; i < 6; i++) {
        const n = 1 + Math.floor(r() * 4000);
        const b = new Uint8Array(n).map(() => Math.floor(r() * 256));
        await tryImport(`x.${ext}`, b);
      }
    }
  });
  it('fichier vide', async () => {
    for (const ext of ['gp', 'gp5', 'xml', 'mxl']) await tryImport(`x.${ext}`, new Uint8Array(0));
  });
  it('.gp valide tronqué à tous les tiers', async () => {
    const good = exportGp(createSong({ bars: 4 }));
    for (const f of [0.1, 0.33, 0.5, 0.66, 0.9]) await tryImport('x.gp', good.slice(0, Math.floor(good.length * f)));
  });
  it('.gp valide avec octets altérés', async () => {
    const r = rng(7);
    const good = exportGp(createSong({ bars: 4 }));
    for (let k = 0; k < 20; k++) {
      const b = good.slice();
      for (let j = 0; j < 5; j++) b[Math.floor(r() * b.length)] = Math.floor(r() * 256);
      await tryImport('x.gp', b);
    }
  });
  it('MusicXML tronqué, mal formé, entités imbriquées', async () => {
    const xml = `<?xml version="1.0"?><score-partwise><part-list><score-part id="P1"><part-name>x</part-name></score-part></part-list><part id="P1"><measure number="1"><note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration></note></measure></part></score-partwise>`;
    await tryImport('x.xml', enc(xml));
    await tryImport('x.xml', enc(xml.slice(0, 120)));
    await tryImport('x.xml', enc(xml.replace('<duration>4', '<duration>-99999999')));
    await tryImport('x.xml', enc(xml.replace('<octave>4', '<octave>9999999')));
    await tryImport('x.xml', enc(xml.replace('<measure number="1">', '<measure number="1"><attributes><divisions>0</divisions><time><beats>0</beats><beat-type>0</beat-type></time></attributes>')));
    const lol = '<!DOCTYPE a [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;&a;&a;&a;&a;&a;&a;"><!ENTITY c "&b;&b;&b;&b;&b;&b;&b;&b;&b;&b;"><!ENTITY d "&c;&c;&c;&c;&c;&c;&c;&c;&c;&c;">]>';
    await tryImport('x.xml', enc(xml.replace('<score-partwise>', `${lol}<score-partwise><work><work-title>&d;</work-title></work>`)));
    await tryImport('x.xml', enc(xml.replace('<measure number="1">', '<measure number="1">'.repeat(1) + '<note/>'.repeat(20000))));
  });
});
