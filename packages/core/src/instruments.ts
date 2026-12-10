import type { InstrumentKind } from './model';
import { tl } from './i18n';

/** Les 128 programmes General MIDI (noms courts, en anglais comme le standard). */
export const GM_PROGRAMS = [
  'Acoustic Grand Piano', 'Bright Acoustic Piano', 'Electric Grand Piano', 'Honky-tonk Piano', 'Electric Piano 1', 'Electric Piano 2', 'Harpsichord', 'Clavinet',
  'Celesta', 'Glockenspiel', 'Music Box', 'Vibraphone', 'Marimba', 'Xylophone', 'Tubular Bells', 'Dulcimer',
  'Drawbar Organ', 'Percussive Organ', 'Rock Organ', 'Church Organ', 'Reed Organ', 'Accordion', 'Harmonica', 'Tango Accordion',
  'Acoustic Guitar (nylon)', 'Acoustic Guitar (steel)', 'Electric Guitar (jazz)', 'Electric Guitar (clean)', 'Electric Guitar (muted)', 'Overdriven Guitar', 'Distortion Guitar', 'Guitar Harmonics',
  'Acoustic Bass', 'Electric Bass (finger)', 'Electric Bass (pick)', 'Fretless Bass', 'Slap Bass 1', 'Slap Bass 2', 'Synth Bass 1', 'Synth Bass 2',
  'Violin', 'Viola', 'Cello', 'Contrabass', 'Tremolo Strings', 'Pizzicato Strings', 'Orchestral Harp', 'Timpani',
  'String Ensemble 1', 'String Ensemble 2', 'Synth Strings 1', 'Synth Strings 2', 'Choir Aahs', 'Voice Oohs', 'Synth Choir', 'Orchestra Hit',
  'Trumpet', 'Trombone', 'Tuba', 'Muted Trumpet', 'French Horn', 'Brass Section', 'Synth Brass 1', 'Synth Brass 2',
  'Soprano Sax', 'Alto Sax', 'Tenor Sax', 'Baritone Sax', 'Oboe', 'English Horn', 'Bassoon', 'Clarinet',
  'Piccolo', 'Flute', 'Recorder', 'Pan Flute', 'Blown Bottle', 'Shakuhachi', 'Whistle', 'Ocarina',
  'Lead 1 (square)', 'Lead 2 (sawtooth)', 'Lead 3 (calliope)', 'Lead 4 (chiff)', 'Lead 5 (charang)', 'Lead 6 (voice)', 'Lead 7 (fifths)', 'Lead 8 (bass + lead)',
  'Pad 1 (new age)', 'Pad 2 (warm)', 'Pad 3 (polysynth)', 'Pad 4 (choir)', 'Pad 5 (bowed)', 'Pad 6 (metallic)', 'Pad 7 (halo)', 'Pad 8 (sweep)',
  'FX 1 (rain)', 'FX 2 (soundtrack)', 'FX 3 (crystal)', 'FX 4 (atmosphere)', 'FX 5 (brightness)', 'FX 6 (goblins)', 'FX 7 (echoes)', 'FX 8 (sci-fi)',
  'Sitar', 'Banjo', 'Shamisen', 'Koto', 'Kalimba', 'Bagpipe', 'Fiddle', 'Shanai',
  'Tinkle Bell', 'Agogo', 'Steel Drums', 'Woodblock', 'Taiko Drum', 'Melodic Tom', 'Synth Drum', 'Reverse Cymbal',
  'Guitar Fret Noise', 'Breath Noise', 'Seashore', 'Bird Tweet', 'Telephone Ring', 'Helicopter', 'Applause', 'Gunshot',
] as const;

export interface InstrumentPreset {
  id: string;
  name: string;
  kind: InstrumentKind;
  program: number;
  tuningId: string;
  /** Transposition d'écriture (instruments transpositeurs), en demi-tons. */
  displayTranspose?: number;
}

