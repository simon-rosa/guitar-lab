import type { Duration } from '@guitar-lab/core';

/** Durées avec leur nom français, leur symbole et leur valeur en temps (noire = 1). */
export const DURATION_INFO: Array<{ d: Duration; label: string; short: string; glyph: string; smufl: string; beats: string }> = [
  { d: 1, label: 'Ronde', short: 'Ronde', glyph: '𝅝', smufl: '\uE1D2', beats: '4 temps' },
  { d: 2, label: 'Blanche', short: 'Blanche', glyph: '𝅗𝅥', smufl: '\uE1D3', beats: '2 temps' },
  { d: 4, label: 'Noire', short: 'Noire', glyph: '♩', smufl: '\uE1D5', beats: '1 temps' },
  { d: 8, label: 'Croche', short: 'Croche', glyph: '♪', smufl: '\uE1D7', beats: '½ temps' },
  { d: 16, label: 'Double croche', short: 'Double', glyph: '𝅘𝅥𝅯', smufl: '\uE1D9', beats: '¼ temps' },
  { d: 32, label: 'Triple croche', short: 'Triple', glyph: '𝅘𝅥𝅰', smufl: '\uE1DB', beats: '⅛ temps' },
  { d: 64, label: 'Quadruple croche', short: 'Quadruple', glyph: '𝅘𝅥𝅱', smufl: '\uE1DD', beats: '1/16 temps' },
];

export const durationName = (d: Duration) => DURATION_INFO.find((x) => x.d === d)?.label.toLowerCase() ?? '';

/** Symboles SMuFL (police Bravura) : point, triolet, soupir. */
export const SMUFL = { dot: '\uE1E7', tuplet3: '\uE883', rest: '\uE4E5' };
