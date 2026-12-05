/**
 * Réverbération par piste.
 *
 * Le calcul se fait dans le synthétiseur d'alphaTab (vite/glReverb.js, injecté au build), là où
 * le son de chaque piste est encore séparé. Ici on prépare son réglage :
 * - la salle (taille, durée, pré-délai…) et la quantité générale, réglées en bas de l'écran ;
 * - la part de chaque piste (curseur « Réverb » du panneau Pistes), par canal MIDI.
 * Le réglage est envoyé au worker du synthétiseur (lecture) et joint à chaque export audio.
 */
import type * as alphaTab from '@coderline/alphatab';
import type { ReverbType, Song } from '@guitar-lab/core';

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
}

/** Part de réverbération d'une piste (1 = toute la réverbération réglée en bas). */
export const trackReverb = (t: { reverb?: number }) => t.reverb ?? 1;

/**
 * Réglage pour un morceau. Les canaux de chaque piste viennent de la partition d'alphaTab
 * (une piste a un canal principal et un canal secondaire).
 */
export function reverbConfig(amount: number, type: ReverbType, song: Song, score: alphaTab.model.Score | null): SynthReverbConfig | null {
  if (!score) return null;
  const p = REVERB_PRESETS[type];
  const channels: Record<number, number> = {};
  song.tracks.forEach((t, i) => {
    const pi = score.tracks[i]?.playbackInfo;
    if (!pi) return;
    const a = Math.max(0, Math.min(1, amount * trackReverb(t)));
    if (a <= 0) return;
    channels[pi.primaryChannel] = a;
    channels[pi.secondaryChannel] = a;
  });
  const key = `${type}|${Object.entries(channels).map(([c, a]) => `${c}:${a.toFixed(3)}`).join(',')}`;
  return { key, ...p, channels };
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
