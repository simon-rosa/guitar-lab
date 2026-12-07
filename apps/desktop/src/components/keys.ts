/** Affichage lisible d'un raccourci : Ctrl+ArrowUp → Ctrl+↑, Delete → Suppr, Shift → Maj. */
const NAMES: Record<string, string> = {
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  Delete: 'Suppr',
  Insert: 'Inser',
  Backspace: 'Retour arr.',
  Escape: 'Échap',
  Enter: 'Entrée',
  Shift: 'Maj',
  Space: 'Espace',
  ' ': 'Espace',
};

export function keyLabel(combo: string): string {
  if (!combo) return '';
  return combo
    .split('+')
    .map((k) => NAMES[k] ?? (k.length === 1 ? k.toUpperCase() : k))
    .join('+');
}
