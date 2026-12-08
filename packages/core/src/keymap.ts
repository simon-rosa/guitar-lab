import { tl } from './i18n';
/**
 * Raccourcis clavier configurables. Une combinaison s'écrit
 * « Ctrl+Shift+ArrowRight », « Alt+h », « Space »… (Cmd est traité comme Ctrl sur macOS).
 */

export type ActionId =
  | 'cursor.left' | 'cursor.right' | 'cursor.up' | 'cursor.down'
  | 'cursor.prevBar' | 'cursor.nextBar'
  | 'select.left' | 'select.right'
  | 'edit.delete' | 'edit.insertBeat' | 'edit.insertBeatAfter' | 'edit.rest'
  | 'edit.undo' | 'edit.redo' | 'edit.copy' | 'edit.cut' | 'edit.paste' | 'edit.selectAllBar'
  | 'duration.shorter' | 'duration.longer'
  | 'duration.1' | 'duration.2' | 'duration.4' | 'duration.8' | 'duration.16' | 'duration.32'
  | 'beat.dot' | 'beat.triplet' | 'beat.pickUp' | 'beat.pickDown'
  | 'note.tie' | 'note.hammer' | 'note.slide' | 'note.bend' | 'note.vibrato' | 'note.palmMute'
  | 'note.dead' | 'note.letRing' | 'note.harmonic' | 'note.ghost' | 'note.accent' | 'note.staccato' | 'note.tap'
  | 'bar.insert' | 'bar.insertAll' | 'bar.insertBefore' | 'bar.insertBeforeAll' | 'bar.delete' | 'bar.fill' | 'bar.duplicate' | 'bar.moveLeft' | 'bar.moveRight' | 'edit.chord'
  | 'voice.1' | 'voice.2' | 'voice.3' | 'voice.4'
  | 'transpose.up' | 'transpose.down'
  | 'play.toggle' | 'play.fromCursor' | 'play.loop'
  | 'file.new' | 'file.open' | 'file.save' | 'file.print' | 'file.library' | 'file.exportAudio'
  | 'view.zoomIn' | 'view.zoomOut' | 'view.commandPalette' | 'view.help' | 'view.split';

export interface ActionInfo {
  id: ActionId;
  label: string;
  group: string;
}

