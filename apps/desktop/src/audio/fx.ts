/**
 * Effets de sortie de la lecture : réverbération et léger compresseur.
 *
 * alphaTab relie sa source sonore directement à la sortie de la carte son.
 * On intercepte cette liaison (une seule fois, au chargement) pour faire passer
 * le son par notre chaîne : entrée → compresseur → (sec + réverbération) → sortie.
 *
 * Deux mesures de niveau (avant et après les effets) permettent de vérifier
 * pendant la lecture que le son passe vraiment ; si les effets bloquent le son
 * sur un navigateur, `bypassEffects()` les retire sans interrompre la lecture.
 */
import type { ReverbType } from '@guitar-lab/core';

interface Chain {
  ctx: BaseAudioContext;
  input: GainNode;
  comp: DynamicsCompressorNode;
  conv: ConvolverNode;
  dry: GainNode;
  wet: GainNode;
  type: ReverbType;
  inMeter: AnalyserNode;
  outMeter: AnalyserNode;
  bypassed: boolean;
}

const chains = new Map<BaseAudioContext, Chain>();
export const DEFAULT_REVERB = 0.25;
let reverbAmount = DEFAULT_REVERB;
let reverbType: ReverbType = 'hall';
let bypass = false;
const nativeConnect = AudioNode.prototype.connect;
/** Liaison d'origine, sans notre interception. */
const link = (from: AudioNode, to: AudioNode) => (nativeConnect as (d: AudioNode) => AudioNode).call(from, to);

/**
 * Caractère de chaque taille de réverbération.
 * - seconds : temps pour que l'écho perde 60 dB (RT60) ;
 * - predelay : silence avant l'arrivée de la réverbération (sépare la note de son écho) ;
 * - brightness : aigus conservés au début de la queue (0 sombre … 1 brillant) ;
 * - early : premières réflexions (murs proches) bien audibles ;
 * - wet : niveau de la réverbération pour un même réglage du curseur.
 */
const PRESETS: Record<ReverbType, { seconds: number; predelay: number; brightness: number; early: number; wet: number }> = {
  room: { seconds: 0.9, predelay: 0.006, brightness: 0.45, early: 0.5, wet: 0.8 },
  studio: { seconds: 1.6, predelay: 0.012, brightness: 0.55, early: 0.35, wet: 0.85 },
  hall: { seconds: 2.2, predelay: 0.012, brightness: 0.55, early: 0.25, wet: 0.9 },
  // Grande réverbération brillante des ballades de la fin des années 80 (« Don't Cry ») :
  // longue, ample, pré-délai marqué pour que chaque note reste nette avant de s'épanouir.
  ballad: { seconds: 4.2, predelay: 0.045, brightness: 0.8, early: 0.3, wet: 1.15 },
  cathedral: { seconds: 6.5, predelay: 0.06, brightness: 0.6, early: 0.2, wet: 1.1 },
};

/** Durée de l'écho (RT60, en secondes) d'une taille de réverbération. */
export function reverbSeconds(type: ReverbType): number {
  return PRESETS[type].seconds + PRESETS[type].predelay;
}

/** Réponses impulsionnelles déjà calculées, par contexte audio et par taille. */
const irCache = new WeakMap<BaseAudioContext, Map<ReverbType, AudioBuffer>>();

/** Réponse impulsionnelle synthétique stéréo : premières réflexions + queue qui décroît et s'assombrit. */
function impulse(ctx: BaseAudioContext, type: ReverbType): AudioBuffer {
  let byType = irCache.get(ctx);
  if (!byType) irCache.set(ctx, (byType = new Map()));
  const cached = byType.get(type);
  if (cached) return cached;
  const p = PRESETS[type];
  const rate = ctx.sampleRate;
  const pre = Math.floor(rate * p.predelay);
  const len = pre + Math.floor(rate * p.seconds);
  const buf = ctx.createBuffer(2, len, rate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);
    // Queue : bruit décorrélé gauche/droite, décroissance exponentielle (‑60 dB à RT60),
    // filtrée de plus en plus (les aigus meurent plus vite que les graves, comme dans une vraie salle).
    let lp = 0;
    for (let i = pre; i < len; i++) {
      const t = (i - pre) / rate;
      const env = Math.exp((-6.91 * t) / p.seconds);
      const cutoff = Math.max(0.04, p.brightness * Math.exp((-2.2 * t) / p.seconds));
      lp += (Math.random() * 2 - 1 - lp) * cutoff;
      // Montée douce (10 ms) : pas de clic à l'arrivée de la queue.
      const fadeIn = Math.min(1, t / 0.01);
      data[i] = lp * env * fadeIn;
    }
    // Premières réflexions : quelques échos nets dans les 80 ms, différents à gauche et à droite.
    for (let k = 0; k < 10; k++) {
      const at = pre + Math.floor(rate * (0.004 + Math.random() * 0.075));
      if (at < len) data[at] += (Math.random() < 0.5 ? -1 : 1) * p.early * (1 - k / 12);
    }
  }
  // Énergie normalisée : changer de taille ne change pas brutalement le volume.
  let energy = 0;
  for (let ch = 0; ch < 2; ch++) for (const v of buf.getChannelData(ch)) energy += v * v;
  const norm = 1 / Math.sqrt(Math.max(1e-9, energy / 2) / (rate * 0.35));
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < d.length; i++) d[i] *= norm * 0.306; // même énergie que la réverbération d’origine
  }
  byType.set(type, buf);
  return buf;
}

