import { tl } from './i18n';
/**
 * Modèle de données de Guitar Lab.
 *
 * Hiérarchie : Song → Track → Bar → Voice → Beat → Note (+ effets).
 * Les propriétés communes à toutes les pistes pour une mesure donnée
 * (signature, armure, tempo, reprises, sections) vivent dans `MasterBar`.
 *
 * Conventions :
 *  - les cordes sont numérotées comme en tablature : 1 = corde la plus aiguë ;
 *  - `tuning` liste les hauteurs MIDI à vide de la corde 1 à la corde N ;
 *  - une note jouée = MIDI(tuning[string-1]) + capo + fret.
 */

export const FORMAT_VERSION = 1;

/** Valeur rythmique : 1 = ronde, 2 = blanche, 4 = noire … 64 = quadruple croche. */
export type Duration = 1 | 2 | 4 | 8 | 16 | 32 | 64;
export const DURATIONS: Duration[] = [1, 2, 4, 8, 16, 32, 64];

/** n-olets supportés : nombre de notes jouées « dans le temps » de 2 (ou 4 / 8). */
export type Tuplet = 3 | 5 | 6 | 7 | 9 | 10 | 11 | 12;

export type SlideType =
  | 'shift' // slide entre deux notes, seconde note rejouée
  | 'legato' // slide lié, seconde note non rejouée
  | 'in-below'
  | 'in-above'
  | 'out-down'
  | 'out-up';

export type HarmonicType = 'natural' | 'artificial' | 'pinch' | 'tap' | 'semi';
export type VibratoType = 'slight' | 'wide';
export type BendType = 'bend' | 'release' | 'bend-release' | 'pre-bend' | 'pre-bend-release';
export type Dynamic = 'ppp' | 'pp' | 'p' | 'mp' | 'mf' | 'f' | 'ff' | 'fff';
export type PickStroke = 'up' | 'down';
export type Finger = 'p' | 'i' | 'm' | 'a' | 'c' | 'T' | '1' | '2' | '3' | '4';

export interface Bend {
  type: BendType;
  /** Amplitude en demi-tons (0.5 = ¼ de ton, 1 = ½ ton, 2 = 1 ton, 3 = 1½ ton). */
  semitones: number;
}

export interface NoteEffects {
  hammerPull?: boolean;
  slide?: SlideType;
  bend?: Bend;
  vibrato?: VibratoType;
  dead?: boolean;
  palmMute?: boolean;
  letRing?: boolean;
  harmonic?: HarmonicType;
  ghost?: boolean;
  accent?: 'normal' | 'heavy';
  staccato?: boolean;
  /** Tapping main droite. */
  tap?: boolean;
  /** Note fantôme slap/pop (basse). */
  slap?: boolean;
  pop?: boolean;
  leftFinger?: Finger;
  rightFinger?: Finger;
}

export interface Note {
  /** 1 = corde la plus aiguë. */
  string: number;
  fret: number;
  /** Liaison de prolongation depuis la note précédente sur la même corde. */
  tie?: boolean;
  effects: NoteEffects;
}

export interface BeatEffects {
  pickStroke?: PickStroke;
  /** Arpège / rasgueado. */
  brush?: 'up' | 'down' | 'arpeggio-up' | 'arpeggio-down';
  tremoloPicking?: 8 | 16 | 32;
  whammy?: { type: 'dive' | 'dip' | 'hold'; semitones: number };
  graceNote?: 'before' | 'on-beat';
  dynamic?: Dynamic;
  crescendo?: 'crescendo' | 'decrescendo';
  text?: string;
  /** Nom d'un accord défini dans `Track.chords`. */
  chord?: string;
  lyrics?: string[];
  fadeIn?: boolean;
}

export interface Beat {
  id: string;
  duration: Duration;
  dots: 0 | 1 | 2;
  tuplet?: Tuplet;
  /** Un temps sans note est un silence. */
  notes: Note[];
  effects: BeatEffects;
  /**
   * Silence ajouté automatiquement pour compléter la mesure : il se recalcule à chaque
   * modification et devient une vraie note dès qu'on écrit dessus.
   */
  autoRest?: boolean;
}

export interface Voice {
  beats: Beat[];
}

export interface Bar {
  /** Jusqu'à 4 voix ; la voix 0 est toujours présente. */
  voices: Voice[];
}

export interface Repeat {
  start?: boolean;
  /** Nombre total de passages si la mesure ferme une reprise. */
  endCount?: number;
  /** Numéros de passage (1re fois, 2e fois…) pour les fins alternatives. */
  alternateEndings?: number[];
}

/**
 * Repères et renvois de structure.
 * Repères (cibles) : segno, coda, fine. Renvois (sauts, joués en fin de mesure) :
 * D.C., D.S. et leurs variantes « al Fine » / « al Coda », et « To Coda »
 * (saut vers la coda lors du second passage).
 */
/** Tailles de réverbération proposées. */
export type ReverbType = 'room' | 'studio' | 'hall' | 'ballad' | 'cathedral';

export const REVERB_TYPES: Array<{ id: ReverbType; label: string; hint: string }> = [
  { id: 'room', label: tl('Pièce'), hint: tl('Courte (≈ 0,9 s), son proche et sec') },
  { id: 'studio', label: tl('Studio'), hint: tl('Moyenne (≈ 1,6 s), discrète') },
  { id: 'hall', label: tl('Salle'), hint: tl('Ample (≈ 2,2 s), réglage d’origine') },
  { id: 'ballad', label: tl('Grande salle — ballade 80s'), hint: tl('Très ample (≈ 4 s), brillante, avec pré-délai : solos et arpèges type « Don’t Cry »') },
  { id: 'cathedral', label: tl('Cathédrale'), hint: tl('Immense (≈ 6,5 s), pour les nappes et ambiances') },
];

