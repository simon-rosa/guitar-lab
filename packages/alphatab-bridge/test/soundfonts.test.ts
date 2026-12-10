import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const dir = path.join(root, 'apps/desktop/public/soundfont/msbasic');
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sf3'));

/** Blocs RIFF (récursif dans les LIST) dont la taille est impaire : alphaTab ne lit alors aucun instrument. */
function oddChunks(b: Buffer, start = 12, end = b.length, out: string[] = []): string[] {
  let i = start;
  while (i + 8 <= end) {
    const id = b.toString('latin1', i, i + 4);
    const size = b.readUInt32LE(i + 4);
    if (size & 1) out.push(`${id}(${size})`);
    if (id === 'LIST') oddChunks(b, i + 12, i + 8 + size, out);
    i += 8 + size + (size & 1);
  }
  return out;
}

describe('banques MuseScore livrées', () => {
  it('les 86 fichiers (un par groupe d’instruments) sont présents', () => expect(files.length).toBe(86));

  it('aucun bloc RIFF de taille impaire (sinon l’instrument reste muet dans alphaTab)', () => {
    const bad = files.map((f) => [f, oddChunks(fs.readFileSync(path.join(dir, f)), 12, 8 + fs.readFileSync(path.join(dir, f)).readUInt32LE(4))] as const).filter(([, odd]) => odd.length);
    expect(bad).toEqual([]);
  });

  it('le script de normalisation corrige un fichier fautif et ne touche pas un fichier sain', async () => {
    const mod = (await import(path.join(root, 'scripts/fix-soundfont-padding.mjs'))) as { normalizeSoundFont: (b: Buffer) => Buffer };
    const good = fs.readFileSync(path.join(dir, files[0]));
    expect(mod.normalizeSoundFont(good).equals(good)).toBe(true);
    // Fabrique un fichier fautif : retire l'octet de bourrage du bloc « smpl » de taille impaire en le déclarant sans remplissage.
    const tiny = Buffer.concat([
      Buffer.from('RIFF'), Buffer.from([0, 0, 0, 0]), Buffer.from('sfbk'),
      Buffer.from('LIST'), Buffer.from([14, 0, 0, 0]), Buffer.from('sdta'),
      Buffer.from('smpl'), Buffer.from([1, 0, 0, 0]), Buffer.from([7, 0]),
    ]);
    tiny.writeUInt32LE(tiny.length - 8, 4);
    const fixed = mod.normalizeSoundFont(tiny);
    expect(oddChunks(fixed, 12, 8 + fixed.readUInt32LE(4))).toEqual([]);
    expect(fixed.readUInt32LE(4) + 8).toBe(fixed.length);
  });
});
