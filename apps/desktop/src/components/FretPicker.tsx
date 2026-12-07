/**
 * Sélecteur de frette : s'ouvre sous le curseur quand on clique sur la tablature.
 * Un clic sur une frette écrit la note ; avec « avancer », le curseur passe au
 * temps suivant et le sélecteur le suit, pour saisir une mélodie à la souris.
 */
import {
  currentBeat,
  currentNote,
  deleteAtCursor,
  makeRest,
  pitchName,
  setDuration,
  toggleDeadNote,
  toggleDot,
  toggleTuplet,
  type Duration,
} from '@guitar-lab/core';
import { useApp, useEditor } from '../app/store';
import { writeNote } from '../app/actions';
import { DURATION_INFO } from './durations';
import { tl } from '@guitar-lab/core';

const DRUM_KIT: Array<{ key: number; name: string }> = [
  { key: 36, name: tl('Grosse caisse') },
  { key: 38, name: tl('Caisse claire') },
  { key: 37, name: tl('Rimshot') },
  { key: 39, name: tl('Clap') },
  { key: 42, name: tl('Charley fermé') },
  { key: 46, name: tl('Charley ouvert') },
  { key: 44, name: tl('Charley pied') },
  { key: 50, name: tl('Tom aigu') },
  { key: 47, name: tl('Tom médium') },
  { key: 45, name: tl('Tom grave') },
  { key: 43, name: tl('Tom basse') },
  { key: 49, name: tl('Crash') },
  { key: 57, name: tl('Crash 2') },
  { key: 51, name: tl('Ride') },
  { key: 53, name: tl('Cloche ride') },
  { key: 52, name: tl('China') },
  { key: 55, name: tl('Splash') },
  { key: 56, name: tl('Cloche') },
];

export type PickerMode = 'click' | 'double' | 'never';

export const PICKER_MODE_LABELS: Record<PickerMode, string> = {
  click: tl('au clic'),
  double: tl('au double-clic'),
  never: tl('jamais (clavier et manche)'),
};

/**
 * Barre compacte sous la portée : les 25 cases sur une ligne, puis les actions et les durées.
 * Elle ne recouvre pas la mesure en cours et laisse voir les lignes suivantes.
 */
