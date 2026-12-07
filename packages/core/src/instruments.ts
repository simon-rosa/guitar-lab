import type { InstrumentKind } from './model';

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
  { id: 'eg-clean', name: 'Guitare électrique (clean)', kind: 'guitar', program: 27, tuningId: 'standard' },
  { id: 'eg-drive', name: 'Guitare électrique (saturée)', kind: 'guitar', program: 29, tuningId: 'standard' },
  { id: 'eg-dist', name: 'Guitare électrique (distorsion)', kind: 'guitar', program: 30, tuningId: 'standard' },
  { id: 'ag-steel', name: 'Guitare folk (acier)', kind: 'guitar', program: 25, tuningId: 'standard' },
  { id: 'ag-nylon', name: 'Guitare classique (nylon)', kind: 'guitar', program: 24, tuningId: 'standard' },
  { id: 'eg-7', name: 'Guitare 7 cordes', kind: 'guitar', program: 30, tuningId: '7-standard' },
  { id: 'eg-8', name: 'Guitare 8 cordes', kind: 'guitar', program: 30, tuningId: '8-standard' },
  { id: 'bass-finger', name: 'Basse (doigts)', kind: 'bass', program: 33, tuningId: 'bass-4' },
  { id: 'bass-pick', name: 'Basse (médiator)', kind: 'bass', program: 34, tuningId: 'bass-4' },
  { id: 'bass-5', name: 'Basse 5 cordes', kind: 'bass', program: 33, tuningId: 'bass-5' },
  { id: 'bass-slap', name: 'Basse slap', kind: 'bass', program: 36, tuningId: 'bass-4' },
  { id: 'drums', name: 'Batterie', kind: 'drums', program: 0, tuningId: 'standard' },
  { id: 'drums-808', name: 'Batterie électronique (808/909)', kind: 'drums', program: 25, tuningId: 'standard' },
  { id: 'synth-lead', name: 'Synthé lead', kind: 'synth', program: 81, tuningId: 'standard' },
  { id: 'synth-pad', name: 'Synthé nappe (pad)', kind: 'synth', program: 89, tuningId: 'standard' },
  { id: 'synth-bass', name: 'Basse synthé', kind: 'bass', program: 38, tuningId: 'bass-4' },
  { id: 'piano', name: 'Piano', kind: 'keys', program: 0, tuningId: 'standard' },
  { id: 'voice', name: 'Voix', kind: 'voice', program: 53, tuningId: 'standard' },
  { id: 'strings', name: 'Cordes (ensemble)', kind: 'strings', program: 48, tuningId: 'standard' },
  { id: 'trumpet', name: 'Trompette en Si♭', kind: 'brass', program: 56, tuningId: 'standard', displayTranspose: 2 },
  { id: 'alto-sax', name: 'Saxophone alto en Mi♭', kind: 'brass', program: 65, tuningId: 'standard', displayTranspose: 9 },
  { id: 'tenor-sax', name: 'Saxophone ténor en Si♭', kind: 'brass', program: 66, tuningId: 'standard', displayTranspose: 14 },
  { id: 'ukulele', name: 'Ukulélé', kind: 'guitar', program: 24, tuningId: 'ukulele', displayTranspose: 0 },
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
  { program: 27, name: 'Électrique clean', hint: 'Son clair, sans saturation' },
  { program: 26, name: 'Électrique jazz', hint: 'Clair, rond et doux' },
  { program: 29, name: 'Crunch / overdrive', hint: 'Légèrement saturé, rock' },
  { program: 30, name: 'Distorsion / métal', hint: 'Très saturé, riffs et power chords' },
  { program: 28, name: 'Électrique étouffée', hint: 'Palm mute permanent, funk' },
  { program: 25, name: 'Folk (cordes acier)', hint: 'Acoustique brillante' },
  { program: 24, name: 'Classique (nylon)', hint: 'Acoustique douce' },
  { program: 31, name: 'Harmoniques', hint: 'Effets d’harmoniques' },
];

