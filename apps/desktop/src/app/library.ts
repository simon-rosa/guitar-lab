/**
 * Bibliothèque personnelle « Mes morceaux » : chaque morceau enregistré ou ouvert
 * y est gardé (IndexedDB du navigateur ou de l'app), avec ses dates de modification
 * et d'ouverture, pour le retrouver sans chercher de fichier.
 */
import { deserializeSong, serializeSong, uid, type Song } from '@guitar-lab/core';
import { tl, getLang } from '@guitar-lab/core';

export interface LibraryEntry {
  id: string;
  title: string;
  artist: string;
  tracks: number;
  bars: number;
  /** Instruments, pour l'aperçu dans la liste (« Guitare, Basse… »). */
  instruments: string[];
  createdAt: number;
  updatedAt: number;
  openedAt: number;
  /** Fichier d'origine (import ou fichier enregistré sur l'ordinateur). */
  source?: string;
  favorite?: boolean;
}

interface StoredEntry extends LibraryEntry {
  data: string;
}

const DB_NAME = 'guitar-lab';
const STORE = 'songs';
const VERSIONS = 'versions';
let dbPromise: Promise<IDBDatabase | null> | null = null;
/** Repli si IndexedDB est indisponible (navigation privée stricte) : la liste vit le temps de la séance. */
const memory = new Map<string, StoredEntry>();