export function FretPicker({ left, top, maxWidth }: { left: number; top: number; maxWidth: number }) {
  const s = useEditor();
  const autoAdvance = useApp((st) => st.autoAdvance);
  const audition = useApp((st) => st.auditionNotes);
  const mode = useApp((st) => st.pickerMode);
  const track = s.song.tracks[s.cursor.track];
  const beat = currentBeat(s);
  const note = currentNote(s);
  const drums = track.kind === 'drums';
  const open = track.tuning[s.cursor.string - 1] + track.capo;
  const duration = beat?.duration ?? s.inputDuration;

  const write = (fret: number) => writeNote(fret, { advance: autoAdvance });
  const close = () => useApp.getState().setPicker(false);
  const edit = useApp.getState().edit;

  return (
    <div
      className="fret-picker"
      style={{ left, top, maxWidth }}
      role="dialog"
      aria-label={tl('Choisir une frette')}
      onMouseDown={(e) => {
        // Le clic dans le sélecteur ne doit ni déplacer le curseur ni voler le clavier.
        e.stopPropagation();
        if (!['INPUT', 'SELECT', 'OPTION'].includes((e.target as HTMLElement).tagName)) e.preventDefault();
      }}
    >
      <div className="picker-frets">
        <span className="picker-where" title={tl('Mesure {0}, temps {1}', [s.cursor.bar + 1, s.cursor.beat + 1])}>
          {drums ? tl('Batterie') : tl('Corde {0} · {1}', [s.cursor.string, pitchName(track.tuning[s.cursor.string - 1], { octave: false })])}
        </span>
        {drums ? (
          <div className="drum-grid">
            {DRUM_KIT.map((d) => (
              <button key={d.key} type="button" className={beat?.notes.some((n) => n.fret === d.key) ? 'on' : ''} onClick={() => write(d.key)}>
                {d.name}
              </button>
            ))}
          </div>
        ) : (
          <div className="fret-grid">
            {Array.from({ length: 25 }, (_, f) => (
              <button
                key={f}
                type="button"
                className={`${note && !note.effects.dead && note.fret === f ? 'on' : ''}${[3, 5, 7, 9, 12, 15, 17, 19, 21, 24].includes(f) ? ' dot' : ''}`}
                title={`Case ${f} — ${pitchName(open + f)}`}
                aria-label={`Case ${f}, ${pitchName(open + f)}`}
                onClick={() => write(f)}
              >
                <span className="fret">{f}</span>
                <span className="pitch">{pitchName(open + f, { octave: false })}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="picker-row">
        {!drums && (
          <button type="button" className={note?.effects.dead ? 'on' : ''} onClick={() => edit(toggleDeadNote)} title={tl('Note étouffée (x)')}>
            {tl('✕ Étouffée')}</button>
        )}
        <button type="button" className={beat && beat.notes.length === 0 ? 'on' : ''} onClick={() => edit(makeRest)} title={tl('Transformer le temps en silence (r)')}>
          {tl('𝄽 Silence')}</button>
        <button type="button" onClick={() => edit(deleteAtCursor)} title={tl('Effacer la note, puis le temps (Suppr)')}>
          {tl('⌫ Effacer')}</button>
        <span className="picker-sep" />
        {DURATION_INFO.filter((d) => d.d <= 32).map((d) => (
          <button
            key={d.d}
            type="button"
            className={`dur${duration === d.d ? ' on' : ''}`}
            title={d.label}
            aria-label={d.label}
            onClick={() => edit((st) => setDuration(st, d.d as Duration))}
          >
            <span className="glyph smufl">{d.smufl}</span>
          </button>
        ))}
        <button type="button" className={`dur${beat?.dots ? ' on' : ''}`} title={tl('Pointée')} aria-label={tl('Pointée')} onClick={() => edit(toggleDot)}>
          ·
        </button>
        <button type="button" className={`dur${beat?.tuplet === 3 ? ' on' : ''}`} title={tl('Triolet')} aria-label={tl('Triolet')} onClick={() => edit((st) => toggleTuplet(st, 3))}>
          3
        </button>
        <span className="picker-sep" />
        <button
          type="button"
          className={`dur${autoAdvance ? ' on' : ''}`}
          title={tl('Passer au temps suivant après chaque note')}
          aria-label={tl('Passer au temps suivant après chaque note')}
          aria-pressed={autoAdvance}
          onClick={() => useApp.getState().setPrefs({ autoAdvance: !autoAdvance })}
        >
          ⇥
        </button>
        <button
          type="button"
          className={`dur${audition ? ' on' : ''}`}
          title={tl('Entendre la note en l’écrivant')}
          aria-label={tl('Entendre la note en l’écrivant')}
          aria-pressed={audition}
          onClick={() => useApp.getState().setPrefs({ auditionNotes: !audition })}
        >
          🔊
        </button>
        <label className="picker-mode" title={tl('Quand ouvrir ce sélecteur (aussi dans le menu Outils)')}>
          {tl('Ouvrir')}<select value={mode} onChange={(e) => useApp.getState().setPrefs({ pickerMode: e.target.value as PickerMode })}>
            {(Object.keys(PICKER_MODE_LABELS) as PickerMode[]).map((m) => (
              <option key={m} value={m}>{PICKER_MODE_LABELS[m]}</option>
            ))}
          </select>
        </label>
        <button type="button" className="ghost dur" aria-label={tl('Fermer le sélecteur (Échap)')} title={tl('Fermer (Échap)')} onClick={close}>
          ✕
        </button>
      </div>
    </div>
  );
}
