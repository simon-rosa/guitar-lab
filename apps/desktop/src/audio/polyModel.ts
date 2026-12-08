/**
 * Détection de plusieurs notes à la fois avec le modèle Basic Pitch (Spotify, Apache-2.0).
 * Le modèle (≈ 0,9 Mo, public/models/basic-pitch) tourne dans l'application, sans envoi de données.
 * TensorFlow.js et le modèle ne sont chargés qu'au premier usage.
 */
import { chordTranscription as ch, transcription as tr } from '@guitar-lab/features';

const MODEL_RATE = 22050;
/** Tessiture d'une guitare : Mi grave (≈ 82 Hz) à la 24e case de la corde aiguë (≈ 1319 Hz), avec un peu de marge. */
const MIN_HZ = 70;
const MAX_HZ = 1500;
const FRAMES_PER_SECOND = MODEL_RATE / 256;

let modelPromise: Promise<unknown> | null = null;

async function loadModel() {
  if (!modelPromise) {
    modelPromise = (async () => {
      const tf = await import('@tensorflow/tfjs');
      for (const backend of ['webgl', 'cpu']) {
        try {
          if (await tf.setBackend(backend)) break;
        } catch { /* backend indisponible : on essaie le suivant */ }
      }
      await tf.ready();
      return tf.loadGraphModel(`${import.meta.env.BASE_URL}models/basic-pitch/model.json`);
    })();
    modelPromise.catch(() => { modelPromise = null; });
  }
  return modelPromise;
}

/** Notes simultanées de l'enregistrement, avec la probabilité d'attaque de chacune. */
export async function detectPolyphonic(samples: Float32Array, sampleRate: number, onProgress?: (p: number) => void): Promise<ch.RawPolyNote[]> {
  const [{ BasicPitch, outputToNotesPoly, noteFramesToTime }, model] = await Promise.all([import('@spotify/basic-pitch'), loadModel()]);
  const audio = tr.resample(samples, sampleRate, MODEL_RATE);
  const frames: number[][] = [];
  const onsets: number[][] = [];
  const bp = new BasicPitch(model as never);
  await bp.evaluateModel(
    audio,
    (f: number[][], o: number[][]) => {
      for (const r of f) frames.push(r);
      for (const r of o) onsets.push(r);
    },
    (p: number) => onProgress?.(p),
  );
  const found = noteFramesToTime(outputToNotesPoly(frames, onsets, 0.5, 0.3, 5, true, MAX_HZ, MIN_HZ, true));
  const onsetAt = (midi: number, t: number) => {
    const k = midi - 21;
    const f = Math.round(t * FRAMES_PER_SECOND);
    let best = 0;
    for (let i = Math.max(0, f - 3); i <= Math.min(onsets.length - 1, f + 3); i++) best = Math.max(best, onsets[i]?.[k] ?? 0);
    return best;
  };
  return found.map((n) => ({
    start: n.startTimeSeconds,
    end: n.startTimeSeconds + n.durationSeconds,
    midi: n.pitchMidi,
    amp: n.amplitude,
    onset: onsetAt(n.pitchMidi, n.startTimeSeconds),
  }));
}
