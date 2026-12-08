/** Ouverture, enregistrement, import et export de morceaux. */
import { exportGp, importScoreFile, SUPPORTED_IMPORT_EXTENSIONS } from '@guitar-lab/alphatab-bridge';
import {
  createEditorState,
  deserializeSong,
  exportAsciiTab,
  mergeComments,
  exportMidi,
  importAsciiTab,
  importMidiReport,
  isMidiFile,
  NATIVE_EXTENSION,
  serializeSong,
} from '@guitar-lab/core';
import { player } from '../audio/player';
import { zipSingle } from '../audio/audioExport';
import { askConfirm, demoState, getEditor, useApp } from './store';
import { isPreview, isTauri, MAX_OPEN_BYTES, openFile, safeFileName, saveFile } from './platform';
import { addVersion, loadFromLibrary, saveToLibrary } from './library';
import { tl } from '@guitar-lab/core';

const MIDI_EXTENSIONS = ['mid', 'midi', 'kar', 'rmi'];
const ALL_OPENABLE = [NATIVE_EXTENSION, 'json', ...SUPPORTED_IMPORT_EXTENSIONS, ...MIDI_EXTENSIONS, 'txt'];

async function confirmDiscard(): Promise<boolean> {
  return !useApp.getState().dirty || askConfirm(tl('Le morceau en cours a des modifications non enregistrées. Les abandonner ?'), tl('Abandonner'), true);
}

export async function newSong() {
  if (!(await confirmDiscard())) return;
  player.stop();
  useApp.getState().loadDocument(demoState(), null, null);
}

/** Fichiers que Guitar Lab sait lire (pour les boîtes de dialogue d'ouverture). */
export const OPEN_FILTERS = [
  { name: tl('Partitions'), extensions: ALL_OPENABLE },
  { name: tl('Guitar Lab'), extensions: [NATIVE_EXTENSION, 'json'] },
  { name: tl('Guitar Pro'), extensions: ['gp3', 'gp4', 'gp5', 'gpx', 'gp'] },
  { name: tl('MusicXML'), extensions: ['musicxml', 'xml', 'mxl'] },
  { name: tl('MIDI'), extensions: MIDI_EXTENSIONS },
  { name: tl('Tablature texte'), extensions: ['txt'] },
];

/** Remarque sur le dernier import (notes MIDI ignorées ou déplacées), à ajouter au message. */
export let lastImportNote = '';

/** Lit un morceau depuis un fichier (Guitar Lab, Guitar Pro, MusicXML, MIDI, tablature texte). */
export function songFromFile(name: string, bytes: Uint8Array) {
  if (bytes.length > MAX_OPEN_BYTES) throw new Error(tl('fichier trop volumineux'));
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  let song;
  lastImportNote = '';
  if (MIDI_EXTENSIONS.includes(ext) || isMidiFile(bytes)) {
    const r = importMidiReport(bytes, { title: name.replace(/\.[^.]+$/, '') });
    song = r.song;
    const notes: string[] = [];
    if (r.dropped) notes.push(tl('{0} note{1} sans corde libre ignorée{2}', [r.dropped, r.dropped > 1 ? 's' : '', r.dropped > 1 ? 's' : '']));
    if (r.transposed) notes.push(tl('{0} note{1} déplacée{2} d’une octave', [r.transposed, r.transposed > 1 ? 's' : '', r.transposed > 1 ? 's' : '']));
    lastImportNote = notes.length ? tl(' MIDI : {0}.', [notes.join(', ')]) : '';
  } else if (ext === NATIVE_EXTENSION || ext === 'json') song = deserializeSong(new TextDecoder().decode(bytes));
  else if (ext === 'txt') song = importAsciiTab(new TextDecoder().decode(bytes), { title: name.replace(/\.txt$/i, '') });
  else song = importScoreFile(bytes);
  // Fichier sans titre : on prend son nom (« Riff.gp5 » → « Riff »).
  if (!song.meta.title || song.meta.title === 'Sans titre') song.meta.title = name.replace(/\.[^.]+$/, '');
  return song;
}

/** Message compréhensible pour un fichier illisible. */
export function readableError(e: unknown): string {
  const msg = (e as Error).message ?? '';
  return /exceeded|unexpected|unsupported|invalid|not supported|no importer/i.test(msg) ? tl('le fichier est endommagé ou dans un format non reconnu') : msg;
}

export async function openAny() {
  if (!(await confirmDiscard())) return;
  const file = await openFile(OPEN_FILTERS);
  if (!file) return;
  const app = useApp.getState();
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  try {
    const song = songFromFile(file.name, file.bytes);
    player.stop();
    // Tout morceau ouvert rejoint « Mes morceaux » : on le retrouve ensuite sans chercher le fichier.
    const libraryId = await saveToLibrary(song, null, file.path ?? file.name);
    void addVersion(libraryId, song, 'import');
    app.loadDocument(createEditorState(song), ext === NATIVE_EXTENSION || ext === 'json' ? file.name : null, libraryId);
    app.notify(tl('« {0} » ouvert ({1} piste{2}, {3} mesures).{4}', [song.meta.title, song.tracks.length, song.tracks.length > 1 ? 's' : '', song.masterBars.length, lastImportNote]));
  } catch (e) {
    const msg = (e as Error).message ?? '';
    // Messages techniques d'alphaTab → explication compréhensible.
    const reason = /exceeded|unexpected|unsupported|invalid|not supported|no importer/i.test(msg) ? tl('le fichier est endommagé ou dans un format non reconnu') : msg;
    app.notify(tl('Impossible d’ouvrir {0} : {1}.', [file.name, reason]), 'error');
  }
}