function meter(ctx: BaseAudioContext): AnalyserNode {
  const a = ctx.createAnalyser();
  a.fftSize = 2048;
  return a;
}

/** Compresseur + réverbération entre `input` et `out` (aussi utilisé pour l'export audio). */
export function buildEffects(ctx: BaseAudioContext, amount: number, type: ReverbType = reverbType) {
  const input = ctx.createGain();
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14;
  comp.knee.value = 10;
  comp.ratio.value = 2.5;
  comp.attack.value = 0.01;
  comp.release.value = 0.2;
  const dry = ctx.createGain();
  const wet = ctx.createGain();
  const out = ctx.createGain();
  const conv = ctx.createConvolver();
  conv.buffer = impulse(ctx, type);
  link(input, comp);
  link(comp, dry);
  link(comp, conv);
  link(conv, wet);
  link(dry, out);
  link(wet, out);
  dry.gain.value = 1 - amount * 0.3;
  wet.gain.value = amount * PRESETS[type].wet;
  return { input, out, dry, wet, comp, conv };
}

/** Chaîne d'effets du contexte audio, ou `null` si elle ne peut pas être construite. */
function chainFor(ctx: BaseAudioContext): Chain | null {
  const existing = chains.get(ctx);
  if (existing) return existing;
  try {
    const { input, out, dry, wet, comp, conv } = buildEffects(ctx, reverbAmount, reverbType);
    const inMeter = meter(ctx);
    const outMeter = meter(ctx);
    link(input, inMeter);
    link(out, outMeter);
    link(out, ctx.destination);
    const c: Chain = { ctx, input, comp, conv, dry, wet, type: reverbType, inMeter, outMeter, bypassed: false };
    chains.set(ctx, c);
    apply(c);
    if (bypass) bypassChain(c);
    return c;
  } catch (e) {
    console.warn('Effets audio indisponibles, sortie directe.', e);
    return null;
  }
}

function apply(c: Chain) {
  // Nouvelle taille de salle : nouveau convolueur (sa réponse ne se remplace pas à chaud).
  if (c.type !== reverbType && !c.bypassed) {
    try {
      const conv = c.ctx.createConvolver();
      conv.buffer = impulse(c.ctx, reverbType);
      link(c.comp, conv);
      link(conv, c.wet);
      c.conv.disconnect();
      try {
        c.comp.disconnect(c.conv);
      } catch {
        /* déjà déconnecté */
      }
      c.conv = conv;
      c.type = reverbType;
    } catch (e) {
      console.warn('Changement de réverbération impossible', e);
    }
  }
  // Le signal sec baisse un peu quand la réverbération monte, pour garder le même volume.
  c.dry.gain.value = 1 - reverbAmount * 0.3;
  c.wet.gain.value = reverbAmount * PRESETS[c.type].wet;
}

/** Relie l'entrée directement à la sortie : plus d'effets, le son passe tel quel. */
function bypassChain(c: Chain) {
  if (c.bypassed) return;
  c.bypassed = true;
  try {
    c.input.disconnect();
  } catch {
    /* déjà déconnectée */
  }
  link(c.input, c.inMeter);
  link(c.input, c.outMeter);
  link(c.input, c.ctx.destination);
}

let installed = false;

/** Installe l'interception (idempotent). */
export function installOutputEffects() {
  if (installed || typeof AudioNode === 'undefined') return;
  installed = true;
  AudioNode.prototype.connect = function (this: AudioNode, dest: AudioNode | AudioParam, ...rest: number[]) {
    if (dest instanceof AudioDestinationNode) {
      const chain = chainFor(this.context);
      if (chain) return (nativeConnect as (d: AudioNode, ...r: number[]) => AudioNode).call(this, chain.input, ...rest);
    }
    return (nativeConnect as (d: AudioNode | AudioParam, ...r: number[]) => AudioNode).call(this, dest, ...rest);
  } as typeof AudioNode.prototype.connect;
}

/** Réverbération de 0 (aucune) à 1, et taille de salle. */
export function setReverb(amount: number, type: ReverbType = reverbType) {
  reverbAmount = Math.max(0, Math.min(1, amount));
  reverbType = type;
  chains.forEach(apply);
}

