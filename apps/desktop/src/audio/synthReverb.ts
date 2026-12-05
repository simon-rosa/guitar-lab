/**
 * Ampli et réverbération par piste.
 *
 * Le calcul se fait dans le synthétiseur d'alphaTab (vite/glReverb.js, injecté au build), là où
 * le son de chaque piste est encore séparé. Ici on prépare son réglage :
 * - la salle (taille, durée, pré-délai…) et la quantité générale, réglées en bas de l'écran ;
 * - la part de chaque piste (curseur « Réverb » du panneau Pistes), par canal MIDI.
 * Le réglage est envoyé au worker du synthétiseur (lecture) et joint à chaque export audio.
 */
import type * as alphaTab from '@coderline/alphatab';
import type { AmpType, ReverbType, Song } from '@guitar-lab/core';

export const DEFAULT_REVERB = 0.25;

/**
 * Caractère de chaque taille de réverbération.
 * - seconds : temps pour que l'écho perde 60 dB (RT60) ;
 * - predelay : silence avant l'arrivée de la réverbération (sépare la note de son écho) ;
 * - brightness : aigus conservés dans la queue (0 sombre … 1 brillant) ;
 * - early : premières réflexions (murs proches) bien audibles ;
 * - size : taille de la salle (longueur des échos) ;
 * - energy : énergie de l'écho d'une impulsion (à 44,1 kHz), mesurée sur la réverbération
 *   des versions précédentes (convolueur du navigateur) pour garder le même équilibre ;
 * - wet : niveau de la réverbération pour un même réglage du curseur.
 */
export const REVERB_PRESETS: Record<ReverbType, { seconds: number; predelay: number; brightness: number; early: number; size: number; energy: number; wet: number }> = {
  room: { seconds: 0.9, predelay: 0.006, brightness: 0.45, early: 0.5, size: 0.55, energy: 0.0694, wet: 0.8 },
  studio: { seconds: 1.6, predelay: 0.012, brightness: 0.55, early: 0.35, size: 0.75, energy: 0.1615, wet: 0.85 },
  hall: { seconds: 2.2, predelay: 0.012, brightness: 0.55, early: 0.25, size: 1, energy: 0.2439, wet: 0.9 },
  // Grande réverbération brillante des ballades de la fin des années 80 (« Don't Cry ») :
  // longue, ample, pré-délai marqué pour que chaque note reste nette avant de s'épanouir.
  ballad: { seconds: 4.2, predelay: 0.045, brightness: 0.8, early: 0.3, size: 1.3, energy: 0.5763, wet: 1.15 },
  cathedral: { seconds: 6.5, predelay: 0.06, brightness: 0.6, early: 0.2, size: 1.6, energy: 0.9347, wet: 1.1 },
};

/** Durée de l'écho (RT60 + pré-délai, en secondes) d'une taille de réverbération. */
export function reverbSeconds(type: ReverbType): number {
  return REVERB_PRESETS[type].seconds + REVERB_PRESETS[type].predelay;
}

/**
 * Amplis (voir GlAmp dans glReverb.js), réglés à l'oreille et égalisés en volume (`level`) :
 * - hp, midF/midQ/midDb, preLp : égaliseur du préampli (ce qui entre dans la saturation) ;
 * - drive, bias : gain de saturation et asymétrie (harmoniques paires, son « lampe ») ;
 * - bass, mid (midPostF), treble : tone stack après la saturation ;
 * - presence, cabLp : baffle (présence vers 2,3 kHz, chute des aigus) ;
 * - gate : seuil du noise gate (souffle et queues de notes coupés proprement à fort gain) ;
 * - level, comp : volume de sortie, et sa compensation quand on tourne le bouton de gain
 *   (mesurées sur la guitare électrique : le volume reste à ±2 dB d'un bout à l'autre).
 */
export const AMP_PRESETS: Record<Exclude<AmpType, 'off'>, { hp: number; midF: number; midQ: number; midDb: number; preLp: number; drive: number; bias: number; bass: number; mid: number; midPostF: number; treble: number; presence: number; cabLp: number; gate: number; level: number; comp: number }> = {
  clean: { hp: 70, midF: 800, midQ: 0.7, midDb: 0, preLp: 12000, drive: 1.3, bias: 0.04, bass: 1, mid: 0, midPostF: 600, treble: 2, presence: 1, cabLp: 7500, gate: 0, level: 0.82, comp: -0.75 },
  crunch: { hp: 90, midF: 900, midQ: 0.8, midDb: 3, preLp: 8000, drive: 7, bias: 0.12, bass: 1, mid: 1, midPostF: 700, treble: 1, presence: 2, cabLp: 5500, gate: 0.0008, level: 0.149, comp: -0.6 },
  lead: { hp: 110, midF: 750, midQ: 0.9, midDb: 6, preLp: 7000, drive: 22, bias: 0.15, bass: 0, mid: 2, midPostF: 800, treble: 0, presence: 2, cabLp: 5000, gate: 0.001, level: 0.0787, comp: -0.3 },
  metal: { hp: 140, midF: 1000, midQ: 1, midDb: 4, preLp: 7500, drive: 55, bias: 0.08, bass: 3, mid: -6, midPostF: 650, treble: 2, presence: 3, cabLp: 5200, gate: 0.0015, level: 0.0946, comp: -0.25 },
};

