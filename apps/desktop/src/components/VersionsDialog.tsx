/** Historique des versions du morceau : nommer, restaurer, ouvrir une copie. */
import { useEffect, useState } from 'react';
import { replaceSong } from '@guitar-lab/core';
import { addVersion, listVersions, loadVersion, onVersionsChange, relativeDate, renameVersion, saveToLibrary, type VersionEntry } from '../app/library';
import { openFromLibrary } from '../app/files';
import { getEditor, useApp } from '../app/store';
import { Modal } from './Modal';
import { tl, getLang } from '@guitar-lab/core';

const KIND_LABEL: Record<VersionEntry['kind'], string> = {
  save: tl('Enregistrement'),
  auto: tl('Automatique'),
  import: tl('Fichier ouvert'),
  restore: tl('Avant restauration'),
  named: tl('Version nommée'),
};

const fullDate = (t: number) => new Date(t).toLocaleString(getLang() === 'fr' ? 'fr-FR' : 'en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export function VersionsDialog() {
  const libraryId = useApp((s) => s.libraryId);
  const [versions, setVersions] = useState<VersionEntry[] | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [label, setLabel] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const current = getEditor().song;
  const currentNotes = current.tracks.reduce((n, t) => n + t.bars.reduce((m, b) => m + b.voices.reduce((k, v) => k + v.beats.reduce((j, x) => j + x.notes.filter((nt) => !nt.tie).length, 0), 0), 0), 0);

  useEffect(() => {
    if (!libraryId) return;
    const load = () => void listVersions(libraryId).then(setVersions);
    load();
    return onVersionsChange((id) => id === libraryId && load());
  }, [libraryId]);

  const restore = async (v: VersionEntry) => {
    const song = await loadVersion(v.vid);
    if (!song || !libraryId) return;
    // L'état actuel est gardé avant d'être remplacé : on peut toujours revenir en arrière.
    await addVersion(libraryId, getEditor().song, 'restore', tl('Avant la restauration de la version du {0}', [fullDate(v.at)]));
    useApp.getState().edit((st) => replaceSong(st, song));
    useApp.getState().notify(tl('Version du {0} restaurée. Ctrl+Z pour annuler.', [fullDate(v.at)]));
    useApp.getState().openDialog(null);
  };

  const openCopy = async (v: VersionEntry) => {
    const song = await loadVersion(v.vid);
    if (!song) return;
    song.meta.title = tl('{0} (version du {1})', [song.meta.title || tl('Sans titre'), fullDate(v.at)]);
    const id = await saveToLibrary(song, null);
    useApp.getState().openDialog(null);
    await openFromLibrary(id);
  };

  const saveNamed = async () => {
    if (!libraryId) return;
    await addVersion(libraryId, getEditor().song, 'named', newLabel.trim() || tl('Version du {0}', [fullDate(Date.now())]));
    setNewLabel('');
  };

  return (
    <Modal title={tl('Historique des versions')} wide>
      {!libraryId ? (
        <p className="hint">{tl('Enregistrez d’abord le morceau (Ctrl+S) : son historique commence au premier enregistrement.')}</p>
      ) : (
        <div className="versions">
          <p className="hint">
            {tl('Une version est gardée à chaque enregistrement et toutes les 5 minutes de travail. Restaurer garde d’abord l’état actuel : rien n’est jamais perdu. L’historique reste sur cet ordinateur.')}</p>
          <form
            className="versions-new"
            onSubmit={(e) => {
              e.preventDefault();
              void saveNamed();
            }}
          >
            <input value={newLabel} onChange={(e) => setNewLabel(e.target.value)} placeholder={tl('Nom de la version (ex. « avant le solo »)')} aria-label={tl('Nom de la nouvelle version')} />
            <button type="submit">{tl('Garder une version de l’état actuel')}</button>
          </form>
          {versions === null ? (
            <p className="hint">{tl('Chargement…')}</p>
          ) : versions.length === 0 ? (
            <p className="hint">{tl('Aucune version pour l’instant.')}</p>
          ) : (
            <ul className="versions-list">
              {versions.map((v) => {
                const diff = v.notes - currentNotes;
                return (
                  <li key={v.vid} className={v.kind === 'named' ? 'named' : ''}>
                    <div className="v-main">
                      {editing === v.vid ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            void renameVersion(v.vid, label);
                            setEditing(null);
                          }}
                        >
                          <input autoFocus value={label} onChange={(e) => setLabel(e.target.value)} onBlur={() => { void renameVersion(v.vid, label); setEditing(null); }} aria-label={tl('Nom de la version')} />
                        </form>
                      ) : (
                        <strong title={fullDate(v.at)}>{v.label ?? relativeDate(v.at)}</strong>
                      )}
                      <span className="v-meta">{tl('{0}{1} · {2} mesure{3} · {4} note{5}{6}', [v.label ? `${relativeDate(v.at)} · ` : '', KIND_LABEL[v.kind], v.bars, v.bars > 1 ? 's' : '', v.notes, v.notes > 1 ? 's' : '', diff !== 0 ? tl(' ({0}{1} par rapport à maintenant)', [diff > 0 ? '+' : '', diff]) : tl(' (autant que maintenant)')])}</span>
                    </div>
                    <div className="v-actions">
                      <button type="button" className="ghost small" onClick={() => { setEditing(v.vid); setLabel(v.label ?? ''); }}>{tl('Nommer')}</button>
                      <button type="button" className="ghost small" onClick={() => void openCopy(v)}>{tl('Ouvrir une copie')}</button>
                      <button type="button" className="small" onClick={() => void restore(v)}>{tl('Restaurer')}</button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </Modal>
  );
}