export const INSTRUMENT_PRESETS: InstrumentPreset[] = [
  { id: 'eg-clean', name: tl('Guitare électrique (clean)'), kind: 'guitar', program: 27, tuningId: 'standard' },
  { id: 'eg-drive', name: tl('Guitare électrique (saturée)'), kind: 'guitar', program: 29, tuningId: 'standard' },
  { id: 'eg-dist', name: tl('Guitare électrique (distorsion)'), kind: 'guitar', program: 30, tuningId: 'standard' },
  { id: 'ag-steel', name: tl('Guitare folk (acier)'), kind: 'guitar', program: 25, tuningId: 'standard' },
  { id: 'ag-nylon', name: tl('Guitare classique (nylon)'), kind: 'guitar', program: 24, tuningId: 'standard' },
  { id: 'eg-7', name: tl('Guitare 7 cordes'), kind: 'guitar', program: 30, tuningId: '7-standard' },
  { id: 'eg-8', name: tl('Guitare 8 cordes'), kind: 'guitar', program: 30, tuningId: '8-standard' },
  { id: 'bass-finger', name: tl('Basse (doigts)'), kind: 'bass', program: 33, tuningId: 'bass-4' },
  { id: 'bass-pick', name: tl('Basse (médiator)'), kind: 'bass', program: 34, tuningId: 'bass-4' },
  { id: 'bass-5', name: tl('Basse 5 cordes'), kind: 'bass', program: 33, tuningId: 'bass-5' },
  { id: 'bass-slap', name: tl('Basse slap'), kind: 'bass', program: 36, tuningId: 'bass-4' },
  { id: 'drums', name: tl('Batterie'), kind: 'drums', program: 0, tuningId: 'standard' },
  { id: 'synth-lead', name: tl('Synthé lead'), kind: 'synth', program: 81, tuningId: 'standard' },
  { id: 'synth-pad', name: tl('Synthé nappe (pad)'), kind: 'synth', program: 89, tuningId: 'standard' },
  { id: 'synth-bass', name: tl('Basse synthé'), kind: 'bass', program: 38, tuningId: 'bass-4' },
  { id: 'piano', name: tl('Piano'), kind: 'keys', program: 0, tuningId: 'standard' },
  { id: 'voice', name: tl('Voix'), kind: 'voice', program: 53, tuningId: 'standard' },
  { id: 'strings', name: tl('Cordes (ensemble)'), kind: 'strings', program: 48, tuningId: 'standard' },
  { id: 'trumpet', name: tl('Trompette en Si♭'), kind: 'brass', program: 56, tuningId: 'standard', displayTranspose: 2 },
  { id: 'alto-sax', name: tl('Saxophone alto en Mi♭'), kind: 'brass', program: 65, tuningId: 'standard', displayTranspose: 9 },
  { id: 'tenor-sax', name: tl('Saxophone ténor en Si♭'), kind: 'brass', program: 66, tuningId: 'standard', displayTranspose: 14 },
  { id: 'ukulele', name: tl('Ukulélé'), kind: 'guitar', program: 24, tuningId: 'ukulele', displayTranspose: 0 },
];

/** Couleurs de pistes par défaut (cycle). */
/** Couleurs des pistes : distinctes entre elles, lisibles sur le palissandre comme sur la porcelaine. */
export const TRACK_COLORS = ['#5fb3d9', '#e0886b', '#9bc46a', '#b48ad8', '#e3c25a', '#d9719b', '#6fcfb0', '#a3958f'];

export function instrumentKindFromProgram(program: number, isPercussion: boolean): InstrumentKind {
  if (isPercussion) return 'drums';
  if (program >= 24 && program <= 31) return 'guitar';
  if (program >= 32 && program <= 39) return 'bass';
  if (program <= 23) return 'keys';
  if (program >= 80 && program <= 103) return 'synth';
  if (program >= 40 && program <= 51) return 'strings';
  if (program >= 52 && program <= 54) return 'voice';
  if (program >= 56 && program <= 71) return 'brass';
  return 'other';
}

/** Sons proposés par type d'instrument (programme General MIDI joué par la banque réaliste). */
export interface InstrumentTone {
  program: number;
  name: string;
  hint: string;
}

export const GUITAR_TONES: InstrumentTone[] = [
  { program: 27, name: tl('Électrique clean'), hint: tl('Son clair, sans saturation') },
  { program: 26, name: tl('Électrique jazz'), hint: tl('Clair, rond et doux') },
  { program: 29, name: tl('Crunch / overdrive'), hint: tl('Légèrement saturé, rock') },
  { program: 30, name: tl('Distorsion / métal'), hint: tl('Très saturé, riffs et power chords') },
  { program: 28, name: tl('Électrique étouffée'), hint: tl('Palm mute permanent, funk') },
  { program: 25, name: tl('Folk (cordes acier)'), hint: tl('Acoustique brillante') },
  { program: 24, name: tl('Classique (nylon)'), hint: tl('Acoustique douce') },
  { program: 31, name: tl('Harmoniques'), hint: tl('Effets d’harmoniques') },
];