/** Simulation d'ampli d'une piste ('off' : le son de l'instrument tel quel). */
export type AmpType = 'off' | 'clean' | 'crunch' | 'lead' | 'metal';

export const AMP_TYPES: Array<{ id: AmpType; label: string; hint: string }> = [
  { id: 'off', label: tl('Sans ampli'), hint: tl('Le son de l’instrument tel quel') },
  { id: 'clean', label: tl('Clean'), hint: tl('Son clair et rond, à peine chaud quand on attaque fort') },
  { id: 'crunch', label: tl('Crunch'), hint: tl('Rock classique : légèrement saturé, réagit à la force de jeu') },
  { id: 'lead', label: tl('Lead'), hint: tl('Solo : saturation chaude et chantante, médiums en avant, long sustain') },
  { id: 'metal', label: tl('Métal'), hint: tl('Très saturé et serré, médiums creusés, graves précis') },
];

/** Programmes déjà saturés : avec un ampli, on repart d'un son clair. */
export const DISTORTED_PROGRAMS = [29, 30, 31];

export type Direction =
  | 'segno' | 'coda' | 'fine'
  | 'da-capo' | 'da-capo-al-fine' | 'da-capo-al-coda'
  | 'dal-segno' | 'dal-segno-al-fine' | 'dal-segno-al-coda'
  | 'to-coda';

export const DIRECTION_LABELS: Record<Direction, string> = {
  segno: 'Segno 𝄋',
  coda: 'Coda 𝄌',
  fine: 'Fine',
  'da-capo': 'D.C.',
  'da-capo-al-fine': 'D.C. al Fine',
  'da-capo-al-coda': 'D.C. al Coda',
  'dal-segno': 'D.S.',
  'dal-segno-al-fine': 'D.S. al Fine',
  'dal-segno-al-coda': 'D.S. al Coda',
  'to-coda': 'To Coda',
};

export interface MasterBar {
  timeSignature: [number, number];
  /** Armure : -7 (7 bémols) … +7 (7 dièses). */
  keySignature: number;
  keyMode?: 'major' | 'minor';
  /** Changement de tempo au début de la mesure (BPM). */
  tempo?: number;
  repeat?: Repeat;
  section?: { marker: string; text: string };
  directions?: Direction[];
  tripletFeel?: 'none' | 'eighth' | 'sixteenth';
  /** Anacrouse : la mesure peut être incomplète sans avertissement. */
  anacrusis?: boolean;
  /** Identifiant stable (donné quand un commentaire s'y accroche) : suit la mesure si on la déplace. */
  id?: string;
}

/** Réponse dans la discussion d'un commentaire. */
export interface CommentReply {
  author: string;
  text: string;
  /** Date (ms depuis 1970). */
  at: number;
}

/** Commentaire accroché à une mesure (« ici on ralentit ? »), enregistré dans le fichier. */
export interface SongComment {
  id: string;
  /** `MasterBar.id` de la mesure commentée. */
  barId: string;
  /** Piste concernée (facultatif : le commentaire vaut pour toute la mesure sinon). */
  trackId?: string;
  author: string;
  text: string;
  at: number;
  resolved?: boolean;
  replies?: CommentReply[];
}

export type InstrumentKind = 'guitar' | 'bass' | 'drums' | 'keys' | 'synth' | 'voice' | 'strings' | 'brass' | 'other';

export interface ChordDiagram {
  name: string;
  /** Frette par corde (1 = aiguë), -1 = corde non jouée. */
  frets: number[];
  firstFret: number;
  barre?: { fret: number; fromString: number; toString: number };
}

export interface Track {
  id: string;
  name: string;
  shortName?: string;
  color: string;
  kind: InstrumentKind;
  /** Programme General MIDI (0-127). */
  program: number;
  /** Canal MIDI 1-16 (10 = batterie). */
  channel: number;
  /** Hauteurs MIDI à vide, corde 1 (aiguë) → corde N (grave). */
  tuning: number[];
  tuningName?: string;
  capo: number;
  /** Transposition d'affichage pour les instruments transpositeurs (demi-tons). */
  displayTranspose: number;
  volume: number; // 0..1
  pan: number; // -1..1
  /** Part de la réverbération du morceau envoyée par cette piste (0..1, 1 par défaut). */
  reverb?: number;
  /** Simulation d'ampli ('off' par défaut). */
  amp?: AmpType;
  /** Gain (saturation) de l'ampli, 0..1 (0,5 par défaut). */
  ampGain?: number;
  mute: boolean;
  solo: boolean;
  showTablature: boolean;
  showStandard: boolean;
  chords: ChordDiagram[];
  bars: Bar[];
}

export interface SongMeta {
  title: string;
  subtitle?: string;
  artist: string;
  album?: string;
  words?: string;
  music?: string;
  /** Transcripteur. */
  tab?: string;
  copyright?: string;
  notes?: string;
}

export interface Song {
  formatVersion: number;
  meta: SongMeta;
  /** Tempo initial (BPM). */
  tempo: number;
  /** Réverbération générale de la lecture, 0 (aucune) à 1. Absente : valeur par défaut. */
  reverb?: number;
  /** Type (taille) de réverbération. Absent : « salle ». */
  reverbType?: ReverbType;
  masterBars: MasterBar[];
  tracks: Track[];
  /** Commentaires sur les mesures (voyagent avec le fichier .glab). */
  comments?: SongComment[];
}
