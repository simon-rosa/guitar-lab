/**
 * Assembler deux morceaux : le morceau ouvert (A) et un autre (B).
 *
 * Le résultat est une suite de blocs de mesures, comme un « rebase interactif » :
 * chaque bloc vient de A ou de B et est soit gardé à la suite (pick), soit retiré (drop),
 * soit joué en même temps que le bloc gardé juste avant (together), à partir d'une mesure choisie.
 *
 * Les pistes sont routées une à une : gardée comme piste à part, versée dans une piste
 * de l'autre morceau, ou ignorée. Quand l'accordage diffère, les hauteurs sont gardées
 * (la note change de corde) ou les cases sont gardées telles quelles, au choix.
 */
import { createBar, createMasterBar, uid } from './factory';
import type { Bar, MasterBar, Note, Song, Track, Voice } from './model';
import { tempoAtBars } from './timing';
import { tl } from './i18n';

export type SongKey = 'A' | 'B';

export interface AssembleBlock {
  id: string;
  song: SongKey;
  /** Mesures [from, to] du morceau source (indices, inclus). */
  from: number;
  to: number;
  label: string;
  action: 'pick' | 'drop' | 'together';
  /** Pour « together » : décalage (en mesures) depuis le début du bloc gardé précédent. */
  offset?: number;
}

export type TrackRoute = { to: 'keep' } | { to: 'merge'; song: SongKey; track: number } | { to: 'ignore' };

export interface AssembleOptions {
  blocks: AssembleBlock[];
  routesA: TrackRoute[];
  routesB: TrackRoute[];
  /** Accordages différents : garder la hauteur des notes (changer de corde) plutôt que les cases. */
  keepPitch: boolean;
  /** Marquer le début de chaque bloc gardé par une section (si la mesure n'en a pas déjà). */
  sectionMarkers: boolean;
  /** Deux pistes versées au même endroit en même temps : voix suivante, remplacer, ou garder l'existant. */
  collision: 'voice' | 'replace' | 'keep';
  /** Retirer les renvois (D.C., D.S., Coda…) qui n'ont plus de sens une fois les morceaux coupés. */
  stripDirections: boolean;
}

export interface AssembleReport {
  song: Song;
  bars: number;
  tracks: number;
  /** Mesures où deux pistes se sont rencontrées. */
  collisions: number;
  /** Notes impossibles sur l'accordage de la piste d'arrivée (hors des cases 0-24). */
  droppedNotes: number;
  /** Mesures superposées dont le chiffrage différait (celui déjà en place est gardé). */
  signatureConflicts: number;
}

/** Découpe d'un morceau en blocs : par sections, par paquets de mesures, ou en un seul bloc. */
export function splitBlocks(song: Song, key: SongKey, by: 'sections' | 4 | 8 | 'whole', name: string): AssembleBlock[] {
  const n = song.masterBars.length;
  const range = (a: number, b: number) => (a === b ? `m. ${a + 1}` : `m. ${a + 1}–${b + 1}`);
  const make = (from: number, to: number, label: string): AssembleBlock => ({ id: uid('blk'), song: key, from, to, label, action: 'pick' });
  if (by === 'whole' || n === 0) return [make(0, Math.max(0, n - 1), tl('{0} (entier, {1} mesures)', [name, n]))];
  if (by === 'sections') {
    const starts = song.masterBars.map((mb, i) => (mb.section ? i : -1)).filter((i) => i >= 0);
    if (!starts.includes(0)) starts.unshift(0);
    return starts.map((s, k) => {
      const e = (starts[k + 1] ?? n) - 1;
      const sec = song.masterBars[s].section;
      const title = sec ? [sec.marker, sec.text].filter(Boolean).join(' ') || tl('Section') : tl('Début');
      return make(s, e, `${title} (${range(s, e)})`);
    });
  }
  const out: AssembleBlock[] = [];
  for (let s = 0; s < n; s += by) out.push(make(s, Math.min(n, s + by) - 1, range(s, Math.min(n, s + by) - 1)));
  return out;
}

/** Blocs des modes rapides. */
export function presetBlocks(a: Song, b: Song, mode: 'a-then-b' | 'b-then-a' | 'together', names: { a: string; b: string }, offset = 0): AssembleBlock[] {
  const A = splitBlocks(a, 'A', 'whole', names.a)[0];
  const B = splitBlocks(b, 'B', 'whole', names.b)[0];
  if (mode === 'a-then-b') return [A, B];
  if (mode === 'b-then-a') return [B, A];
  return [A, { ...B, action: 'together', offset }];
}

