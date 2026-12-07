/** Exécution des actions (raccourcis, menus, palette de commandes). */
import {
  copySelection,
  deleteAtCursor,
  deleteBars,
  deleteSelection,
  duplicateBars,
  moveBars,
  fillBarWithRests,
  insertBarAfter,
  insertBarBefore,
  insertBarInTrack,
  insertBeatAfter,
  insertBeatBefore,
  makeRest,
  moveBar,
  moveLeft,
  moveRight,
  moveRightFree,
  moveString,
  pasteBeats,
  setBeatEffect,
  setCursor,
  setDuration,
  setFret,
  setVoice,
  shiftDuration,
  toggleDeadNote,
  toggleDot,
  toggleNoteEffect,
  toggleTie,
  toggleTuplet,
  transpose,
  type ActionId,
  type Duration,
} from '@guitar-lab/core';
import { player } from '../audio/player';
import { exportAs, newSong, openAny, saveSong } from './files';
import { getEditor, useApp } from './store';
import { tl } from '@guitar-lab/core';

export function runAction(id: ActionId): void {
  const app = useApp.getState();
  const { edit, nav } = app;
  switch (id) {
    case 'cursor.left': return nav((s) => moveLeft(s));
    case 'cursor.right': return edit((s) => moveRightFree(s));
    case 'cursor.up': return nav((s) => moveString(s, -1));
    case 'cursor.down': return nav((s) => moveString(s, 1));
    case 'cursor.prevBar': return nav((s) => moveBar(s, -1));
    case 'cursor.nextBar': return nav((s) => moveBar(s, 1));
    case 'select.left': return nav((s) => moveLeft(s, true));
    case 'select.right': return nav((s) => moveRight(s, true));
    case 'edit.delete': return edit((s) => (s.anchor ? deleteSelection(s) : deleteAtCursor(s)));
    case 'edit.insertBeat': {
      edit(insertBeatBefore);
      return app.setPicker(true);
    }
    case 'edit.insertBeatAfter': {
      edit(insertBeatAfter);
      return app.setPicker(true);
    }
    case 'edit.rest': return edit(makeRest);
    case 'edit.undo': return app.undo();
    case 'edit.redo': return app.redo();
    case 'edit.copy': {
      const beats = copySelection(getEditor());
      app.setClipboard(beats);
      return app.notify(tl('{0} temps copié{1}.', [beats.length, beats.length > 1 ? 's' : '']));
    }
    case 'edit.cut': {
      app.setClipboard(copySelection(getEditor()));
      return edit(deleteSelection);
    }
    case 'edit.paste': {
      const clip = useApp.getState().clipboard;
      if (!clip.length) return app.notify(tl('Le presse-papiers est vide.'));
      return edit((s) => pasteBeats(s, clip));
    }
    case 'edit.selectAllBar':
      return nav((s) => {
        const beats = s.song.tracks[s.cursor.track].bars[s.cursor.bar].voices[s.cursor.voice]?.beats ?? [];
        const start = setCursor(s, { beat: 0 });
        return { ...setCursor(start, { beat: Math.max(0, beats.length - 1) }, true), anchor: { ...s.cursor, beat: 0 } };
      });
    case 'duration.shorter': return edit((s) => shiftDuration(s, 1));
    case 'duration.longer': return edit((s) => shiftDuration(s, -1));
    case 'duration.1':
    case 'duration.2':
    case 'duration.4':
    case 'duration.8':
    case 'duration.16':
    case 'duration.32':
      return edit((s) => setDuration(s, Number(id.split('.')[1]) as Duration));
    case 'beat.dot': return edit(toggleDot);
    case 'beat.triplet': return edit((s) => toggleTuplet(s, 3));
    case 'beat.pickUp': return edit((s) => setBeatEffect(s, 'pickStroke', 'up'));
    case 'beat.pickDown': return edit((s) => setBeatEffect(s, 'pickStroke', 'down'));
    case 'note.tie': return edit(toggleTie);
    case 'note.hammer': return edit((s) => toggleNoteEffect(s, 'hammerPull'));
    case 'note.slide': return edit((s) => toggleNoteEffect(s, 'slide', 'legato'));
    case 'note.bend': return edit((s) => toggleNoteEffect(s, 'bend', { type: 'bend', semitones: 2 }));
    case 'note.vibrato': return edit((s) => toggleNoteEffect(s, 'vibrato', 'slight'));
    case 'note.palmMute': return edit((s) => toggleNoteEffect(s, 'palmMute'));
    case 'note.dead': return edit(toggleDeadNote);
    case 'note.letRing': return edit((s) => toggleNoteEffect(s, 'letRing'));
    case 'note.harmonic': return edit((s) => toggleNoteEffect(s, 'harmonic', 'natural'));
    case 'note.ghost': return edit((s) => toggleNoteEffect(s, 'ghost'));
    case 'note.accent': return edit((s) => toggleNoteEffect(s, 'accent', 'normal'));
    case 'note.staccato': return edit((s) => toggleNoteEffect(s, 'staccato'));
    case 'note.tap': return edit((s) => toggleNoteEffect(s, 'tap'));
    case 'bar.insert': {
      // Seule la piste courante se décale ; les autres reçoivent une mesure vide à la fin.
      edit((s) => moveBar(insertBarInTrack(s, s.cursor.track, s.cursor.bar), 1));
      return getEditor().song.tracks.length > 1 ? app.notify(tl('Mesure insérée dans cette piste seulement (les autres pistes ne bougent pas). Ctrl+Z pour annuler.')) : undefined;
    }
    case 'bar.insertAll': return edit((s) => moveBar(insertBarAfter(s, s.cursor.bar), 1));
    // Avant la mesure du curseur : le curseur va sur la nouvelle mesure (même numéro).
    case 'bar.insertBefore': return edit((s) => setCursor(insertBarInTrack(s, s.cursor.track, s.cursor.bar - 1), { bar: s.cursor.bar, beat: 0 }));
    case 'bar.insertBeforeAll': return edit((s) => setCursor(insertBarBefore(s, s.cursor.bar), { bar: s.cursor.bar, beat: 0 }));
    case 'bar.delete': return edit((s) => deleteBars(s, s.cursor.bar));
    case 'bar.fill': return edit((s) => fillBarWithRests(s));
    case 'bar.duplicate': {
      const s = getEditor();
      const from = s.anchor ? Math.min(s.anchor.bar, s.cursor.bar) : s.cursor.bar;
      const to = s.anchor ? Math.max(s.anchor.bar, s.cursor.bar) : s.cursor.bar;
      edit((st) => duplicateBars(st, from, to));
      return app.notify(from === to ? tl('Mesure {0} dupliquée.', [from + 1]) : tl('Mesures {0} à {1} dupliquées.', [from + 1, to + 1]));
    }
    case 'bar.moveLeft':
    case 'bar.moveRight': {
      const s = getEditor();
      const from = s.anchor ? Math.min(s.anchor.bar, s.cursor.bar) : s.cursor.bar;
      const to = s.anchor ? Math.max(s.anchor.bar, s.cursor.bar) : s.cursor.bar;
      const left = id === 'bar.moveLeft';
      if (left ? from === 0 : to === s.song.masterBars.length - 1) return app.notify(left ? tl('C’est déjà la première mesure.') : tl('C’est déjà la dernière mesure.'));
      return edit((st) => moveBars(st, from, to, left ? from - 1 : to + 2));
    }
    case 'edit.chord':
      if (getEditor().song.tracks[getEditor().cursor.track].kind === 'drums') return app.notify(tl('Les accords ne s’appliquent pas à la batterie.'));
      return app.openDialog('chord');
    case 'voice.1':
    case 'voice.2':
    case 'voice.3':
    case 'voice.4':
      return nav((s) => setVoice(s, Number(id.split('.')[1]) - 1));
    case 'transpose.up': return edit((s) => transpose(s, 1, { selectionOnly: true }));
    case 'transpose.down': return edit((s) => transpose(s, -1, { selectionOnly: true }));
    case 'play.toggle': return player.playPause();
    case 'play.fromCursor': return player.playFrom(getEditor().cursor);
    case 'play.loop': {
      const s = getEditor();
      if (useApp.getState().player.looping) return player.setLoop(null, null);
      const from = s.anchor ?? { ...s.cursor, beat: 0 };
      const to = s.anchor ? s.cursor : { ...s.cursor, beat: Number.MAX_SAFE_INTEGER };
      player.setLoop(from, to);
      return app.notify(tl('Boucle activée sur la sélection.'));
    }
    case 'file.new': return void newSong();
    case 'file.open': return void openAny();
    case 'file.save': return void saveSong();
    case 'file.print': return player.print();
    case 'file.library': return app.openDialog('library');
    case 'file.exportAudio': return app.openDialog('audio');
    case 'view.split': return toggleSplit();
    case 'view.zoomIn': return app.setPrefs({ zoom: Math.min(2, Math.round((app.zoom + 0.1) * 10) / 10) });
    case 'view.zoomOut': return app.setPrefs({ zoom: Math.max(0.5, Math.round((app.zoom - 0.1) * 10) / 10) });
    case 'view.commandPalette': return app.openDialog('palette');
    case 'view.help': return app.openDialog('help');
  }
}

