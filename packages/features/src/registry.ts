import { tl } from '@guitar-lab/core';
/**
 * Registre de toutes les features du cahier des charges.
 * C'est la carte du projet : chaque entrée dit où vit le code et où il en est.
 *
 *  - done     : implémenté et utilisable dans l'app ;
 *  - partial  : utilisable mais incomplet (voir `note`) ;
 *  - skeleton : interfaces et emplacement prêts, implémentation à écrire.
 */

export type Priority = 'MVP' | 'V1' | 'V2';
export type Status = 'done' | 'partial' | 'skeleton';

export type Family =
  | 'Édition'
  | 'Notation'
  | 'Audio'
  | 'Apprentissage'
  | 'Import / export'
  | 'Interface'
  | 'Mode scène'
  | 'Collaboration et cloud';

export interface Feature {
  id: string;
  family: Family;
  name: string;
  priority: Priority;
  status: Status;
  /** Fichier ou module où vit (ou vivra) le code. */
  module: string;
  note?: string;
}

const f = (family: Family, priority: Priority, status: Status, id: string, name: string, module: string, note?: string): Feature => ({
  id, family, name, priority, status, module, note,
});

const ED: Family = 'Édition';
const NO: Family = 'Notation';
const AU: Family = 'Audio';
const AP: Family = 'Apprentissage';
const IO: Family = 'Import / export';
const UI: Family = 'Interface';
const SC: Family = 'Mode scène';
const CO: Family = 'Collaboration et cloud';