/** Taille de réverbération en cours. */
export function currentReverbType(): ReverbType {
  return reverbType;
}

/** Retire les effets (réverbération, compresseur) pour toute la session. */
export function bypassEffects() {
  bypass = true;
  chains.forEach(bypassChain);
}

/** Réglage de réverbération en cours (0 à 1). */
export function currentReverb(): number {
  return reverbAmount;
}

export function effectsBypassed(): boolean {
  return bypass;
}

function peak(a: AnalyserNode): number {
  const buf = new Float32Array(a.fftSize);
  a.getFloatTimeDomainData(buf);
  let m = 0;
  for (const v of buf) {
    if (Number.isNaN(v)) return Number.NaN;
    m = Math.max(m, Math.abs(v));
  }
  return m;
}

/** Niveau crête actuel avant (`input`) et après (`output`) les effets ; NaN si le signal est corrompu. */
export function outputLevels(): { input: number; output: number } | null {
  let input = 0;
  let output = 0;
  let any = false;
  chains.forEach((c) => {
    if (c.ctx.state === 'closed') return;
    any = true;
    const i = peak(c.inMeter);
    const o = peak(c.outMeter);
    input = Number.isNaN(i) || Number.isNaN(input) ? Number.NaN : Math.max(input, i);
    output = Number.isNaN(o) || Number.isNaN(output) ? Number.NaN : Math.max(output, o);
  });
  return any ? { input, output } : null;
}

/** Hauteur (Hz) d'un signal par autocorrélation, entre 70 et 1000 Hz ; 0 si trop faible. */
function pitchOf(a: AnalyserNode): number {
  const b = new Float32Array(a.fftSize);
  a.getFloatTimeDomainData(b);
  let m = 0;
  for (const v of b) m = Math.max(m, Math.abs(v));
  if (!(m > 0.003)) return 0;
  const sr = a.context.sampleRate;
  const lo = Math.floor(sr / 1000);
  const hi = Math.min(b.length - 1, Math.floor(sr / 70));
  let best = 0;
  let bk = 0;
  for (let k = lo; k < hi; k++) {
    let c = 0;
    for (let i = 0; i + k < b.length; i++) c += b[i] * b[i + k];
    if (c > best) {
      best = c;
      bk = k;
    }
  }
  return bk ? Math.round(sr / bk) : 0;
}

/** Mesure instantanée pour le diagnostic : niveaux avant / après effets et hauteur entendue. */
export function measureOutput(): { input: number; output: number; pitch: number; contexts: number } {
  const lv = outputLevels();
  let pitch = 0;
  chains.forEach((c) => {
    if (c.ctx.state !== 'closed' && !pitch) pitch = pitchOf(c.inMeter);
  });
  return { input: lv?.input ?? 0, output: lv?.output ?? 0, pitch, contexts: chains.size };
}

/** États des contextes audio connus (pour le rapport). */
export function audioContextsInfo(): string[] {
  const out: string[] = [];
  chains.forEach((c) => {
    const ctx = c.ctx as AudioContext;
    out.push(`${ctx.state}, ${ctx.sampleRate} Hz${'baseLatency' in ctx ? `, latence ${Math.round((ctx.baseLatency ?? 0) * 1000)} ms` : ''}${c.bypassed ? ', effets contournés' : ''}`);
  });
  return out;
}

/**
 * Diagnostic : état de la chaîne d'effets, sans le synthétiseur.
 * 1. niveaux au repos (un NaN ici veut dire que la chaîne était déjà bloquée) ;
 * 2. un son pur (440 Hz) injecté à l'entrée des effets : arrive-t-il à la sortie ?
 */
export async function probeEffects(): Promise<{ idleIn: number; idleOut: number; tone: number; contexts: number } | null> {
  const c = [...chains.values()].find((x) => x.ctx.state === 'running') ?? [...chains.values()].find((x) => x.ctx.state !== 'closed');
  if (!c) return null;
  // Au repos, le lecteur met la sortie en veille : les mesures gardent la dernière image du son.
  const idleIn = peak(c.inMeter);
  const idleOut = peak(c.outMeter);
  const ctx = c.ctx as AudioContext;
  const wasSuspended = ctx.state === 'suspended';
  if (wasSuspended) await ctx.resume();
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.frequency.value = 440;
  g.gain.value = 0.05;
  link(osc, g);
  link(g, c.input);
  osc.start();
  let tone = 0;
  const t0 = performance.now();
  while (performance.now() - t0 < 400) {
    await new Promise((r) => setTimeout(r, 50));
    const o = peak(c.outMeter);
    tone = Number.isNaN(o) || Number.isNaN(tone) ? Number.NaN : Math.max(tone, o);
  }
  osc.stop();
  g.disconnect();
  if (wasSuspended) await ctx.suspend();
  return { idleIn, idleOut, tone, contexts: chains.size };
}

