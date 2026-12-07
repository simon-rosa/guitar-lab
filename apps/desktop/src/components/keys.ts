import { tl } from '@guitar-lab/core';
/** Affichage lisible d'un raccourci : Ctrl+ArrowUp → Ctrl+↑, Delete → Suppr, Shift → Maj. */
const NAMES: Record<string, string> = {
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  Delete: tl('Suppr'),
  Insert: tl('Inser'),
  Backspace: tl('Retour arr.'),
  Escape: tl('Échap'),
  Enter: tl('Entrée'),
  Shift: tl('Maj'),
  Space: tl('Espace'),
  ' ': tl('Espace'),
};

export function keyLabel(combo: string): string {
  if (!combo) return '';
  return combo
    .split('+')
    .map((k) => NAMES[k] ?? (k.length === 1 ? k.toUpperCase() : k))
    .join('+');
}