export const BASS_TONES: InstrumentTone[] = [
  { program: 33, name: 'Basse aux doigts', hint: 'Son rond' },
  { program: 34, name: 'Basse au médiator', hint: 'Attaque marquée, rock' },
  { program: 35, name: 'Fretless', hint: 'Sans frettes, chantante' },
  { program: 36, name: 'Slap', hint: 'Funk, percussive' },
  { program: 32, name: 'Contrebasse', hint: 'Acoustique, jazz' },
  { program: 38, name: 'Synthé basse', hint: 'Électronique' },
];

export const SYNTH_TONES: InstrumentTone[] = [
  { program: 81, name: 'Lead dents de scie', hint: 'Lead brillant et mordant (saw)' },
  { program: 80, name: 'Lead carré', hint: 'Lead creux, rétro (square)' },
  { program: 87, name: 'Basse + lead', hint: 'Lead épais doublé à l’octave' },
  { program: 86, name: 'Lead quintes', hint: 'Dents de scie en quintes' },
  { program: 84, name: 'Lead saturé', hint: 'Lead distordu (charang)' },
  { program: 90, name: 'Polysynth', hint: 'Accords synthé, stabs' },
  { program: 89, name: 'Nappe chaude', hint: 'Pad doux et large' },
  { program: 95, name: 'Nappe balayée', hint: 'Pad avec filtre qui s’ouvre (sweep)' },
  { program: 94, name: 'Nappe halo', hint: 'Pad aérien' },
  { program: 93, name: 'Nappe métallique', hint: 'Pad brillant, métallique' },
  { program: 88, name: 'Nappe fantasia', hint: 'Pad cristallin' },
  { program: 92, name: 'Verre frotté', hint: 'Pad glacé' },
  { program: 99, name: 'Atmosphère', hint: 'Ambiance' },
  { program: 100, name: 'Brillance', hint: 'Ambiance lumineuse' },
  { program: 102, name: 'Gouttes en écho', hint: 'Effet, échos' },
  { program: 103, name: 'Étoiles', hint: 'Effet scintillant' },
  { program: 38, name: 'Basse synthé 1', hint: 'Basse électronique ronde' },
  { program: 39, name: 'Basse synthé 2', hint: 'Basse électronique plus dure' },
  { program: 62, name: 'Cuivres synthé', hint: 'Stabs de cuivres synthé' },
  { program: 50, name: 'Cordes synthé', hint: 'Nappe de cordes synthétiques' },
];

export const KEYS_TONES: InstrumentTone[] = [
  { program: 0, name: 'Piano', hint: 'Piano à queue' },
  { program: 4, name: 'Piano électrique', hint: 'Rhodes, son doux' },
  { program: 5, name: 'Piano FM', hint: 'Piano électrique années 80' },
  { program: 16, name: 'Orgue', hint: 'Orgue à roues phoniques' },
  { program: 17, name: 'Orgue percussif', hint: 'Orgue avec attaque' },
  { program: 18, name: 'Orgue rock', hint: 'Orgue saturé' },
];

/** Kits de batterie (programme du canal 10, banque 128 de GeneralUser GS). */
export const DRUM_KITS: InstrumentTone[] = [
  { program: 0, name: 'Standard', hint: 'Batterie acoustique' },
  { program: 8, name: 'Room', hint: 'Acoustique, plus de pièce' },
  { program: 16, name: 'Power', hint: 'Rock, grosse caisse et caisse claire puissantes' },
  { program: 24, name: 'Électronique', hint: 'Batterie électronique années 80' },
  { program: 25, name: '808 / 909', hint: 'Boîtes à rythmes TR-808 et TR-909 (techno, hip-hop)' },
  { program: 26, name: 'Dance', hint: 'Électronique, dance' },
  { program: 32, name: 'Jazz', hint: 'Acoustique légère' },
  { program: 40, name: 'Balais', hint: 'Caisse claire aux balais (jazz)' },
];

export function tonesFor(kind: InstrumentKind): InstrumentTone[] {
  switch (kind) {
    case 'guitar':
      return GUITAR_TONES;
    case 'bass':
      return [...BASS_TONES, { program: 39, name: 'Synthé basse 2', hint: 'Électronique, plus dure' }];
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