function db(): Promise<IDBDatabase | null> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, 2);
        req.onupgradeneeded = () => {
          const d = req.result;
          if (!d.objectStoreNames.contains(STORE)) d.createObjectStore(STORE, { keyPath: 'id' });
          // v2 : historique des versions de chaque morceau.
          if (!d.objectStoreNames.contains(VERSIONS)) d.createObjectStore(VERSIONS, { keyPath: 'vid' }).createIndex('songId', 'songId');
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
        req.onblocked = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }
  return dbPromise;
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>, store = STORE): Promise<T | undefined> {
  const d = await db();
  if (!d) return undefined;
  return new Promise((resolve, reject) => {
    const req = fn(d.transaction(store, mode).objectStore(store));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function put(e: StoredEntry) {
  memory.set(e.id, e);
  try {
    await tx('readwrite', (s) => s.put(e));
  } catch {
    /* quota dépassé : reste en mémoire */
  }
  notifyChange();
}

async function getStored(id: string): Promise<StoredEntry | undefined> {
  try {
    return (await tx<StoredEntry>('readonly', (s) => s.get(id))) ?? memory.get(id);
  } catch {
    return memory.get(id);
  }
}

const KIND_NAMES: Record<string, string> = {
  guitar: tl('Guitare'), bass: tl('Basse'), drums: tl('Batterie'), keys: tl('Clavier'), voice: tl('Voix'), strings: tl('Cordes'), brass: tl('Cuivres'), other: tl('Autre'),
};

function summarize(song: Song): Pick<LibraryEntry, 'title' | 'artist' | 'tracks' | 'bars' | 'instruments'> {
  return {
    title: song.meta.title || tl('Sans titre'),
    artist: song.meta.artist ?? '',
    tracks: song.tracks.length,
    bars: song.masterBars.length,
    instruments: [...new Set(song.tracks.map((t) => KIND_NAMES[t.kind] ?? t.kind))],
  };
}

/** Morceaux, du plus récemment utilisé au plus ancien (favoris en tête si demandé). */
export async function listLibrary(): Promise<LibraryEntry[]> {
  let all: StoredEntry[] = [];
  try {
    all = (await tx<StoredEntry[]>('readonly', (s) => s.getAll())) ?? [...memory.values()];
  } catch {
    all = [...memory.values()];
  }
  return all
    .map(({ data: _data, ...meta }) => meta)
    .sort((a, b) => Math.max(b.updatedAt, b.openedAt) - Math.max(a.updatedAt, a.openedAt));
}

/** Enregistre le morceau (nouvelle entrée si `id` est absent). Renvoie l'identifiant. */
export async function saveToLibrary(song: Song, id?: string | null, source?: string): Promise<string> {
  const now = Date.now();
  const prev = id ? await getStored(id) : undefined;
  const entry: StoredEntry = {
    id: prev?.id ?? id ?? uid('song'),
    ...summarize(song),
    createdAt: prev?.createdAt ?? now,
    updatedAt: now,
    openedAt: prev?.openedAt ?? now,
    source: source ?? prev?.source,
    favorite: prev?.favorite,
    data: serializeSong(song),
  };
  await put(entry);
  return entry.id;
}

export async function loadFromLibrary(id: string): Promise<Song | null> {
  const e = await getStored(id);
  if (!e) return null;
  await put({ ...e, openedAt: Date.now() });
  return deserializeSong(e.data);
}

export async function renameInLibrary(id: string, title: string) {
  const e = await getStored(id);
  if (!e) return;
  const song = deserializeSong(e.data);
  song.meta.title = title;
  await put({ ...e, title, data: serializeSong(song), updatedAt: Date.now() });
}

export async function toggleFavorite(id: string) {
  const e = await getStored(id);
  if (e) await put({ ...e, favorite: !e.favorite });
}

export async function duplicateInLibrary(id: string): Promise<string | null> {
  const e = await getStored(id);
  if (!e) return null;
  const song = deserializeSong(e.data);
  song.meta.title = tl('{0} (copie)', [e.title]);
  return saveToLibrary(song, null);
}

export async function deleteFromLibrary(id: string) {
  memory.delete(id);
  try {
    await tx('readwrite', (s) => s.delete(id));
    for (const v of await listVersions(id)) await tx('readwrite', (s) => s.delete(v.vid), VERSIONS);
  } catch {
    /* rien à faire */
  }
  notifyChange();
}

// ------------------------------------------------------------ historique des versions

/** Origine d'une version : enregistrement, sauvegarde régulière, import, ou état gardé avant une restauration. */
export type VersionKind = 'save' | 'auto' | 'import' | 'restore' | 'named';

export interface VersionEntry {
  vid: string;
  songId: string;
  at: number;
  kind: VersionKind;
  label?: string;
  title: string;
  bars: number;
  tracks: number;
  notes: number;
}

interface StoredVersion extends VersionEntry {
  data: string;
}

const memoryVersions = new Map<string, StoredVersion>();
/** Versions automatiques : une toutes les 5 minutes de travail au plus, 60 gardées par morceau. */
const AUTO_EVERY_MS = 5 * 60_000;
const KEEP_AUTO = 60;
const KEEP_OTHER = 100;

const noteCount = (song: Song) => song.tracks.reduce((n, t) => n + t.bars.reduce((m, b) => m + b.voices.reduce((k, v) => k + v.beats.reduce((j, x) => j + x.notes.filter((nt) => !nt.tie).length, 0), 0), 0), 0);

async function allVersions(songId: string): Promise<StoredVersion[]> {
  try {
    const d = await db();
    if (!d) return [...memoryVersions.values()].filter((v) => v.songId === songId);
    return await new Promise((resolve, reject) => {
      const req = d.transaction(VERSIONS, 'readonly').objectStore(VERSIONS).index('songId').getAll(songId);
      req.onsuccess = () => resolve(req.result as StoredVersion[]);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [...memoryVersions.values()].filter((v) => v.songId === songId);
  }
}

/** Versions d'un morceau, de la plus récente à la plus ancienne (sans leur contenu). */
export async function listVersions(songId: string): Promise<VersionEntry[]> {
  return (await allVersions(songId)).map(({ data: _d, ...meta }) => meta).sort((a, b) => b.at - a.at);
}

/** Garde une version du morceau (rien si elle est identique à la dernière). */
export async function addVersion(songId: string, song: Song, kind: VersionKind, label?: string): Promise<VersionEntry | null> {
  const data = serializeSong(song);
  const all = (await allVersions(songId)).sort((a, b) => b.at - a.at);
  if (all[0]?.data === data && kind !== 'named') return null;
  const v: StoredVersion = {
    vid: uid('v'),
    songId,
    at: Date.now(),
    kind,
    label,
    title: song.meta.title || tl('Sans titre'),
    bars: song.masterBars.length,
    tracks: song.tracks.length,
    notes: noteCount(song),
    data,
  };
  memoryVersions.set(v.vid, v);
  try {
    await tx('readwrite', (s) => s.put(v), VERSIONS);
    // Ménage : les plus anciennes versions automatiques d'abord.
    const autos = all.filter((x) => x.kind === 'auto');
    const others = all.filter((x) => x.kind !== 'auto');
    const drop = [...autos.slice(kind === 'auto' ? KEEP_AUTO - 1 : KEEP_AUTO), ...others.slice(kind === 'auto' ? KEEP_OTHER : KEEP_OTHER - 1)];
    for (const x of drop) {
      memoryVersions.delete(x.vid);
      await tx('readwrite', (s) => s.delete(x.vid), VERSIONS);
    }
  } catch {
    /* quota dépassé : la version reste en mémoire le temps de la séance */
  }
  const { data: _d, ...meta } = v;
  versionListeners.forEach((fn) => fn(songId));
  return meta;
}

/** Version automatique si la dernière date de plus de 5 minutes. */
export async function maybeAutoVersion(songId: string, song: Song) {
  const last = (await listVersions(songId))[0];
  if (last && Date.now() - last.at < AUTO_EVERY_MS) return;
  await addVersion(songId, song, 'auto');
}

export async function loadVersion(vid: string): Promise<Song | null> {
  let v = memoryVersions.get(vid);
  try {
    v = (await tx<StoredVersion>('readonly', (s) => s.get(vid), VERSIONS)) ?? v;
  } catch {
    /* mémoire seulement */
  }
  return v ? deserializeSong(v.data) : null;
}

export async function renameVersion(vid: string, label: string) {
  let v = memoryVersions.get(vid);
  try {
    v = (await tx<StoredVersion>('readonly', (s) => s.get(vid), VERSIONS)) ?? v;
  } catch {
    /* mémoire seulement */
  }
  if (!v) return;
  const next: StoredVersion = { ...v, label: label.trim() || undefined, kind: label.trim() ? 'named' : v.kind === 'named' ? 'save' : v.kind };
  memoryVersions.set(vid, next);
  try {
    await tx('readwrite', (s) => s.put(next), VERSIONS);
  } catch {
    /* mémoire seulement */
  }
  versionListeners.forEach((fn) => fn(v!.songId));
}

const versionListeners = new Set<(songId: string) => void>();
export function onVersionsChange(fn: (songId: string) => void): () => void {
  versionListeners.add(fn);
  return () => versionListeners.delete(fn);
}

// Abonnement aux changements (liste « Récents » du menu, fenêtre Mes morceaux).
const listeners = new Set<() => void>();
export function onLibraryChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function notifyChange() {
  listeners.forEach((fn) => fn());
}

/** « il y a 5 min », « hier », « 12 nov. ». */
export function relativeDate(t: number): string {
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return tl('à l’instant');
  if (s < 3600) return tl('il y a {0} min', [Math.round(s / 60)]);
  const d = new Date(t);
  const today = new Date();
  if (d.toDateString() === today.toDateString()) return tl('aujourd’hui, {0}', [d.toLocaleTimeString(getLang() === 'fr' ? 'fr-FR' : 'en-GB', { hour: '2-digit', minute: '2-digit' })]);
  const y = new Date(today);
  y.setDate(today.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return tl('hier');
  return d.toLocaleDateString(getLang() === 'fr' ? 'fr-FR' : 'en-GB', { day: 'numeric', month: 'short', year: d.getFullYear() === today.getFullYear() ? undefined : 'numeric' });
}