const hasNotes = (bar: Bar | undefined) => !!bar && bar.voices.some((v) => v.beats.some((x) => x.notes.length > 0));

/** Piste « la plus proche » dans l'autre morceau (même type d'instrument, puis même son, même nom), ou -1. */
export function bestMatch(t: Track, among: Track[]): number {
  let best = -1;
  let score = 0;
  among.forEach((o, i) => {
    // Même type d'instrument seulement : une basse ne va pas dans une guitare.
    if (t.kind !== o.kind) return;
    let s = 3;
    if (t.program === o.program) s += 2;
    if (t.tuning.length === o.tuning.length) s += 1;
    if (t.name.trim().toLowerCase() === o.name.trim().toLowerCase()) s += 3;
    if (s > score) {
      score = s;
      best = i;
    }
  });
  return best;
}

/** Routages des boutons rapides. */
export function presetRoutes(a: Song, b: Song, mode: 'separate' | 'into-a' | 'into-b'): { routesA: TrackRoute[]; routesB: TrackRoute[] } {
  const keep = (): TrackRoute => ({ to: 'keep' });
  if (mode === 'separate') return { routesA: a.tracks.map(keep), routesB: b.tracks.map(keep) };
  if (mode === 'into-a') {
    return {
      routesA: a.tracks.map(keep),
      routesB: b.tracks.map((t) => {
        const i = bestMatch(t, a.tracks);
        return i >= 0 ? { to: 'merge', song: 'A', track: i } : keep();
      }),
    };
  }
  return {
    routesB: b.tracks.map(keep),
    routesA: a.tracks.map((t) => {
      const i = bestMatch(t, b.tracks);
      return i >= 0 ? { to: 'merge', song: 'B', track: i } : keep();
    }),
  };
}

/** Change une note de corde pour garder sa hauteur sur un autre accordage (null : impossible). */
function refret(n: Note, src: Track, dst: Track): Note | null {
  const pitch = src.tuning[n.string - 1] + src.capo + n.fret;
  let best: Note | null = null;
  let cost = Infinity;
  dst.tuning.forEach((open, i) => {
    const fret = pitch - open - dst.capo;
    if (fret < 0 || fret > 24) return;
    const c = Math.abs(fret - n.fret) + 2 * Math.abs(i + 1 - n.string);
    if (c < cost) {
      cost = c;
      best = { ...structuredClone(n), string: i + 1, fret };
    }
  });
  return best;
}

