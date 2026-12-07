/**
 * Interface languages. French strings in the source code are the translation keys;
 * English is looked up in `i18n-en.ts`. The language is chosen once at startup
 * (changing it reloads the app), so module-level constants are always consistent.
 */
import { EN } from './i18n-en';

export type Lang = 'en' | 'fr';

export const LANG_STORAGE_KEY = 'guitar-lab:lang';

function detect(): Lang {
  const forced = (globalThis as { __GL_LANG__?: string }).__GL_LANG__;
  if (forced === 'fr' || forced === 'en') return forced;
  try {
    const saved = localStorage.getItem(LANG_STORAGE_KEY);
    if (saved === 'fr' || saved === 'en') return saved;
  } catch {
    /* storage unavailable */
  }
  try {
    if (typeof navigator !== 'undefined' && /^fr\b/i.test(navigator.language)) return 'fr';
  } catch {
    /* no navigator */
  }
  return 'en';
}

let lang: Lang = detect();

export function getLang(): Lang {
  return lang;
}

/** Saves the language and reloads the app so that every text is rebuilt in it. */
export function setLang(next: Lang): void {
  try {
    localStorage.setItem(LANG_STORAGE_KEY, next);
  } catch {
    /* storage unavailable */
  }
  lang = next;
  if (typeof location !== 'undefined') location.reload();
}

/**
 * Translates a French source text. `{0}`, `{1}`… are replaced by `args`.
 * Unknown texts fall back to the French original.
 */
export function tl(fr: string, args?: ReadonlyArray<unknown>): string {
  const text = lang === 'en' ? (EN[fr] ?? fr) : fr;
  return args && args.length ? text.replace(/\{(\d+)\}/g, (m, i) => (i < args.length ? String(args[+i]) : m)) : text;
}
