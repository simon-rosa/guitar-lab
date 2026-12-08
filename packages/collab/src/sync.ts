/**
 * Co-rédaction : le morceau est reflété dans un document Yjs (CRDT), au niveau de la mesure.
 *
 * Structure du document :
 *   head     Y.Map   « d » : titre, tempo, réverbération… (dernière écriture gagne)
 *   masters  Y.Array de Y.Map {u, d} : une mesure maîtresse (signature, reprises, sections…)
 *   tracks   Y.Array de Y.Map {u = id de piste, d = réglages de la piste, bars: Y.Array de Y.Map {u, d}}
 *   comments Y.Array de Y.Map {u = id du commentaire, d}
 *
 * Deux personnes qui écrivent dans des mesures différentes ne se gênent pas ; les insertions et
 * suppressions de mesures ou de pistes fusionnent. Sur une même mesure modifiée en même temps,
 * la dernière écriture gagne. Les fonctions sont pures vis-à-vis du modèle : le Song reste
 * un simple objet JSON immuable, le document Yjs n'est qu'un miroir synchronisé.
 */
import * as Y from 'yjs';
import { createBar, normalize, uid, validateSong, type Bar, type MasterBar, type Song, type SongComment, type Track } from '@guitar-lab/core';

/** Origine des transactions faites par cette machine (pour ne pas se rappeler soi-même). */
export const LOCAL_ORIGIN = 'guitar-lab-local';

interface Item {
  key: string | null;
  d: string;
}

/**
 * Compare l'ancienne liste (contenu du document) à la nouvelle et renvoie, pour chaque ancien
 * élément, s'il est gardé tel quel, modifié (même identité) ou supprimé, et pour chaque
 * nouvel élément, s'il vient d'un ancien ou s'il est inséré.
 * Avec des clés (pistes, commentaires) l'identité est la clé ; sans clé (mesures) c'est la plus
 * longue suite commune de contenus identiques, puis les restes se répondent un à un par position.
 */
export function diffLists(oldItems: Item[], newItems: Item[]): { matchOfNew: Array<number | null>; deleted: number[] } {
  const n = oldItems.length;
  const m = newItems.length;
  const eq = (a: Item, b: Item) => (a.key !== null || b.key !== null ? a.key === b.key : a.d === b.d);
  // Plus longue sous-suite commune (programmation dynamique, listes de quelques centaines d'éléments).
  const L: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = eq(oldItems[i], newItems[j]) ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const matchOfNew: Array<number | null> = new Array(m).fill(null);
  const matchedOld = new Set<number>();
  let i = 0;
  let j = 0;
  const gaps: Array<[number, number, number, number]> = []; // [oldFrom, oldTo, newFrom, newTo]
  let go = 0;
  let gn = 0;
  while (i < n && j < m) {
    if (eq(oldItems[i], newItems[j])) {
      if (i > go || j > gn) gaps.push([go, i, gn, j]);
      matchOfNew[j] = i;
      matchedOld.add(i);
      i++;
      j++;
      go = i;
      gn = j;
    } else if (L[i + 1][j] >= L[i][j + 1]) i++;
    else j++;
  }
  if (n > go || m > gn) gaps.push([go, n, gn, m]);
  // Entre deux éléments communs : les restes se répondent un à un (la mesure a été modifiée).
  if (oldItems.every((x) => x.key === null)) {
    for (const [o0, o1, n0, n1] of gaps) {
      const k = Math.min(o1 - o0, n1 - n0);
      for (let t = 0; t < k; t++) {
        matchOfNew[n0 + t] = o0 + t;
        matchedOld.add(o0 + t);
      }
    }
  }
  const deleted: number[] = [];
  for (let o = 0; o < n; o++) if (!matchedOld.has(o)) deleted.push(o);
  return { matchOfNew, deleted };
}

function readItems(arr: Y.Array<Y.Map<unknown>>, keyed: boolean): Item[] {
  return arr.toArray().map((m) => ({ key: keyed ? (m.get('u') as string) : null, d: m.get('d') as string }));
}