export function assembleSongs(a: Song, b: Song, o: AssembleOptions): AssembleReport {
  const src = { A: a, B: b } as const;
  const routes = { A: o.routesA, B: o.routesB } as const;
  // Pistes du résultat : celles de A gardées, puis celles de B gardées.
  const slots: Array<{ song: SongKey; track: number }> = [];
  (['A', 'B'] as SongKey[]).forEach((k) => src[k].tracks.forEach((_, i) => (routes[k][i]?.to ?? 'keep') === 'keep' && slots.push({ song: k, track: i })));
  const slotOf = (k: SongKey, i: number): number => {
    const r = routes[k][i] ?? { to: 'keep' };
    if (r.to === 'ignore') return -1;
    if (r.to === 'keep') return slots.findIndex((x) => x.song === k && x.track === i);
    // Versée dans une piste de l'autre morceau, qui doit elle-même être gardée.
    return slots.findIndex((x) => x.song === r.song && x.track === r.track);
  };
  const tracks: Track[] = slots.map(({ song, track }) => ({ ...structuredClone(src[song].tracks[track]), id: uid('t'), bars: [] }));
  const masterBars: MasterBar[] = [];
  const usedIds = new Set<string>();
  let collisions = 0;
  let droppedNotes = 0;
  let signatureConflicts = 0;
  const tempos = { A: tempoAtBars(a), B: tempoAtBars(b) };
  let currentTempo: number | null = null;

  /** Copie une mesure source dans une mesure du résultat (voix, conversion de cordes, collisions). */
  const write = (dstBar: Bar, srcBar: Bar | undefined, srcTrack: Track, dstTrack: Track): Bar => {
    if (!hasNotes(srcBar)) return dstBar;
    const convert = (v: Voice): Voice => ({
      beats: v.beats.map((x) => {
        const notes: Note[] = [];
        for (const n of x.notes) {
          if (srcTrack.kind === 'drums' || dstTrack.kind === 'drums' || !o.keepPitch) {
            if ((srcTrack.kind === 'drums') !== (dstTrack.kind === 'drums')) {
              droppedNotes++;
              continue;
            }
            if (dstTrack.kind !== 'drums' && n.string > dstTrack.tuning.length) {
              droppedNotes++;
              continue;
            }
            notes.push(structuredClone(n));
          } else {
            const same = srcTrack.tuning[n.string - 1] + srcTrack.capo === dstTrack.tuning[n.string - 1] + dstTrack.capo;
            const m = same ? structuredClone(n) : refret(n, srcTrack, dstTrack);
            if (m) notes.push(m);
            else droppedNotes++;
          }
        }
        const { autoRest: _a, ...rest } = structuredClone(x);
        return { ...rest, id: uid('b'), notes };
      }),
    });
    const voices = srcBar!.voices.filter((v) => v.beats.length).map(convert);
    if (!hasNotes(dstBar)) return { voices: voices.length ? voices : [{ beats: [] }] };
    collisions++;
    if (o.collision === 'keep') return dstBar;
    if (o.collision === 'replace') return { voices };
    // Voix libres suivantes (4 au plus).
    const out = structuredClone(dstBar);
    for (const v of voices) {
      let k = out.voices.findIndex((x) => !x.beats.some((y) => y.notes.length));
      if (k < 0 && out.voices.length < 4) k = out.voices.push({ beats: [] }) - 1;
      if (k < 0) break;
      out.voices[k] = v;
    }
    return out;
  };

  const blocks = o.blocks.filter((x) => x.action !== 'drop');
  let lastPickStart = 0;
  blocks.forEach((blk, bi) => {
    const s = src[blk.song];
    const from = Math.max(0, Math.min(blk.from, s.masterBars.length - 1));
    const to = Math.max(from, Math.min(blk.to, s.masterBars.length - 1));
    const together = blk.action === 'together' && bi > 0;
    const start = together ? lastPickStart + Math.max(0, blk.offset ?? 0) : masterBars.length;
    if (!together) lastPickStart = start;
    for (let i = from; i <= to; i++) {
      const at = start + (i - from);
      if (at >= masterBars.length) {
        const mb = structuredClone(s.masterBars[i]);
        if (mb.id && (blk.song === 'B' || usedIds.has(mb.id))) delete mb.id;
        if (mb.id) usedIds.add(mb.id);
        if (o.stripDirections) delete mb.directions;
        if (i === from && !together) {
          // Tempo du morceau source à cet endroit, s'il change.
          const t = tempos[blk.song][from] ?? s.tempo;
          if (currentTempo === null) currentTempo = t;
          else if (t !== currentTempo) mb.tempo = t;
          if (o.sectionMarkers && !mb.section && bi > 0) mb.section = { marker: '', text: blk.label.replace(/\s*\(.*\)$/, '') };
        }
        if (mb.tempo) currentTempo = mb.tempo;
        masterBars.push(mb);
        tracks.forEach((t) => t.bars.push(createBar()));
      } else if (together) {
        const here = masterBars[at].timeSignature;
        const there = s.masterBars[i].timeSignature;
        if (here[0] !== there[0] || here[1] !== there[1]) signatureConflicts++;
      }
      s.tracks.forEach((t, ti) => {
        const k = slotOf(blk.song, ti);
        if (k < 0) return;
        tracks[k].bars[at] = write(tracks[k].bars[at], t.bars[i], t, tracks[k]);
      });
    }
  });

  if (!masterBars.length) masterBars.push(createMasterBar());
  for (const t of tracks) while (t.bars.length < masterBars.length) t.bars.push(createBar());
  const first = blocks[0];
  const song: Song = {
    ...structuredClone(a),
    tempo: first ? (tempos[first.song][first.from] ?? src[first.song].tempo) : a.tempo,
    masterBars,
    tracks: tracks.length ? tracks : [{ ...structuredClone(a.tracks[0]), id: uid('t'), bars: masterBars.map(() => createBar()) }],
  };
  // Commentaires du morceau ouvert : gardés s'ils retrouvent leur mesure.
  if (song.comments) {
    song.comments = song.comments.filter((c) => masterBars.some((mb) => mb.id === c.barId));
    if (!song.comments.length) delete song.comments;
  }
  return { song, bars: masterBars.length, tracks: song.tracks.length, collisions, droppedNotes, signatureConflicts };
}