export const ACTIONS: ActionInfo[] = [
  { id: 'cursor.left', label: tl('Temps précédent'), group: 'Navigation' },
  { id: 'cursor.right', label: tl('Temps suivant'), group: 'Navigation' },
  { id: 'cursor.up', label: tl('Corde au-dessus'), group: 'Navigation' },
  { id: 'cursor.down', label: tl('Corde en dessous'), group: 'Navigation' },
  { id: 'cursor.prevBar', label: tl('Mesure précédente'), group: 'Navigation' },
  { id: 'cursor.nextBar', label: tl('Mesure suivante'), group: 'Navigation' },
  { id: 'select.left', label: tl('Étendre la sélection à gauche'), group: 'Navigation' },
  { id: 'select.right', label: tl('Étendre la sélection à droite'), group: 'Navigation' },
  { id: 'edit.delete', label: tl('Supprimer la note / le temps'), group: tl('Édition') },
  { id: 'edit.insertBeat', label: tl('Insérer une note avant (à gauche)'), group: tl('Édition') },
  { id: 'edit.insertBeatAfter', label: tl('Insérer une note après (à droite)'), group: tl('Édition') },
  { id: 'edit.rest', label: tl('Silence'), group: tl('Édition') },
  { id: 'edit.undo', label: tl('Annuler'), group: tl('Édition') },
  { id: 'edit.redo', label: tl('Rétablir'), group: tl('Édition') },
  { id: 'edit.copy', label: tl('Copier'), group: tl('Édition') },
  { id: 'edit.cut', label: tl('Couper'), group: tl('Édition') },
  { id: 'edit.paste', label: tl('Coller'), group: tl('Édition') },
  { id: 'edit.selectAllBar', label: tl('Sélectionner la mesure'), group: tl('Édition') },
  { id: 'duration.shorter', label: tl('Durée plus courte'), group: tl('Rythme') },
  { id: 'duration.longer', label: tl('Durée plus longue'), group: tl('Rythme') },
  { id: 'duration.1', label: tl('Ronde'), group: tl('Rythme') },
  { id: 'duration.2', label: tl('Blanche'), group: tl('Rythme') },
  { id: 'duration.4', label: tl('Noire'), group: tl('Rythme') },
  { id: 'duration.8', label: tl('Croche'), group: tl('Rythme') },
  { id: 'duration.16', label: tl('Double croche'), group: tl('Rythme') },
  { id: 'duration.32', label: tl('Triple croche'), group: tl('Rythme') },
  { id: 'beat.dot', label: tl('Point (pointé / double)'), group: tl('Rythme') },
  { id: 'beat.triplet', label: tl('Triolet'), group: tl('Rythme') },
  { id: 'beat.pickUp', label: tl('Coup montant'), group: tl('Techniques') },
  { id: 'beat.pickDown', label: tl('Coup descendant'), group: tl('Techniques') },
  { id: 'note.tie', label: tl('Liaison de prolongation'), group: tl('Techniques') },
  { id: 'note.hammer', label: tl('Hammer-on / pull-off'), group: tl('Techniques') },
  { id: 'note.slide', label: tl('Slide'), group: tl('Techniques') },
  { id: 'note.bend', label: tl('Bend (1 ton)'), group: tl('Techniques') },
  { id: 'note.vibrato', label: tl('Vibrato'), group: tl('Techniques') },
  { id: 'note.palmMute', label: tl('Palm mute'), group: tl('Techniques') },
  { id: 'note.dead', label: tl('Note étouffée (x)'), group: tl('Techniques') },
  { id: 'note.letRing', label: tl('Let ring'), group: tl('Techniques') },
  { id: 'note.harmonic', label: tl('Harmonique naturelle'), group: tl('Techniques') },
  { id: 'note.ghost', label: tl('Note fantôme'), group: tl('Techniques') },
  { id: 'note.accent', label: tl('Accent'), group: tl('Techniques') },
  { id: 'note.staccato', label: tl('Staccato'), group: tl('Techniques') },
  { id: 'note.tap', label: tl('Tapping'), group: tl('Techniques') },
  { id: 'bar.insert', label: tl('Insérer une mesure dans cette piste (les autres pistes ne bougent pas)'), group: tl('Mesures') },
  { id: 'bar.insertAll', label: tl('Insérer une mesure dans toutes les pistes'), group: tl('Mesures') },
  { id: 'bar.insertBefore', label: tl('Insérer une mesure avant, dans cette piste'), group: tl('Mesures') },
  { id: 'bar.insertBeforeAll', label: tl('Insérer une mesure avant, dans toutes les pistes'), group: tl('Mesures') },
  { id: 'bar.delete', label: tl('Supprimer la mesure'), group: tl('Mesures') },
  { id: 'bar.fill', label: tl('Compléter la mesure avec des silences'), group: tl('Mesures') },
  { id: 'bar.duplicate', label: tl('Dupliquer la mesure (ou les mesures sélectionnées)'), group: tl('Mesures') },
  { id: 'bar.moveLeft', label: tl('Déplacer la mesure vers la gauche'), group: tl('Mesures') },
  { id: 'bar.moveRight', label: tl('Déplacer la mesure vers la droite'), group: tl('Mesures') },
  { id: 'edit.chord', label: tl('Insérer un accord…'), group: tl('Édition') },
  { id: 'voice.1', label: tl('Voix 1'), group: tl('Mesures') },
  { id: 'voice.2', label: tl('Voix 2'), group: tl('Mesures') },
  { id: 'voice.3', label: tl('Voix 3'), group: tl('Mesures') },
  { id: 'voice.4', label: tl('Voix 4'), group: tl('Mesures') },
  { id: 'transpose.up', label: tl('Transposer la sélection +½ ton'), group: tl('Mesures') },
  { id: 'transpose.down', label: tl('Transposer la sélection −½ ton'), group: tl('Mesures') },
  { id: 'play.toggle', label: tl('Lecture / pause'), group: tl('Lecture') },
  { id: 'play.fromCursor', label: tl('Lire depuis le curseur'), group: tl('Lecture') },
  { id: 'play.loop', label: tl('Boucler la sélection'), group: tl('Lecture') },
  { id: 'file.new', label: tl('Nouveau morceau'), group: tl('Fichier') },
  { id: 'file.open', label: tl('Ouvrir'), group: tl('Fichier') },
  { id: 'file.save', label: tl('Enregistrer'), group: tl('Fichier') },
  { id: 'file.print', label: tl('Imprimer / PDF'), group: tl('Fichier') },
  { id: 'file.library', label: tl('Mes morceaux…'), group: tl('Fichier') },
  { id: 'file.exportAudio', label: tl('Exporter en audio (MP3 / WAV)…'), group: tl('Fichier') },
  { id: 'view.split', label: tl('Écran partagé : deux pistes côte à côte'), group: tl('Affichage') },
  { id: 'view.zoomIn', label: tl('Zoom avant'), group: tl('Affichage') },
  { id: 'view.zoomOut', label: tl('Zoom arrière'), group: tl('Affichage') },
  { id: 'view.commandPalette', label: tl('Palette de commandes'), group: tl('Affichage') },
  { id: 'view.help', label: tl('Aide et guide de démarrage'), group: tl('Affichage') },
];

