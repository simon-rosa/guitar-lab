// Normalise le conteneur RIFF des banques SoundFont (.sf2 / .sf3) : tous les blocs reçoivent une taille PAIRE
// (un octet nul est ajouté à la fin des blocs de taille impaire et leur taille déclarée augmente de un).
//
// Pourquoi : le lecteur de banques d'alphaTab ignore l'octet de remplissage que la norme RIFF place après un bloc
// de taille impaire. Sur ces fichiers il lit alors zéro instrument et l'instrument reste muet, sans aucune erreur.
// Les 3 quarts des fichiers MS Basic ont un bloc « smpl » de taille impaire (suite de flux Ogg).
// Les positions des échantillons ne changent pas : le contenu des blocs est inchangé.
//
// Usage : node scripts/fix-soundfont-padding.mjs fichier.sf3 [...]   (réécrit les fichiers sur place)
import fs from 'node:fs';

const u32 = (b, o) => b.readUInt32LE(o);
const tag = (b, o) => b.toString('latin1', o, o + 4);

function parseChunks(buf, start, end) {
  const out = [];
  let i = start;
  while (i + 8 <= end) {
    const id = tag(buf, i);
    const size = u32(buf, i + 4);
    if (i + 8 + size > end) throw new Error(`bloc « ${id} » hors du fichier`);
    if (id === 'LIST') out.push({ id, list: tag(buf, i + 8), children: parseChunks(buf, i + 12, i + 8 + size) });
    else out.push({ id, data: buf.subarray(i + 8, i + 8 + size) });
    i += 8 + size + (size & 1);
  }
  return out;
}

function build(c) {
  if (c.children) {
    const body = Buffer.concat([Buffer.from(c.list, 'latin1'), ...c.children.map(build)]);
    const head = Buffer.alloc(8);
    head.write('LIST', 0, 'latin1');
    head.writeUInt32LE(body.length, 4);
    return Buffer.concat([head, body]);
  }
  const padded = c.data.length & 1 ? Buffer.concat([c.data, Buffer.alloc(1)]) : c.data;
  const head = Buffer.alloc(8);
  head.write(c.id, 0, 'latin1');
  head.writeUInt32LE(padded.length, 4);
  return Buffer.concat([head, padded]);
}

export function normalizeSoundFont(input) {
  const buf = Buffer.from(input);
  if (buf.length < 12 || tag(buf, 0) !== 'RIFF' || tag(buf, 8) !== 'sfbk') throw new Error('pas une banque SoundFont');
  const top = parseChunks(buf, 12, Math.min(buf.length, 8 + u32(buf, 4)));
  const body = Buffer.concat([Buffer.from('sfbk', 'latin1'), ...top.map(build)]);
  const head = Buffer.alloc(8);
  head.write('RIFF', 0, 'latin1');
  head.writeUInt32LE(body.length, 4);
  return Buffer.concat([head, body]);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  for (const f of process.argv.slice(2)) {
    const before = fs.readFileSync(f);
    const after = normalizeSoundFont(before);
    if (!after.equals(before)) fs.writeFileSync(f, after);
    console.log(`${after.equals(before) ? 'déjà ok  ' : 'corrigé   '} ${f} (${before.length} → ${after.length} octets)`);
  }
}
