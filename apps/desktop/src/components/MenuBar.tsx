/** Barre de menus : Fichier, Édition, Affichage, Outils, Aide. */
import { BrandMark } from './Icon';
import { keyLabel } from './keys';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { DEFAULT_KEYMAP, type ActionId } from '@guitar-lab/core';
import { input_midi_input } from '@guitar-lab/features';
import { runAction, writeNote } from '../app/actions';
import { exportAs, newSong, openAny, openFromLibrary, saveFileCopy } from '../app/files';
import { useLibrary } from './LibraryDialog';
import { completeBars } from '@guitar-lab/core';
import { useShallow } from 'zustand/react/shallow';
import { getEditor, useApp, type DialogId } from '../app/store';
import { isPreview, isTauri } from '../app/platform';
import { getLang, setLang, tl } from '@guitar-lab/core';
import { basicSoundsOnly, player, setBasicSoundsOnly } from '../audio/player';

interface Item {
  label: string;
  action?: ActionId;
  run?: () => void;
  checked?: boolean;
  separator?: boolean;
  /** Intitulé de groupe, non cliquable. */
  heading?: boolean;
}

function Menu({ label, items }: { label: string; items: Item[] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const keymap = useApp((s) => s.keymap);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [open]);
  return (
    <div className="menu" ref={ref}>
      <button type="button" className={`menu-btn${open ? ' open' : ''}`} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {label}
      </button>
      {open && (
        <div className="menu-list" role="menu">
          {items.map((it, i) =>
            it.separator ? (
              <hr key={i} />
            ) : it.heading ? (
              <div key={i} className="menu-heading">{it.label}</div>
            ) : (
              <button
                key={i}
                type="button"
                role={it.checked === undefined ? 'menuitem' : 'menuitemcheckbox'}
                aria-checked={it.checked}
                onClick={() => {
                  setOpen(false);
                  if (it.action) runAction(it.action);
                  else it.run?.();
                }}
              >
                <span className="check-mark">{it.checked ? '✓' : ''}</span>
                <span>{it.label}</span>
                {it.action && <kbd>{keyLabel((keymap[it.action] ?? DEFAULT_KEYMAP[it.action] ?? [])[0] ?? '')}</kbd>}
              </button>
            ),
          )}
        </div>
      )}
    </div>
  );
}

const sep: Item = { label: '', separator: true };

