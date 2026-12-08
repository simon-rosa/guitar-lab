/**
 * Contrôle de structure d'un morceau venu de l'extérieur (fichier .glab, document partagé
 * en co-rédaction). Un fichier malformé ou malveillant doit être refusé avec un message clair,
 * pas faire planter l'affichage ni saturer la mémoire.
 */
import { DURATIONS, type Song } from '../model';
import { tl } from '../i18n';

export class SongValidationError extends Error {}

export const LIMITS = {
  masterBars: 5000,
  tracks: 64,
  voices: 4,
  beatsPerBar: 512,
  notesPerBeat: 16,
  strings: 12,
  maxFret: 99,
  comments: 5000,
  repliesPerComment: 500,
  text: 20000,
  totalBeats: 400000,
};

const bad = (what: string): never => {
  throw new SongValidationError(tl('Morceau invalide : {0}.', [what]));
};
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown, min: number, max: number, what: string, int = false) => {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max || (int && !Number.isInteger(v))) bad(what);
};
const optNum = (v: unknown, min: number, max: number, what: string, int = false) => {
  if (v !== undefined) num(v, min, max, what, int);
};
const str = (v: unknown, what: string, max = LIMITS.text) => {
  if (typeof v !== 'string' || v.length > max) bad(what);
};
const optStr = (v: unknown, what: string, max = LIMITS.text) => {
  if (v !== undefined) str(v, what, max);
};
const arr = (v: unknown, max: number, what: string): unknown[] => {
  if (!Array.isArray(v) || v.length > max) bad(what);
  return v as unknown[];
};

/** Vérifie la forme du morceau ; lève SongValidationError sinon. Ne modifie rien. */
export function validateSong(input: unknown): asserts input is Song {
  if (!isObj(input)) return bad(tl('ce n’est pas un morceau'));
  num(input.tempo, 10, 1000, tl('tempo'));
  optNum(input.reverb, 0, 1, tl('réverbération'));
  if (!isObj(input.meta)) bad(tl('informations du morceau'));
  for (const [k, v] of Object.entries(input.meta as Record<string, unknown>)) optStr(v, k);
  const masters = arr(input.masterBars, LIMITS.masterBars, tl('mesures'));
  if (masters.length === 0) bad(tl('aucune mesure'));
  for (const mb of masters) {
    if (!isObj(mb)) return bad(tl('mesure'));
    const ts = mb.timeSignature;
    if (!Array.isArray(ts) || ts.length !== 2) bad(tl('signature rythmique'));
    num((ts as unknown[])[0], 1, 64, tl('signature rythmique'), true);
    num((ts as unknown[])[1], 1, 64, tl('signature rythmique'), true);
    num(mb.keySignature, -7, 7, tl('armure'), true);
    optNum(mb.tempo, 10, 1000, tl('tempo'));
  }
  const tracks = arr(input.tracks, LIMITS.tracks, tl('pistes'));
  if (tracks.length === 0) bad(tl('aucune piste'));
  let beats = 0;
  for (const t of tracks) {
    if (!isObj(t)) return bad(tl('piste'));
    str(t.id, tl('identifiant de piste'), 200);
    str(t.name, tl('nom de piste'), 500);
    num(t.program, 0, 127, tl('instrument'), true);
    num(t.channel, 0, 15, tl('canal'), true);
    num(t.capo, 0, 24, tl('capodastre'), true);
    num(t.volume, 0, 4, tl('volume'));
    num(t.pan, -1, 1, tl('panoramique'));
    const tuning = arr(t.tuning, LIMITS.strings, tl('accordage'));
    if (tuning.length === 0) bad(tl('accordage'));
    for (const n of tuning) num(n, 0, 127, tl('accordage'), true);
    for (const bar of arr(t.bars, LIMITS.masterBars, tl('mesures de piste'))) {
      if (!isObj(bar)) return bad(tl('mesure de piste'));
      for (const voice of arr(bar.voices, LIMITS.voices, tl('voix'))) {
        if (!isObj(voice)) return bad(tl('voix'));
        const bs = arr(voice.beats, LIMITS.beatsPerBar, tl('temps'));
        beats += bs.length;
        if (beats > LIMITS.totalBeats) bad(tl('morceau trop volumineux'));
        for (const b of bs) {
          if (!isObj(b)) return bad(tl('temps'));
          if (!DURATIONS.includes(b.duration as never)) bad(tl('durée'));
          if (b.dots !== 0 && b.dots !== 1 && b.dots !== 2) bad(tl('points'));
          if (!isObj(b.effects)) bad(tl('effets'));
          optStr((b.effects as Record<string, unknown>).text, tl('texte'));
          for (const n of arr(b.notes, LIMITS.notesPerBeat, tl('notes'))) {
            if (!isObj(n)) return bad(tl('note'));
            num(n.string, 1, LIMITS.strings, tl('corde'), true);
            num(n.fret, 0, LIMITS.maxFret, tl('case'), true);
            if (!isObj(n.effects)) bad(tl('effets'));
          }
        }
      }
    }
  }
  if (input.comments !== undefined) {
    for (const c of arr(input.comments, LIMITS.comments, tl('commentaires'))) {
      if (!isObj(c)) return bad(tl('commentaire'));
      str(c.id, tl('commentaire'), 200);
      str(c.barId, tl('commentaire'), 200);
      str(c.author, tl('commentaire'), 500);
      str(c.text, tl('commentaire'));
      if (c.replies !== undefined) {
        for (const r of arr(c.replies, LIMITS.repliesPerComment, tl('réponses'))) {
          if (!isObj(r)) return bad(tl('réponse'));
          str(r.author, tl('réponse'), 500);
          str(r.text, tl('réponse'));
        }
      }
    }
  }
}
