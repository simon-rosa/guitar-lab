import type { Duration } from '@guitar-lab/core';
import { tl } from '@guitar-lab/core';

/** Durées avec leur nom français, leur symbole et leur valeur en temps (noire = 1). */
export const DURATION_INFO: Array<{ d: Duration; label: string; short: string; glyph: string; smufl: string; beats: string }> = [
  { d: 1, label: tl('Ronde'), short: tl('Ronde'), glyph: '𝅝', smufl: '\uE1D2', beats: tl('4 temps') },
  { d: 2, label: tl('Blanche'), short: tl('Blanche'), glyph: '𝅗𝅥', smufl: '\uE1D3', beats: tl('2 temps') },
  { d: 4, label: tl('Noire'), short: tl('Noire'), glyph: '♩', smufl: '\uE1D5', beats: tl('1 temps') },
  { d: 8, label: tl('Croche'), short: tl('Croche'), glyph: '♪', smufl: '\uE1D7', beats: tl('½ temps') },
  { d: 16, label: tl('Double croche'), short: tl('Double'), glyph: '𝅘𝅥𝅯', smufl: '\uE1D9', beats: tl('¼ temps') },
  { d: 32, label: tl('Triple croche'), short: tl('Triple'), glyph: '𝅘𝅥𝅰', smufl: '\uE1DB', beats: tl('⅛ temps') },
  { d: 64, label: tl('Quadruple croche'), short: tl('Quadruple'), glyph: '𝅘𝅥𝅱', smufl: '\uE1DD', beats: tl('1/16 temps') },
];

export const durationName = (d: Duration) => DURATION_INFO.find((x) => x.d === d)?.label.toLowerCase() ?? '';

/** Symboles SMuFL (police Bravura) : point, triolet, soupir. */
export const SMUFL = { dot: '\uE1E7', tuplet3: '\uE883', rest: '\uE4E5' };