export async function importAsciiFromText(text: string) {
  if (!(await confirmDiscard())) return;
  const app = useApp.getState();
  try {
    const song = importAsciiTab(text);
    app.loadDocument(createEditorState(song), null, await saveToLibrary(song, null));
    app.notify(tl('Tablature importée : {0} mesures.', [song.masterBars.length]));
  } catch (e) {
    app.notify((e as Error).message, 'error');
  }
}

/**
 * Enregistrer : dans « Mes morceaux » (instantané, sans boîte de dialogue).
 * Dans l'app de bureau, un morceau lié à un fichier est aussi réécrit dans ce fichier.
 */
export async function saveSong(saveAs = false) {
  const app = useApp.getState();
  const song = getEditor().song;
  if (!saveAs && !(isTauri() && app.fileName)) {
    const id = await saveToLibrary(song, app.libraryId);
    app.setLibraryId(id);
    app.markSaved();
    void addVersion(id, song, 'save');
    app.notify(tl('« {0} » enregistré dans Mes morceaux.', [song.meta.title || tl('Sans titre')]));
    return;
  }
  await saveFileCopy(saveAs);
}

/** Ouvre un morceau de la bibliothèque. */
export async function openFromLibrary(id: string) {
  if (!(await confirmDiscard())) return false;
  const song = await loadFromLibrary(id);
  const app = useApp.getState();
  if (!song) {
    app.notify(tl('Ce morceau est introuvable dans la bibliothèque.'), 'error');
    return false;
  }
  player.stop();
  app.loadDocument(createEditorState(song), null, id);
  return true;
}

/** Enregistre (ou télécharge) une copie du morceau au format Guitar Lab sur l'ordinateur. */
export async function saveFileCopy(saveAs = true) {
  const app = useApp.getState();
  const song = getEditor().song;
  // Dans l'aperçu web, seuls certains formats peuvent être téléchargés : le .glab (JSON) devient .glab.json.
  const ext = isPreview() ? `${NATIVE_EXTENSION}.json` : NATIVE_EXTENSION;
  const name = !saveAs && app.fileName?.endsWith(ext) ? app.fileName : `${safeFileName(song.meta.title)}.${ext}`;
  const saved = await saveFile(name, serializeSong(song, true), [{ name: tl('Guitar Lab'), extensions: [NATIVE_EXTENSION] }], 'application/json');
  if (saved) {
    const id = await saveToLibrary(song, app.libraryId, saved);
    app.setLibraryId(id);
    app.markSaved(saved);
    void addVersion(id, song, 'save');
    app.notify(isPreview() ? tl('Copie téléchargée et morceau gardé dans Mes morceaux.') : tl('Morceau enregistré.'));
  }
}

export async function exportAs(kind: 'gp' | 'midi' | 'ascii') {
  const app = useApp.getState();
  const song = getEditor().song;
  const base = safeFileName(song.meta.title);
  // L'aperçu web n'autorise pas ces extensions en téléchargement : le fichier y est livré dans un .zip.
  const deliver = (name: string, data: Uint8Array, filters: Parameters<typeof saveFile>[2], mime?: string) =>
    isPreview() ? saveFile(`${name}.zip`, zipSingle(name, data), [{ name: tl('Archive'), extensions: ['zip'] }], 'application/zip') : saveFile(name, data, filters, mime);
  try {
    if (kind === 'gp') await deliver(`${base}.gp`, exportGp(song), [{ name: tl('Guitar Pro 7/8'), extensions: ['gp'] }]);
    if (kind === 'midi') await deliver(`${base}.mid`, exportMidi(song), [{ name: tl('MIDI'), extensions: ['mid'] }], 'audio/midi');
    if (kind === 'ascii')
      await saveFile(`${base}.txt`, exportAsciiTab(song, { track: getEditor().cursor.track }), [{ name: tl('Texte'), extensions: ['txt'] }], 'text/plain');
  } catch (e) {
    app.notify(tl('Export impossible : {0}', [(e as Error).message]), 'error');
  }
}

/**
 * Fusionne les commentaires (et réponses) d'une copie du morceau reçue d'un autre musicien.
 * Les notes de ce morceau ne changent pas.
 */
export async function mergeCommentsFromFile() {
  const app = useApp.getState();
  const file = await openFile([{ name: tl('Guitar Lab'), extensions: [NATIVE_EXTENSION, 'json'] }]);
  if (!file) return;
  let other;
  try {
    other = deserializeSong(new TextDecoder().decode(file.bytes));
  } catch (e) {
    app.notify(tl('Fichier illisible : {0}', [(e as Error).message]), 'error');
    return;
  }
  const mine = getEditor().song;
  const shared = (other.comments ?? []).some((c) => (mine.comments ?? []).some((x) => x.id === c.id));
  if (!other.comments?.length) {
    app.notify(tl('Ce fichier ne contient aucun commentaire.'));
    return;
  }
  if (!shared && other.meta.title !== mine.meta.title) {
    const ok = await askConfirm(tl('« {0} » semble être un autre morceau (« {1} »). Ajouter quand même ses commentaires, mesure par mesure ?', [file.name, other.meta.title || tl('Sans titre')]), tl('Ajouter'));
    if (!ok) return;
  }
  let added = 0;
  let replies = 0;
  app.edit((st) => {
    const r = mergeComments(st, other);
    added = r.added;
    replies = r.replies;
    return r.state;
  });
  app.notify(added + replies ? tl('{0} commentaire(s) et {1} réponse(s) ajoutés depuis « {2} ».', [added, replies, file.name]) : tl('Rien de nouveau : tous ces commentaires sont déjà là.'));
}