export const BASS_TONES: InstrumentTone[] = [
  { program: 33, name: tl('Basse aux doigts'), hint: tl('Son rond') },
  { program: 34, name: tl('Basse au médiator'), hint: tl('Attaque marquée, rock') },
  { program: 35, name: tl('Fretless'), hint: tl('Sans frettes, chantante') },
  { program: 36, name: tl('Slap'), hint: tl('Funk, percussive') },
  { program: 32, name: tl('Contrebasse'), hint: tl('Acoustique, jazz') },
  { program: 38, name: tl('Synthé basse'), hint: tl('Électronique') },
];

export const SYNTH_TONES: InstrumentTone[] = [
  { program: 81, name: tl('Lead dents de scie'), hint: tl('Lead brillant et mordant (saw)') },
  { program: 80, name: tl('Lead carré'), hint: tl('Lead creux, rétro (square)') },
  { program: 87, name: tl('Basse + lead'), hint: tl('Lead épais doublé à l’octave') },
  { program: 86, name: tl('Lead quintes'), hint: tl('Dents de scie en quintes') },
  { program: 84, name: tl('Lead saturé'), hint: tl('Lead distordu (charang)') },
  { program: 90, name: tl('Polysynth'), hint: tl('Accords synthé, stabs') },
  { program: 89, name: tl('Nappe chaude'), hint: tl('Pad doux et large') },
  { program: 95, name: tl('Nappe balayée'), hint: tl('Pad avec filtre qui s’ouvre (sweep)') },
  { program: 94, name: tl('Nappe halo'), hint: tl('Pad aérien') },
  { program: 93, name: tl('Nappe métallique'), hint: tl('Pad brillant, métallique') },
  { program: 88, name: tl('Nappe fantasia'), hint: tl('Pad cristallin') },
  { program: 92, name: tl('Verre frotté'), hint: tl('Pad glacé') },
  { program: 99, name: tl('Atmosphère'), hint: tl('Ambiance') },
  { program: 100, name: tl('Brillance'), hint: tl('Ambiance lumineuse') },
  { program: 102, name: tl('Gouttes en écho'), hint: tl('Effet, échos') },
  { program: 103, name: tl('Étoiles'), hint: tl('Effet scintillant') },
  { program: 38, name: tl('Basse synthé 1'), hint: tl('Basse électronique ronde') },
  { program: 39, name: tl('Basse synthé 2'), hint: tl('Basse électronique plus dure') },
  { program: 62, name: tl('Cuivres synthé'), hint: tl('Stabs de cuivres synthé') },
  { program: 50, name: tl('Cordes synthé'), hint: tl('Nappe de cordes synthétiques') },
];

export const KEYS_TONES: InstrumentTone[] = [
  { program: 0, name: tl('Piano'), hint: tl('Piano à queue') },
  { program: 4, name: tl('Piano électrique'), hint: tl('Rhodes, son doux') },
  { program: 5, name: tl('Piano FM'), hint: tl('Piano électrique années 80') },
  { program: 16, name: tl('Orgue'), hint: tl('Orgue à roues phoniques') },
  { program: 17, name: tl('Orgue percussif'), hint: tl('Orgue avec attaque') },
  { program: 18, name: tl('Orgue rock'), hint: tl('Orgue saturé') },
];

/** Un seul kit de batterie : la banque MuseScore n'en propose pas d'autre. */
export const DRUM_KITS: InstrumentTone[] = [{ program: 0, name: tl('Standard'), hint: tl('Batterie acoustique') }];

export function tonesFor(kind: InstrumentKind): InstrumentTone[] {
  switch (kind) {
    case 'guitar':
      return GUITAR_TONES;
    case 'bass':
      return [...BASS_TONES, { program: 39, name: tl('Synthé basse 2'), hint: tl('Électronique, plus dure') }];
    case 'synth':
      return SYNTH_TONES;
    case 'keys':
      return [...KEYS_TONES, ...SYNTH_TONES];
    case 'drums':
      return DRUM_KITS;
    default:
      return [];
  }
}