/** Met un tableau Yjs de {u, d} en accord avec la nouvelle liste ; renvoie les Y.Map à jour (pour les sous-listes). */
function syncArray(arr: Y.Array<Y.Map<unknown>>, next: Array<{ key: string | null; d: string }>, keyed: boolean): Array<Y.Map<unknown>> {
  const old = readItems(arr, keyed);
  const { matchOfNew, deleted } = diffLists(old, next);
  const oldMaps = arr.toArray();
  // Suppressions de la fin vers le début (les index restent valables).
  for (const o of [...deleted].sort((a, b) => b - a)) arr.delete(o, 1);
  const survivors = oldMaps.filter((_, idx) => !deleted.includes(idx));
  const out: Array<Y.Map<unknown>> = [];
  let pos = 0; // position dans arr après suppressions
  next.forEach((item, j) => {
    const o = matchOfNew[j];
    if (o !== null) {
      const map = oldMaps[o];
      if (map.get('d') !== item.d) map.set('d', item.d);
      out.push(map);
      pos = survivors.indexOf(map) + 1;
    } else {
      const map = new Y.Map<unknown>();
      map.set('u', item.key ?? uid('m'));
      map.set('d', item.d);
      arr.insert(pos, [map]);
      survivors.splice(pos, 0, map);
      out.push(map);
      pos++;
    }
  });
  return out;
}

type TrackMeta = Omit<Track, 'bars'>;

/** JSON d'un objet du morceau, mémorisé par identité : seuls les objets modifiés (immer) sont recalculés. */
const jsonCache = new WeakMap<object, string>();
const json = (v: unknown): string => {
  if (v && typeof v === 'object') {
    let s = jsonCache.get(v);
    if (s === undefined) {
      s = JSON.stringify(v);
      jsonCache.set(v, s);
    }
    return s;
  }
  return JSON.stringify(v);
};

/** Écrit le morceau dans le document (seules les différences deviennent des opérations). */
export function writeSong(doc: Y.Doc, song: Song): void {
  doc.transact(() => {
    const head = doc.getMap<string>('head');
    const headData = json({ formatVersion: song.formatVersion, meta: song.meta, tempo: song.tempo, reverb: song.reverb, reverbType: song.reverbType });
    if (head.get('d') !== headData) head.set('d', headData);
    syncArray(doc.getArray<Y.Map<unknown>>('masters'), song.masterBars.map((mb) => ({ key: null, d: json(mb) })), false);
    syncArray(doc.getArray<Y.Map<unknown>>('comments'), (song.comments ?? []).map((c) => ({ key: c.id, d: json(c) })), true);
    const trackMaps = syncArray(
      doc.getArray<Y.Map<unknown>>('tracks'),
      song.tracks.map((t) => {
        const { bars: _bars, ...meta } = t;
        void _bars;
        return { key: t.id, d: json(meta satisfies TrackMeta) };
      }),
      true,
    );
    trackMaps.forEach((tm, i) => {
      let bars = tm.get('bars') as Y.Array<Y.Map<unknown>> | undefined;
      if (!bars) {
        bars = new Y.Array<Y.Map<unknown>>();
        tm.set('bars', bars);
      }
      syncArray(bars, song.tracks[i].bars.map((b) => ({ key: null, d: json(b) })), false);
    });
  }, LOCAL_ORIGIN);
}

/** Reconstruit le morceau à partir du document ; null tant que le document est vide. */
export function readSong(doc: Y.Doc): Song | null {
  try {
    const song = readSongUnchecked(doc);
    if (!song) return null;
    // Les données viennent d'autres machines : on refuse tout ce qui n'a pas la forme d'un morceau.
    validateSong(song);
    return normalize(song);
  } catch (e) {
    console.warn('Document de co-rédaction ignoré (invalide)', e);
    return null;
  }
}

function readSongUnchecked(doc: Y.Doc): Song | null {
  const headData = doc.getMap<string>('head').get('d');
  if (!headData) return null;
  const head = JSON.parse(headData) as Pick<Song, 'formatVersion' | 'meta' | 'tempo' | 'reverb' | 'reverbType'>;
  const masterBars = doc.getArray<Y.Map<unknown>>('masters').toArray().map((m) => JSON.parse(m.get('d') as string) as MasterBar);
  const tracks: Track[] = doc.getArray<Y.Map<unknown>>('tracks').toArray().map((tm) => {
    const meta = JSON.parse(tm.get('d') as string) as TrackMeta;
    const bars = ((tm.get('bars') as Y.Array<Y.Map<unknown>> | undefined)?.toArray() ?? []).map((b) => JSON.parse(b.get('d') as string) as Bar);
    return { ...meta, bars };
  });
  // Insertions simultanées : toutes les pistes ont autant de mesures que les mesures maîtresses.
  const n = masterBars.length;
  for (const t of tracks) {
    while (t.bars.length < n) t.bars.push(createBar());
    if (t.bars.length > n) t.bars.length = n;
  }
  const comments = doc.getArray<Y.Map<unknown>>('comments').toArray().map((c) => JSON.parse(c.get('d') as string) as SongComment);
  const song: Song = { ...head, masterBars, tracks };
  if (comments.length) song.comments = comments;
  return song;
}