export type Keymap = Partial<Record<ActionId, string[]>>;

/** Disposition par défaut de Guitar Lab (saisie rapide sans souris). */
export const DEFAULT_KEYMAP: Keymap = {
  'cursor.left': ['ArrowLeft'],
  'cursor.right': ['ArrowRight'],
  'cursor.up': ['ArrowUp'],
  'cursor.down': ['ArrowDown'],
  'cursor.prevBar': ['Ctrl+ArrowLeft'],
  'cursor.nextBar': ['Ctrl+ArrowRight'],
  'select.left': ['Shift+ArrowLeft'],
  'select.right': ['Shift+ArrowRight'],
  'edit.delete': ['Delete', 'Backspace'],
  'edit.insertBeat': ['Insert', 'i'],
  'edit.insertBeatAfter': ['Shift+i'],
  'edit.rest': ['r'],
  'edit.undo': ['Ctrl+z'],
  'edit.redo': ['Ctrl+y', 'Ctrl+Shift+z'],
  'edit.copy': ['Ctrl+c'],
  'edit.cut': ['Ctrl+x'],
  'edit.paste': ['Ctrl+v'],
  'edit.selectAllBar': ['Ctrl+a'],
  'duration.shorter': ['=', '+'],
  'duration.longer': ['-'],
  'duration.1': ['Alt+1'],
  'duration.2': ['Alt+2'],
  'duration.4': ['Alt+3'],
  'duration.8': ['Alt+4'],
  'duration.16': ['Alt+5'],
  'duration.32': ['Alt+6'],
  'beat.dot': ['.'],
  'beat.triplet': ['t'],
  'beat.pickUp': ['u'],
  'beat.pickDown': ['d'],
  'note.tie': ['l'],
  'note.hammer': ['h'],
  'note.slide': ['s'],
  'note.bend': ['b'],
  'note.vibrato': ['v'],
  'note.palmMute': ['p'],
  'note.dead': ['x'],
  'note.letRing': ['Shift+l'],
  'note.harmonic': ['n'],
  'note.ghost': ['g'],
  'note.accent': ['a'],
  'note.staccato': ['Shift+s'],
  'note.tap': ['Shift+t'],
  'bar.insert': ['Ctrl+Insert', 'Ctrl+i'],
  'bar.delete': ['Ctrl+Delete', 'Ctrl+Backspace'],
  'bar.fill': ['f'],
  'bar.duplicate': ['Ctrl+d'],
  'bar.moveLeft': ['Alt+Shift+ArrowLeft'],
  'bar.moveRight': ['Alt+Shift+ArrowRight'],
  'edit.chord': ['c'],
  'voice.1': ['Ctrl+1'],
  'voice.2': ['Ctrl+2'],
  'voice.3': ['Ctrl+3'],
  'voice.4': ['Ctrl+4'],
  'transpose.up': ['Ctrl+ArrowUp'],
  'transpose.down': ['Ctrl+ArrowDown'],
  'play.toggle': ['Space'],
  'play.fromCursor': ['Shift+Space'],
  'play.loop': ['Ctrl+l'],
  'file.new': ['Ctrl+n'],
  'file.open': ['Ctrl+o'],
  'file.save': ['Ctrl+s'],
  'file.print': ['Ctrl+p'],
  'file.library': ['Ctrl+Shift+o'],
  'file.exportAudio': ['Ctrl+Shift+e'],
  'view.split': ['Ctrl+\\', 'Ctrl+Shift+d'],
  'view.zoomIn': ['Ctrl+='],
  'view.zoomOut': ['Ctrl+-'],
  'view.commandPalette': ['Ctrl+k'],
  'view.help': ['F1', '?'],
};