export function MenuBar({ right }: { right?: ReactNode }) {
  // Abonnement limité aux réglages affichés dans les menus (pas à la lecture en cours).
  const st = {
    ...useApp(useShallow((x) => ({ theme: x.theme, layout: x.layout, notation: x.notation, showAllTracks: x.showAllTracks, showFretboard: x.showFretboard, auditionNotes: x.auditionNotes, autoRests: x.autoRests, showLongBars: x.showLongBars, pickerMode: x.pickerMode, splitOn: x.split.on }))),
    setPrefs: useApp.getState().setPrefs,
    notify: useApp.getState().notify,
    openDialog: useApp.getState().openDialog,
  };
  const open = (d: DialogId) => () => st.openDialog(d);
  const [midiOn, setMidiOn] = useState(false);
  const midiStop = useRef<(() => void) | null>(null);

  const toggleMidi = async () => {
    if (midiStop.current) {
      midiStop.current();
      midiStop.current = null;
      setMidiOn(false);
      return st.notify(tl('Saisie MIDI désactivée.'));
    }
    try {
      const { stop, inputs } = await input_midi_input.listenMidiInputs((e) => {
        const s = getEditor();
        const t = s.song.tracks[s.cursor.track];
        const pos = t.kind === 'drums' ? { string: 1, fret: e.pitch } : input_midi_input.pitchToPosition(e.pitch, t.tuning, t.capo, s.cursor.string);
        if (pos) writeNote(pos.fret, { string: pos.string });
      });
      midiStop.current = stop;
      setMidiOn(true);
      st.notify(inputs.length ? tl('Saisie MIDI active : {0}.', [inputs.join(', ')]) : tl('Saisie MIDI active, mais aucun périphérique n’est branché.'));
    } catch (e) {
      st.notify((e as Error).message, 'error');
    }
  };

  // Les 5 derniers morceaux, ouverts en un clic.
  const library = useLibrary();
  const libraryId = useApp((x) => x.libraryId);
  const recent = (library ?? []).filter((e) => e.id !== libraryId).slice(0, 5);
  const recentItems: Item[] = recent.length
    ? [sep, { label: tl('Récents'), heading: true }, ...recent.map((e) => ({ label: e.title, run: () => void openFromLibrary(e.id) }))]
    : [];

  return (
    <nav className="menubar" aria-label={tl('Menus')}>
      <span className="brand" aria-hidden>
        <BrandMark /> <span className="brand-name">{tl('Guitar Lab')}</span>
      </span>
      <Menu
        label={tl('Fichier')}
        items={[
          { label: tl('Nouveau'), run: newSong, action: 'file.new' },
          { label: tl('Mes morceaux…'), action: 'file.library' },
          { label: tl('Importer un fichier… (Guitar Pro, MIDI, MusicXML…)'), action: 'file.open' },
          { label: tl('Assembler avec un autre morceau…'), run: open('assemble') },
          ...recentItems,
          sep,
          { label: tl('Enregistrer (dans Mes morceaux)'), action: 'file.save' },
          { label: isPreview() ? tl('Télécharger une copie (.glab)') : tl('Enregistrer sous… (fichier .glab)'), run: () => void saveFileCopy(true) },
          { label: tl('Historique des versions…'), run: open('versions') },
          { label: tl('Partager…'), run: open('share') },
          { label: tl('Co-rédaction…'), run: open('coedit') },
          sep,
          { label: tl('Exporter en audio (MP3 / WAV)…'), action: 'file.exportAudio' },
          { label: tl('Exporter en Guitar Pro (.gp)'), run: () => void exportAs('gp') },
          { label: tl('Exporter en MIDI (.mid)'), run: () => void exportAs('midi') },
          { label: tl('Exporter en tablature texte (.txt)'), run: () => void exportAs('ascii') },
          { label: tl('Imprimer / PDF'), action: 'file.print' },
        ]}
      />
      <Menu
        label={tl('Édition')}
        items={[
          { label: tl('Annuler'), action: 'edit.undo' },
          { label: tl('Rétablir'), action: 'edit.redo' },
          sep,
          { label: tl('Couper'), action: 'edit.cut' },
          { label: tl('Copier'), action: 'edit.copy' },
          { label: tl('Coller'), action: 'edit.paste' },
          { label: tl('Sélectionner la mesure'), action: 'edit.selectAllBar' },
          sep,
          { label: tl('Insérer une mesure'), action: 'bar.insert' },
          { label: tl('Supprimer la mesure'), action: 'bar.delete' },
          { label: tl('Compléter la mesure avec des silences'), action: 'bar.fill' },
          { label: tl('Propriétés de la mesure…'), run: open('bar') },
          sep,
          { label: tl('Transposer la sélection +½ ton'), action: 'transpose.up' },
          { label: tl('Transposer la sélection −½ ton'), action: 'transpose.down' },
          { label: tl('Morceau : titre, tempo, transposition…'), run: open('song') },
          { label: tl('Piste : accordage, capo, son…'), run: open('track') },
        ]}
      />
      <Menu
        label={tl('Affichage')}
        items={[
          { label: tl('Thème clair'), checked: st.theme === 'light', run: () => st.setPrefs({ theme: 'light' }) },
          { label: tl('Thème sombre'), checked: st.theme === 'dark', run: () => st.setPrefs({ theme: 'dark' }) },
          { label: tl('Thème scène'), checked: st.theme === 'stage', run: () => st.setPrefs({ theme: 'stage' }) },
          sep,
          { label: tl('Page'), checked: st.layout === 'page', run: () => st.setPrefs({ layout: 'page' }) },
          { label: tl('Parchemin horizontal'), checked: st.layout === 'horizontal', run: () => st.setPrefs({ layout: 'horizontal' }) },
          { label: tl('Tablature seule'), checked: st.notation === 'tab', run: () => st.setPrefs({ notation: 'tab' }) },
          { label: tl('Tablature + partition'), checked: st.notation === 'both', run: () => st.setPrefs({ notation: 'both' }) },
          { label: tl('Partition seule'), checked: st.notation === 'score', run: () => st.setPrefs({ notation: 'score' }) },
          sep,
          { label: tl('Toutes les pistes (conducteur)'), checked: st.showAllTracks, run: () => st.setPrefs({ showAllTracks: !st.showAllTracks }) },
          { label: tl('Écran partagé (deux pistes côte à côte)'), action: 'view.split', checked: st.splitOn },
          { label: tl('Manche virtuel'), checked: st.showFretboard, run: () => st.setPrefs({ showFretboard: !st.showFretboard }) },
          { label: tl('Signaler les mesures plus longues que leur signature'), checked: st.showLongBars, run: () => st.setPrefs({ showLongBars: !st.showLongBars }) },
          sep,
          { label: tl('Zoom avant'), action: 'view.zoomIn' },
          { label: tl('Zoom arrière'), action: 'view.zoomOut' },
          { label: tl('Palette de commandes'), action: 'view.commandPalette' },
          sep,
          { label: tl('Langue'), heading: true },
          { label: 'Français', checked: getLang() === 'fr', run: () => setLang('fr') },
          { label: 'English', checked: getLang() === 'en', run: () => setLang('en') },
        ]}
      />
      <Menu
        label={tl('Outils')}
        items={[
          { label: tl('Entendre chaque note en l’écrivant'), checked: st.auditionNotes, run: () => st.setPrefs({ auditionNotes: !st.auditionNotes }) },
          { label: tl('Sélecteur de cases : au clic'), checked: st.pickerMode === 'click', run: () => st.setPrefs({ pickerMode: 'click' }) },
          { label: tl('Sélecteur de cases : au double-clic'), checked: st.pickerMode === 'double', run: () => st.setPrefs({ pickerMode: 'double' }) },
          { label: tl('Sélecteur de cases : jamais (clavier et manche)'), checked: st.pickerMode === 'never', run: () => { st.setPrefs({ pickerMode: 'never' }); useApp.getState().setPicker(false); } },
          sep,
          {
            label: tl('Compléter les mesures avec des silences'),
            checked: st.autoRests,
            run: () => {
              st.setPrefs({ autoRests: !st.autoRests });
              // Activé : on complète tout de suite le morceau ouvert.
              if (!st.autoRests) useApp.getState().edit((x) => completeBars(x));
            },
          },
          {
            label: tl('Instruments MuseScore (sons plus réalistes)'),
            checked: !basicSoundsOnly(),
            run: () => {
              const wasBasic = basicSoundsOnly();
              setBasicSoundsOnly(!wasBasic);
              if (wasBasic) {
                player.refreshSounds();
                useApp.getState().notify(tl('Instruments MuseScore activés : ils se chargent au fur et à mesure.'), 'info');
              } else useApp.getState().notify(tl('Instruments MuseScore désactivés : effet au prochain démarrage de l’application.'), 'info');
            },
          },
          { label: tl('Accordeur'), run: open('tuner') },
          { label: tl('Transcrire un enregistrement (micro ou fichier)…'), run: open('transcribe') },
          { label: tl('Saisie MIDI (clavier / guitare MIDI)'), checked: midiOn, run: () => void toggleMidi() },
          { label: tl('Raccourcis clavier…'), run: open('shortcuts') },
        ]}
      />
      <Menu
        label={tl('Aide')}
        items={[
          { label: tl('Guide de démarrage et aide-mémoire'), action: 'view.help' },
          { label: tl('Raccourcis clavier…'), run: open('shortcuts') },
          { label: tl('Feuille de route des fonctionnalités'), run: open('roadmap') },
          { label: tl('Diagnostic du son…'), run: open('soundDiag') },
          { label: tl('À propos de Guitar Lab'), run: open('about') },
        ]}
      />
      <div className="menubar-right">
        {right}
        {isPreview() ? (
          <span className="env-badge preview" title={tl('Version de test en ligne. Les exports Guitar Pro/MIDI, l’impression et le micro sont réservés à l’app desktop.')}>{tl('Aperçu')}</span>
        ) : (
          !isTauri() && <span className="env-badge" title={tl('Lancez « npm run tauri dev » pour l’app desktop')}>{tl('Web')}</span>
        )}
      </div>
    </nav>
  );
}
