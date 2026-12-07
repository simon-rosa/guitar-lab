/** Export audio : choix du format, options, progression, enregistrement du fichier. */
import { useRef, useState } from 'react';
import { safeFileName, saveFile, isPreview } from '../app/platform';
import { getEditor, useApp } from '../app/store';
import { encodeMp3, encodeWav, renderSong, zipSingle, type AudioFormat } from '../audio/audioExport';
import { Modal } from './Modal';
import { tl } from '@guitar-lab/core';

const FORMATS: Array<{ id: AudioFormat; label: string; hint: string }> = [
  { id: 'mp3', label: tl('MP3'), hint: tl('Léger (environ 1,5 Mo par minute) : idéal pour envoyer par message ou e-mail.') },
  { id: 'wav', label: tl('WAV'), hint: tl('Qualité maximale, sans perte (environ 10 Mo par minute) : pour un logiciel de studio.') },
];

export function AudioExportDialog() {
  const [format, setFormat] = useState<AudioFormat>('mp3');
  const [metronome, setMetronome] = useState(false);
  const [reverb, setReverb] = useState(true);
  const [progress, setProgress] = useState<{ ratio: number; label: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const ready = useApp((s) => s.player.ready);
  const song = getEditor().song;
  const close = () => {
    abort.current?.abort();
    useApp.getState().openDialog(null);
  };

  const run = async () => {
    setError(null);
    const ctrl = new AbortController();
    abort.current = ctrl;
    try {
      setProgress({ ratio: 0, label: tl('Préparation…') });
      const audio = await renderSong({
        metronome,
        song,
        reverb,
        signal: ctrl.signal,
        onProgress: (ratio, label) => setProgress({ ratio, label }),
      });
      setProgress({ ratio: 0.9, label: format === 'mp3' ? tl('Encodage MP3…') : tl('Création du fichier WAV…') });
      const data = format === 'mp3' ? await encodeMp3(audio, (r) => setProgress({ ratio: 0.9 + r * 0.09, label: tl('Encodage MP3…') })) : encodeWav(audio);
      if (ctrl.signal.aborted) return;
      const name = `${safeFileName(song.meta.title)}.${format}`;
      setProgress({ ratio: 1, label: tl('Enregistrement…') });
      // L'aperçu web n'autorise pas le téléchargement direct d'un fichier audio : il est livré dans un .zip.
      const saved = isPreview()
        ? await saveFile(`${name}.zip`, zipSingle(name, data), [{ name: tl('Archive'), extensions: ['zip'] }], 'application/zip')
        : await saveFile(name, data, [{ name: format.toUpperCase(), extensions: [format] }], format === 'mp3' ? 'audio/mpeg' : 'audio/wav');
      setProgress(null);
      if (saved) {
        const mins = Math.floor(audio.seconds / 60);
        const secs = String(Math.round(audio.seconds % 60)).padStart(2, '0');
        useApp.getState().notify(tl('{0} enregistré ({1}:{2}, {3} Mo).', [saved, mins, secs, (data.length / 1048576).toFixed(1)]));
        useApp.getState().openDialog(null);
      }
    } catch (e) {
      setProgress(null);
      if ((e as Error).name !== 'AbortError') setError((e as Error).message);
    }
  };

  return (
    <Modal
      title={tl('Exporter en audio')}
      footer={
        <>
          <button type="button" className="ghost" onClick={close}>{progress ? tl('Annuler') : tl('Fermer')}</button>
          <button type="button" className="primary" disabled={!!progress || !ready} onClick={() => void run()}>{tl('Exporter en {0}', [format.toUpperCase()])}</button>
        </>
      }
    >
      <p className="muted">{tl('Le morceau entier, toutes pistes mélangées comme à l’écoute (volume, panoramique, solo et muet compris).')}</p>
      <div className="audio-formats" role="radiogroup" aria-label={tl('Format')}>
        {FORMATS.map((f) => (
          <button key={f.id} type="button" role="radio" aria-checked={format === f.id} className={`audio-format${format === f.id ? ' on' : ''}`} onClick={() => setFormat(f.id)}>
            <strong>{f.label}</strong>
            <span>{f.hint}</span>
          </button>
        ))}
      </div>
      <label className="check"><input type="checkbox" checked={reverb} onChange={(e) => setReverb(e.target.checked)} /> {' '}{tl('Avec la réverbération (salle réglée en bas de l’écran, part de chaque piste dans le panneau Pistes)')}</label>
      <label className="check"><input type="checkbox" checked={metronome} onChange={(e) => setMetronome(e.target.checked)} /> {' '}{tl('Inclure le métronome')}</label>
      {isPreview() && <p className="field-hint">{tl('Dans l’aperçu web, le fichier est livré dans une archive .zip (double-cliquez dessus pour l’ouvrir).')}</p>}
      {progress && (
        <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress.ratio * 100)}>
          <div className="progress-bar" style={{ width: `${Math.round(progress.ratio * 100)}%` }} />
          <span>{progress.label} {Math.round(progress.ratio * 100)} %</span>
        </div>
      )}
      {error && <p className="error-text" role="alert">{tl('Export impossible : {0}', [error])}</p>}
    </Modal>
  );
}