/** Préréglage « éditeur classique » (touches les plus courantes des éditeurs de tablatures). */
export const CLASSIC_KEYMAP: Keymap = {
  ...DEFAULT_KEYMAP,
  'duration.shorter': ['NumpadAdd', '='],
  'duration.longer': ['NumpadSubtract', '-'],
  'note.hammer': ['h'],
  'note.slide': ['s'],
  'note.bend': ['b'],
  'note.vibrato': ['v'],
  'note.palmMute': ['p'],
  'note.dead': ['x'],
  'note.tie': ['l'],
  'edit.rest': ['r'],
  'bar.insert': ['Ctrl+Insert'],
  'play.toggle': ['Space'],
};

export interface KeyLike {
  key: string;
  code?: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}

/** Normalise un événement clavier en combinaison textuelle. */
export function comboFromEvent(e: KeyLike): string {
  const parts: string[] = [];
  if (e.ctrlKey || e.metaKey) parts.push('Ctrl');
  if (e.altKey) parts.push('Alt');
  let key = e.key === ' ' ? 'Space' : e.key;
  if (e.code?.startsWith('Numpad') && /^Numpad(Add|Subtract)$/.test(e.code)) key = e.code;
  // Alt modifie souvent la touche produite (Alt+1 → ¡ sur macOS) : on se rabat sur le code physique.
  if (e.altKey && e.code?.startsWith('Digit')) key = e.code.slice(5);
  if (e.shiftKey && (key.length > 1 || /[a-zA-Z]/.test(key))) parts.push('Shift');
  if (key.length === 1 && /[A-Z]/.test(key)) key = key.toLowerCase();
  parts.push(key);
  return parts.join('+');
}

export function buildKeyLookup(keymap: Keymap): Map<string, ActionId> {
  const map = new Map<string, ActionId>();
  for (const [action, combos] of Object.entries(keymap) as Array<[ActionId, string[]]>) {
    for (const c of combos ?? []) map.set(c, action);
  }
  return map;
}

/** Combinaisons attribuées à plusieurs actions. */
export function findConflicts(keymap: Keymap): Array<{ combo: string; actions: ActionId[] }> {
  const seen = new Map<string, ActionId[]>();
  for (const [action, combos] of Object.entries(keymap) as Array<[ActionId, string[]]>) {
    for (const c of combos ?? []) seen.set(c, [...(seen.get(c) ?? []), action]);
  }
  return [...seen].filter(([, a]) => a.length > 1).map(([combo, actions]) => ({ combo, actions }));
}
