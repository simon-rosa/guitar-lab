/**
 * Partager le morceau sans serveur : le fichier (avec ses commentaires), un MP3 à écouter,
 * la tablature en texte, et la fusion des commentaires d'une copie reçue.
 */
import { useState } from 'react';
import { exportAsciiTab } from '@guitar-lab/core';
import { mergeCommentsFromFile, saveFileCopy } from '../app/files';
import { getEditor, useApp } from '../app/store';
import { Modal } from './Modal';
import { tl } from '@guitar-lab/core';

export function ShareDialog() {
  const song = getEditor().song;
  const comments = song.comments?.length ?? 0;
  const [copied, setCopied] = useState(false);
  const close = () => useApp.getState().openDialog(null);

  const copyTab = async () => {
    const text = exportAsciiTab(song, { track: getEditor().cursor.track });
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      useApp.getState().notify(tl('Copie impossible dans le presse-papiers : utilisez Fichier → Exporter en tablature texte.'), 'error');
    }
  };

  return (
    <Modal title={tl('Partager le morceau')} wide>
      <div className="share">
        <section>
          <h3>{tl('Envoyer le morceau à un musicien')}</h3>
          <p className="hint">{tl('Le fichier Guitar Lab (.glab) contient toutes les pistes, les réglages de son et les commentaires{0}. Envoyez-le par message, e-mail ou clé USB : il s’ouvre dans Guitar Lab (Fichier → Importer un fichier).', [comments ? tl(' ({0} en ce moment)', [comments]) : ''])}</p>
          <button type="button" className="primary" onClick={() => { close(); void saveFileCopy(true); }}>{tl('Enregistrer le fichier à envoyer…')}</button>
        </section>
        <section>
          <h3>{tl('Récupérer les commentaires d’un musicien')}</h3>
          <p className="hint">
            {tl('Il vous renvoie le fichier après y avoir ajouté ses commentaires et réponses : ils sont ajoutés aux vôtres, sans doublons. Vos notes ne changent pas.')}</p>
          <button type="button" onClick={() => { close(); void mergeCommentsFromFile(); }}>{tl('Ajouter les commentaires d’une copie reçue…')}</button>
        </section>
        <section>
          <h3>{tl('Faire écouter')}</h3>
          <p className="hint">{tl('Un MP3 du morceau, avec le mixage, les amplis et la réverbération : il s’écoute partout, sans Guitar Lab.')}</p>
          <button type="button" onClick={() => useApp.getState().openDialog('audio')}>{tl('Exporter en MP3…')}</button>
        </section>
        <section>
          <h3>{tl('Coller la tablature dans un message')}</h3>
          <p className="hint">{tl('La piste sélectionnée en tablature texte, à coller dans un message ou un forum.')}</p>
          <button type="button" onClick={() => void copyTab()}>{copied ? tl('Copiée ✓') : tl('Copier la tablature texte')}</button>
        </section>
        <p className="hint share-note">
          {tl('Pas encore possible : un lien d’écoute en ligne et l’édition à plusieurs en direct. Il faut pour cela un serveur (hébergement et comptes).')}</p>
      </div>
    </Modal>
  );
}