/** Réglage d'ampli d'une piste pour le synthétiseur (`null` : sans ampli). */
export function ampParams(t: { amp?: AmpType; ampGain?: number }) {
  if (!t.amp || t.amp === 'off') return null;
  const p = AMP_PRESETS[t.amp];
  const g = Math.max(0, Math.min(1, t.ampGain ?? 0.5));
  // Gain de 0 à 1 : saturation ×0,35 à ×2,8 autour du réglage de l'ampli ; volume compensé.
  const f = Math.pow(2, (g - 0.5) * 3);
  return { ...p, key: `${t.amp}|${g.toFixed(2)}`, drive: p.drive * f, level: p.level * Math.pow(f, p.comp) };
}

/** Réglage lu par le synthétiseur (voir glReverb.js). */
export interface SynthReverbConfig {
  key: string;
  seconds: number;
  predelay: number;
  brightness: number;
  early: number;
  size: number;
  energy: number;
  wet: number;
  /** Quantité de réverbération (0..1) par canal MIDI. */
  channels: Record<number, number>;
  /** Ampli par canal MIDI. */
  amps: Record<number, ReturnType<typeof ampParams>>;
}

/** Part de réverbération d'une piste (1 = toute la réverbération réglée en bas). */
export const trackReverb = (t: { reverb?: number }) => t.reverb ?? 1;

/**
 * Réglage pour un morceau. Les canaux de chaque piste viennent de la partition d'alphaTab
 * (une piste a un canal principal et un canal secondaire).
 */
export function reverbConfig(amount: number, type: ReverbType, song: Song, score: alphaTab.model.Score | null, withReverb = true): SynthReverbConfig | null {
  if (!score) return null;
  const p = REVERB_PRESETS[type];
  const channels: Record<number, number> = {};
  const amps: SynthReverbConfig['amps'] = {};
  song.tracks.forEach((t, i) => {
    const pi = score.tracks[i]?.playbackInfo;
    if (!pi) return;
    const amp = t.kind === 'drums' ? null : ampParams(t);
    if (amp) {
      amps[pi.primaryChannel] = amp;
      amps[pi.secondaryChannel] = amp;
    }
    const a = withReverb ? Math.max(0, Math.min(1, amount * trackReverb(t))) : 0;
    if (a <= 0) return;
    channels[pi.primaryChannel] = a;
    channels[pi.secondaryChannel] = a;
  });
  const key = `${type}|${Object.entries(channels).map(([c, a]) => `${c}:${a.toFixed(3)}`).join(',')}|${Object.entries(amps).map(([c, a]) => `${c}:${a?.key}`).join(',')}`;
  return { key, ...p, channels, amps };
}

type Holder = { __glReverbConfig?: SynthReverbConfig | null; __glExportReverbConfig?: SynthReverbConfig | null };
const g = globalThis as Holder;

let lastSent = '';

/** Envoie le réglage au synthétiseur de lecture (worker, ou page si pas de worker). */
export function sendReverb(api: alphaTab.AlphaTabApi | null, cfg: SynthReverbConfig | null, force = false) {
  const key = cfg?.key ?? 'none';
  g.__glReverbConfig = cfg;
  if (!force && key === lastSent) return;
  lastSent = key;
  const p = api?.player as unknown as { instance?: { worker?: Worker }; worker?: Worker } | undefined;
  const worker = p?.instance?.worker ?? p?.worker;
  try {
    worker?.postMessage({ cmd: 'alphaSynth.glReverb', value: cfg });
  } catch (e) {
    console.warn('Réverbération : envoi au synthétiseur impossible', e);
  }
}

/** Réglage joint au prochain export audio (`null` : sans réverbération). */
export function setExportReverb(cfg: SynthReverbConfig | null | undefined) {
  if (cfg === undefined) delete g.__glExportReverbConfig;
  else g.__glExportReverbConfig = cfg;
}