/** Saisie d'une frette : deux chiffres rapprochés (< 600 ms) forment un nombre (12, 15…). */
let lastDigit: { value: number; at: number; key: string } | null = null;

export function typeDigit(d: number) {
  const s = getEditor();
  const now = performance.now();
  const key = `${s.cursor.track}:${s.cursor.bar}:${s.cursor.voice}:${s.cursor.beat}:${s.cursor.string}`;
  let fret = d;
  if (lastDigit && lastDigit.key === key && now - lastDigit.at < 600 && lastDigit.value > 0 && lastDigit.value * 10 + d <= (s.song.tracks[s.cursor.track].kind === 'drums' ? 99 : 36)) {
    fret = lastDigit.value * 10 + d;
  }
  lastDigit = { value: fret, at: now, key };
  writeNote(fret);
}

/**
 * Écrit une frette au curseur (corde courante), fait entendre la note,
 * puis avance si demandé. Utilisé par le clavier, le sélecteur, le manche et le MIDI.
 */
export function writeNote(fret: number, opts: { string?: number; advance?: boolean } = {}) {
  const app = useApp.getState();
  const before = app.history.present;
  const at = { ...before.cursor, string: opts.string ?? before.cursor.string };
  app.edit((st) => {
    const placed = opts.string !== undefined ? setCursor(st, { string: opts.string }) : st;
    const next = setFret(placed, fret);
    return opts.advance ? moveRight(next) : next;
  });
  // Si rien n'a changé (même frette réécrite), aucun rechargement : on joue tout de suite.
  player.audition(at, useApp.getState().history.present.song === before.song);
}

export { exportAs };

/** Ouvre ou ferme l'écran partagé (piste du curseur à gauche, piste suivante à droite). */
export function toggleSplit() {
  const app = useApp.getState();
  if (app.split.on) {
    app.setSplit({ on: false });
    return;
  }
  const s = getEditor();
  const n = s.song.tracks.length;
  const left = s.cursor.track;
  const right = n > 1 ? (left + 1) % n : left;
  app.setSplit({ on: true, tracks: [left, right], focus: 0 });
  app.notify(
    n > 1
      ? tl('Écran partagé : choisissez la piste de chaque volet dans son en-tête. Ctrl+\\ pour fermer.')
      : tl('Écran partagé : la même piste dans les deux volets (ajoutez une piste pour en comparer deux).'),
  );
}