export const FEATURES: Feature[] = [
  // ------------------------------------------------------------ Édition
  f(ED, 'MVP', 'done', 'linked-views', tl('Vue tablature + partition liées (tablature seule par défaut)'), 'apps/desktop/src/components/ScoreView.tsx'),
  f(ED, 'MVP', 'done', 'keyboard-entry', tl('Saisie au clavier'), 'packages/core/src/editor.ts + keymap.ts'),
  f(ED, 'MVP', 'done', 'mouse-entry', tl('Saisie à la souris (clic sur la corde + sélecteur de frette)'), 'apps/desktop/src/components/FretPicker.tsx'),
  f(ED, 'MVP', 'done', 'rhythms', tl('Durées, points, n-olets'), 'packages/core/src/editor.ts'),
  f(ED, 'MVP', 'done', 'rests', tl('Silences et remplissage automatique'), 'packages/core/src/editor.ts', tl('Pauses multi-mesures : à faire')),
  f(ED, 'MVP', 'done', 'bars', tl('Signature, armure, anacrouse'), 'apps/desktop/src/components/BarDialog.tsx'),
  f(ED, 'MVP', 'done', 'multitrack', tl('Multi-pistes'), 'apps/desktop/src/components/TrackPanel.tsx'),
  f(ED, 'MVP', 'done', 'tunings', tl('Accordages 4 à 10 cordes'), 'packages/core/src/pitch.ts'),
  f(ED, 'MVP', 'done', 'capo-transpose', tl('Capodastre et transposition'), 'packages/core/src/editor.ts'),
  f(ED, 'MVP', 'done', 'clipboard-undo', tl('Copier / coller / annuler illimité'), 'packages/core/src/history.ts'),
  f(ED, 'V1', 'partial', 'midi-input', tl('Saisie MIDI'), 'packages/features/src/input/midi-input.ts', tl('Saisie pas à pas via Web MIDI ; temps réel + quantification à faire')),
  f(ED, 'V1', 'done', 'voices', tl('Voix multiples (1 à 4)'), 'packages/core/src/editor.ts'),
  f(ED, 'V1', 'done', 'repeats', tl('Reprises, 1re/2e fois, D.C., D.S., Coda'), 'apps/desktop/src/components/BarDialog.tsx', tl('Saisie, affichage et lecture des renvois (Segno, Coda, Fine, To Coda, D.C./D.S. al Fine/al Coda)')),
  f(ED, 'V1', 'done', 'sections', tl('Sections et repères navigables'), 'apps/desktop/src/components/SectionsPanel.tsx'),
  f(ED, 'V1', 'partial', 'tempo-automation', tl('Carte de tempo et automations'), 'packages/core/src/model.ts', tl('Changements de tempo par mesure ; accelerando et volume/pan automatisés à faire')),
  f(ED, 'V1', 'done', 'chord-diagrams', tl('Bibliothèque et diagrammes d’accords'), 'packages/core/src/chords.ts', tl('18 types d’accords, doigtés calculés pour tout accordage ; saisie d’un accord en un clic')),
  f(ED, 'MVP', 'done', 'drag-select', tl('Sélection à la souris et duplication de mesures'), 'apps/desktop/src/components/ScoreView.tsx'),
  f(ED, 'V1', 'skeleton', 'lyrics', tl('Paroles synchronisées'), 'packages/features/src/notation-pro/lyrics.ts'),
  f(ED, 'V1', 'partial', 'transposing-instruments', tl('Instruments transpositeurs'), 'packages/core/src/instruments.ts', tl('Préréglages et modèle ; bascule son réel / écrit à faire')),
  f(ED, 'V1', 'skeleton', 'parts', tl('Conducteur et parties séparées'), 'packages/features/src/notation-pro/parts.ts'),
  f(ED, 'V1', 'skeleton', 'lead-sheets', tl('Charts, lead sheets, Nashville'), 'packages/features/src/notation-pro/charts.ts'),
  f(ED, 'V1', 'partial', 'engraving', tl('Gravure pro (SMuFL, espacement)'), 'apps/desktop/src/components/ScoreView.tsx', tl('Police Bravura via alphaTab ; réglages fins à faire')),
  f(ED, 'V1', 'done', 'extended-range', tl('Guitares 7-9 cordes, basses 5-6 cordes'), 'packages/core/src/pitch.ts', tl('Multiscale : affichage seulement à faire')),
  f(ED, 'V2', 'skeleton', 'find-replace', tl('Recherche et remplacement de motifs'), 'packages/features/src/editing/find-replace.ts'),
  f(ED, 'V2', 'partial', 'mic-input', tl('Saisie au micro'), 'packages/features/src/input/transcribe.ts', tl('Une note à la fois, ou accords et arpèges avec le modèle intégré, au micro ou depuis un fichier audio (Outils → Transcrire) ; techniques à faire')),
  f(ED, 'V2', 'skeleton', 'auto-fingering', tl('Doigté automatique'), 'packages/features/src/editing/auto-fingering.ts'),
  f(ED, 'V2', 'skeleton', 'arranging', tl('Arrangement assisté'), 'packages/features/src/editing/arranging.ts'),

  // ------------------------------------------------------------ Notation
  f(NO, 'MVP', 'done', 'legato', tl('Hammer-on, pull-off, tapping'), 'packages/core/src/formats/alphatex.ts'),
  f(NO, 'MVP', 'done', 'slides', tl('Slides (6 types, direction au choix)'), 'apps/desktop/src/components/TechniqueMenu.tsx'),
  f(NO, 'MVP', 'done', 'bends', tl('Bends, release, pre-bend'), 'apps/desktop/src/components/TechniqueMenu.tsx', tl('¼ à 2 tons ; éditeur de courbe libre à faire')),
  f(NO, 'MVP', 'done', 'vibrato', tl('Vibrato léger / large'), 'packages/core/src/formats/alphatex.ts'),
  f(NO, 'MVP', 'done', 'muting', tl('Palm mute, dead note, let ring'), 'packages/core/src/formats/alphatex.ts'),
  f(NO, 'V1', 'done', 'harmonics', tl('Harmoniques (5 types)'), 'packages/core/src/formats/alphatex.ts'),
  f(NO, 'V1', 'partial', 'whammy', tl('Whammy bar'), 'packages/core/src/model.ts', tl('Modèle + rendu ; saisie et éditeur de courbe à faire')),
  f(NO, 'V1', 'partial', 'rhythm-guitar', tl('Coups, rasgueado, tremolo picking'), 'packages/core/src/model.ts', tl('Coups montants/descendants saisis ; brush et tremolo via import')),
  f(NO, 'V1', 'partial', 'ornaments', tl('Notes d’agrément, trilles, mordants'), 'packages/core/src/model.ts', tl('Notes d’agrément seulement')),
  f(NO, 'V1', 'partial', 'dynamics', tl('Nuances, accents, staccato'), 'packages/core/src/model.ts', tl('Accents et staccato saisis ; nuances via import')),
  f(NO, 'V1', 'partial', 'fingering', tl('Doigtés main gauche / droite'), 'packages/core/src/model.ts', tl('Modèle + rendu ; saisie à faire')),
  f(NO, 'V1', 'partial', 'drums', tl('Batterie'), 'packages/features/src/notation-pro/drums.ts', tl('Piste batterie GM ; grille step-sequencer à faire')),
  f(NO, 'V1', 'partial', 'bass-techniques', tl('Slap, pop, notes fantômes'), 'packages/core/src/model.ts'),
  f(NO, 'V2', 'partial', 'annotations', tl('Annotations et textes'), 'packages/core/src/model.ts', tl('Texte de temps seulement')),
  f(NO, 'V2', 'skeleton', 'special-notation', tl('Microtonalité, notation slash'), 'packages/features/src/notation-pro/special.ts'),

  // ------------------------------------------------------------ Audio
  f(AU, 'MVP', 'done', 'midi-playback', tl('Lecture SoundFont avec curseur'), 'apps/desktop/src/audio/player.ts'),
  f(AU, 'MVP', 'done', 'transport', tl('Lecture, pause, boucle, depuis le curseur'), 'apps/desktop/src/components/Transport.tsx'),
  f(AU, 'MVP', 'done', 'mixer', tl('Mixeur volume / pan / solo / mute'), 'apps/desktop/src/components/TrackPanel.tsx'),
  f(AU, 'MVP', 'done', 'metronome', tl('Métronome et décompte'), 'apps/desktop/src/components/Transport.tsx'),
  f(AU, 'V1', 'partial', 'technique-playback', tl('Rendu audio des techniques'), 'apps/desktop/src/audio/player.ts', tl('Assuré par le synthé alphaTab')),
  f(AU, 'V1', 'partial', 'realistic-sounds', tl('Banque de sons échantillonnés'), 'apps/desktop/src/audio/player.ts', tl('banque SONiVOX seule (aucune banque tierce dont la provenance est incertaine) ; banques haut de gamme à faire')),
  f(AU, 'V1', 'partial', 'amp-sim', tl('Amplis et effets'), 'apps/desktop/vite/glReverb.js', tl('Ampli par piste (Clean, Crunch, Lead, Métal + gain), réverbération par piste (5 salles) ; pédales et égaliseur réglable à faire')),
  f(AU, 'V1', 'skeleton', 'humanize', tl('Humanisation'), 'packages/features/src/audio/humanize.ts'),
  f(AU, 'V1', 'skeleton', 'low-latency', tl('Audio basse latence ASIO / CoreAudio'), 'apps/desktop/src-tauri/src/audio/mod.rs'),
  f(AU, 'V1', 'skeleton', 'vst-host', tl('Plugins VST3 / AU'), 'apps/desktop/src-tauri/src/plugins.rs'),
  f(AU, 'V1', 'skeleton', 'midi-out', tl('Sortie MIDI externe'), 'packages/features/src/daw/midi-out.ts'),
  f(AU, 'V1', 'skeleton', 'daw-sync', tl('Synchro DAW (MIDI Clock, MTC, Link)'), 'packages/features/src/daw/sync.ts'),
  f(AU, 'V1', 'skeleton', 'backing-track', tl('Piste audio de référence'), 'packages/features/src/audio/backing-track.ts'),
  f(AU, 'V1', 'partial', 'audio-export', tl('Export WAV / MP3 / FLAC et stems'), 'apps/desktop/src/audio/audioExport.ts', tl('WAV et MP3 du mixage (volumes, amplis, réverbération par piste) ; FLAC et pistes séparées à faire')),
  f(AU, 'V1', 'done', 'midi-export', tl('Export MIDI multipiste'), 'packages/core/src/formats/midi.ts', tl('Keyswitches pour banques pro à faire')),
  f(AU, 'V2', 'skeleton', 'daw-plugin', tl('Guitar Lab comme plugin dans le DAW'), 'packages/features/src/daw/plugin.ts'),
  f(AU, 'V2', 'skeleton', 'recording', tl('Enregistrement audio'), 'packages/features/src/audio/recording.ts'),

  // ------------------------------------------------------------ Apprentissage
  f(AP, 'MVP', 'done', 'speed', tl('Ralentir le tempo (25-200 %)'), 'apps/desktop/src/components/Transport.tsx'),
  f(AP, 'MVP', 'done', 'ab-loop', tl('Boucle A-B avec accélération progressive'), 'apps/desktop/src/audio/player.ts'),
  f(AP, 'MVP', 'done', 'fretboard', tl('Manche virtuel'), 'apps/desktop/src/components/Fretboard.tsx'),
  f(AP, 'V1', 'skeleton', 'piano', tl('Clavier virtuel'), 'packages/features/src/practice/piano.ts'),
  f(AP, 'V1', 'partial', 'scrolling', tl('Défilement adaptatif'), 'apps/desktop/src/components/ScoreView.tsx', tl('Page et horizontal ; prompteur à faire')),
  f(AP, 'V1', 'done', 'tuner', tl('Accordeur chromatique'), 'packages/features/src/practice/tuner.ts'),
  f(AP, 'V1', 'skeleton', 'theory', tl('Gammes, modes, arpèges sur le manche'), 'packages/features/src/practice/theory.ts'),
  f(AP, 'V1', 'done', 'play-along', tl('Jouer avec (mute de sa piste)'), 'apps/desktop/src/components/TrackPanel.tsx'),
  f(AP, 'V2', 'skeleton', 'play-detection', tl('Détection de jeu au micro'), 'packages/features/src/practice/play-detection.ts'),
  f(AP, 'V2', 'skeleton', 'practice-stats', tl('Statistiques de pratique'), 'packages/features/src/practice/stats.ts'),
  f(AP, 'V2', 'skeleton', 'exercise-generator', tl('Générateur d’exercices'), 'packages/features/src/practice/exercises.ts'),
  f(AP, 'V2', 'partial', 'ai-transcription', tl('Transcription audio par IA'), 'packages/features/src/input/transcribe.ts', tl('Mélodies note par note (sans IA) et accords/arpèges (modèle Basic Pitch local) ; morceaux complets et séparation des instruments à faire')),
  f(AP, 'V2', 'skeleton', 'stem-separation', tl('Séparation de pistes par IA'), 'packages/features/src/ai/separation.ts'),

  // ------------------------------------------------------------ Import / export
  f(IO, 'MVP', 'done', 'native-format', tl('Format natif ouvert (.glab)'), 'packages/core/src/formats/native.ts'),
  f(IO, 'MVP', 'done', 'gp-import-legacy', tl('Import GP 3-5'), 'packages/alphatab-bridge/src/index.ts'),
  f(IO, 'V1', 'done', 'gp-modern', tl('Import / export GP6-8'), 'packages/alphatab-bridge/src/index.ts'),
  f(IO, 'V1', 'partial', 'musicxml', tl('MusicXML'), 'packages/features/src/io/musicxml.ts', tl('Import OK (alphaTab) ; export à faire')),
  f(IO, 'MVP', 'done', 'midi-io', 'MIDI', 'packages/core/src/formats/midiImport.ts', tl('Import (pistes, accords sur les cordes, triolets, tempo, signatures) et export')),
  f(IO, 'MVP', 'done', 'pdf', tl('Impression / PDF'), 'apps/desktop/src/components/ScoreView.tsx'),
  f(IO, 'V1', 'skeleton', 'image-export', tl('Export PNG / SVG'), 'packages/features/src/io/image.ts'),
  f(IO, 'V1', 'done', 'ascii-tab', tl('Tablature ASCII'), 'packages/core/src/formats/ascii.ts'),
  f(IO, 'V2', 'skeleton', 'powertab-tuxguitar', tl('Import PowerTab / TuxGuitar'), 'packages/features/src/io/legacy-formats.ts'),
  f(IO, 'V2', 'skeleton', 'musescore', tl('Import MuseScore'), 'packages/features/src/io/legacy-formats.ts'),
  f(IO, 'V2', 'skeleton', 'omr', tl('Reconnaissance de partition (photo / PDF)'), 'packages/features/src/ai/omr.ts'),
  f(IO, 'V1', 'partial', 'layout', tl('Mise en page et impression'), 'apps/desktop/src/components/ScoreView.tsx', tl('Zoom, mise en page alphaTab ; marges et sauts de page à faire')),

  // ------------------------------------------------------------ Interface
  f(UI, 'MVP', 'done', 'themes', tl('Thèmes clair / sombre / scène'), 'apps/desktop/src/styles.css'),
  f(UI, 'MVP', 'done', 'custom-shortcuts', tl('Raccourcis configurables + préréglage classique'), 'apps/desktop/src/components/ShortcutsDialog.tsx'),
  f(UI, 'V1', 'done', 'command-palette', tl('Palette de commandes (Ctrl+K)'), 'apps/desktop/src/components/CommandPalette.tsx'),
  f(UI, 'MVP', 'done', 'zoom-layout', tl('Zoom et modes d’affichage'), 'apps/desktop/src/components/ScoreView.tsx'),
  f(UI, 'V1', 'skeleton', 'touch', tl('Interface tactile (tablette)'), 'packages/features/src/ui/touch.ts'),
  f(UI, 'V1', 'partial', 'foot-pedal', tl('Pédalier Bluetooth'), 'apps/desktop/src/app/keyboard.ts', tl('Les pédaliers envoyant PageUp/PageDown/Espace sont pris en charge')),
  f(UI, 'V1', 'partial', 'accessibility', tl('Accessibilité'), 'apps/desktop/src', tl('Tout est faisable au clavier ; audit lecteur d’écran à faire')),
  f(UI, 'V1', 'skeleton', 'i18n', tl('Multilingue'), 'packages/features/src/ui/i18n.ts'),

  // ------------------------------------------------------------ Mode scène
  f(SC, 'V1', 'skeleton', 'setlists', tl('Setlists'), 'packages/features/src/stage/setlist.ts'),
  f(SC, 'V1', 'partial', 'stage-display', tl('Affichage scène'), 'apps/desktop/src/styles.css', tl('Thème scène ; défilement calé au tempo à faire')),
  f(SC, 'V1', 'skeleton', 'click-cues', tl('Click et cues'), 'packages/features/src/stage/click-cues.ts'),
  f(SC, 'V2', 'skeleton', 'program-change', tl('MIDI Program Change automatique'), 'packages/features/src/stage/program-change.ts'),
  f(SC, 'V1', 'partial', 'offline', tl('Fonctionnement hors ligne garanti'), 'apps/desktop', tl('Tout est local ; mode « concert » sans notifications à faire')),
  f(SC, 'V2', 'skeleton', 'band-sync', tl('Synchro du groupe'), 'packages/features/src/stage/band-sync.ts'),

  // ------------------------------------------------------------ Collaboration et cloud
  f(CO, 'MVP', 'done', 'autosave', tl('Sauvegarde automatique'), 'apps/desktop/src/app/autosave.ts'),
  f(CO, 'V1', 'skeleton', 'cloud-sync', tl('Synchronisation cloud'), 'packages/features/src/cloud/sync.ts'),
  f(CO, 'V1', 'partial', 'versions', tl('Historique de versions'), 'apps/desktop/src/app/library.ts', tl('Sur l’appareil : à chaque enregistrement et toutes les 5 min, versions nommées, restauration ; synchronisation cloud à faire')),
  f(CO, 'V1', 'partial', 'share-link', tl('Partage par lien'), 'apps/desktop/src/components/ShareDialog.tsx', tl('Partager : fichier avec commentaires, MP3, tablature texte ; lien en ligne à faire (serveur)')),
  f(CO, 'V2', 'partial', 'realtime-collab', tl('Co-édition temps réel'), 'packages/collab/src/sync.ts', tl('Fichier → Co-rédaction : synchronisation par mesure (Yjs) via un serveur libre à héberger ; curseurs sur la partition, historique commun et compte à faire')),
  f(CO, 'V2', 'partial', 'comments', tl('Commentaires ancrés'), 'apps/desktop/src/components/CommentsPanel.tsx', tl('Sur les mesures, avec réponses ; dans le fichier, fusion d’une copie reçue ; en direct à faire')),
  f(CO, 'V1', 'partial', 'library', tl('Bibliothèque personnelle'), 'apps/desktop/src/app/library.ts', tl('Mes morceaux sur l’appareil : récents, recherche, favoris ; synchronisation cloud à faire')),
  f(CO, 'V2', 'skeleton', 'community', tl('Communauté'), 'packages/features/src/cloud/community.ts'),
  f(CO, 'V2', 'skeleton', 'embed', tl('Widget intégrable'), 'packages/features/src/cloud/embed.ts'),
  f(CO, 'V2', 'skeleton', 'scripting', tl('API de scripts et plugins'), 'packages/features/src/plugins/scripting.ts'),
];

export function featureStats(features: Feature[] = FEATURES) {
  const by = (p?: Priority) => {
    const list = p ? features.filter((x) => x.priority === p) : features;
    return {
      total: list.length,
      done: list.filter((x) => x.status === 'done').length,
      partial: list.filter((x) => x.status === 'partial').length,
      skeleton: list.filter((x) => x.status === 'skeleton').length,
    };
  };
  return { all: by(), MVP: by('MVP'), V1: by('V1'), V2: by('V2') };
}
