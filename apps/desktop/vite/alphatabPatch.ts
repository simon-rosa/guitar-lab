/**
 * Modifications d'alphaTab au moment du build (et du serveur de dev) :
 * ampli et réverbération par piste dans le synthétiseur (voir glReverb.js).
 *
 * Chaque remplacement vérifie que le texte d'origine est bien présent : si une mise à jour
 * d'alphaTab change ce code, le build échoue au lieu de produire une version sans réverbération.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';

const here = dirname(fileURLToPath(import.meta.url));

interface Replacement {
  what: string;
  from: string;
  to: string;
}

const REPLACEMENTS: Replacement[] = [
  {
    // Une mesure jouée plus longue que sa signature (5 temps écrits en 4/4) : seul le premier
    // clic est accentué, sinon le 5e temps sonnerait comme un nouveau premier temps.
    what: 'métronome des mesures plus longues que leur signature',
    from: `			this._handler.addMetronome(currentTick + clickTick, beatIndex % masterBar.timeSignatureNumerator, beatLength);`,
    to: `			this._handler.addMetronome(currentTick + clickTick, masterBar.__glStretched ? (beatIndex === 0 ? 0 : 1) : beatIndex % masterBar.timeSignatureNumerator, beatLength);`,
  },
  {
    what: 'rendu des notes avec envoi vers la réverbération',
    from: `		for (const voice of this._voices) if (voice.playingPreset !== -1) {
			const channel = voice.playingChannel;
			const isChannelMuted = this._mutedChannels.has(channel) || anySolo && channel !== this._metronomeChannel && !this._soloChannels.has(channel);
			if (!buffer) voice.kill();
			else voice.render(this, buffer, bufferPos, sampleCount, isChannelMuted);
		}
		return processedEvents;`,
    to: `		const __glr = buffer ? __glReverbFor(this) : null;
		if (__glr) __glr.begin(buffer.length, bufferPos, sampleCount);
		else if (!buffer && this.__glReverb) this.__glReverb.reset();
		for (const voice of this._voices) if (voice.playingPreset !== -1) {
			const channel = voice.playingChannel;
			const isChannelMuted = this._mutedChannels.has(channel) || anySolo && channel !== this._metronomeChannel && !this._soloChannels.has(channel);
			if (!buffer) voice.kill();
			else {
				const __gla = __glr && __glr.cfg.channels ? __glr.cfg.channels[channel] || 0 : 0;
				if (__glr && __glr.cfg.amps && __glr.cfg.amps[channel]) __glr.renderVoiceAmp(voice, this, bufferPos, sampleCount, isChannelMuted, channel);
				else if (__gla > 0) __glr.renderVoice(voice, this, buffer, bufferPos, sampleCount, isChannelMuted, __gla);
				else voice.render(this, buffer, bufferPos, sampleCount, isChannelMuted);
			}
		}
		if (__glr) __glr.finish(buffer, bufferPos, sampleCount);
		return processedEvents;`,
  },
  {
    what: 'réglage de la réverbération envoyé au worker',
    from: `			case "alphaSynth.destroy":
				this._player.destroy();`,
    to: `			case "alphaSynth.glReverb":
				globalThis.__glReverbConfig = data.value;
				break;
			case "alphaSynth.destroy":
				this._player.destroy();`,
  },
  {
    what: "réglage de la réverbération propre à l'export",
    from: `					exporter = this._player.exportAudio(data.options, AlphaSynthWebWorker._readMidi(data.midi), data.syncPoints, data.transpositionPitches);`,
    to: `					exporter = this._player.exportAudio(data.options, AlphaSynthWebWorker._readMidi(data.midi), data.syncPoints, data.transpositionPitches);
					if (exporter && exporter._synth && "glReverb" in data) exporter._synth.__glReverbConfig = data.glReverb;`,
  },
  {
    what: "queue de réverbération à la fin de l'export",
    from: `	render(milliseconds) {
		if (this._sequencer.isFinished) return;`,
    to: `	render(milliseconds) {
		if (this._sequencer.isFinished) {
			// Fin du morceau : on laisse l'écho de la réverbération s'éteindre.
			const __glr = this._synth.__glReverb;
			if (this.__glTail === undefined) this.__glTail = __glr && __glr.cfg ? Math.ceil(__glr.tailFrames / SynthConstants.MicroBufferSize) : 0;
			if (this.__glTail <= 0) return;
			const __n = Math.min(this.__glTail, Math.max(1, Math.ceil(milliseconds * this._synth.outSampleRate / 1e3 / SynthConstants.MicroBufferSize)));
			const __s = new Float32Array(SynthConstants.MicroBufferSize * __n * SynthConstants.AudioChannels);
			for (let i = 0; i < __n; i++) this._synth.synthesize(__s, i * SynthConstants.MicroBufferSize * SynthConstants.AudioChannels, SynthConstants.MicroBufferSize);
			this.__glTail -= __n;
			const __c = new AudioExportChunk();
			__c.currentTime = this._generatedAudioEndTime;
			__c.endTime = this._generatedAudioEndTime;
			__c.currentTick = this._sequencer.currentEndTick;
			__c.endTick = this._sequencer.currentEndTick;
			__c.samples = __s;
			return __c;
		}`,
  },
];

/** Le message d'initialisation de l'export emporte la réverbération voulue pour ce fichier. */
const EXPORT_INIT = `cmd: "alphaSynth.exporter.initialize",
			exporterId: this._exporterId,`;
const EXPORT_INIT_TO = `cmd: "alphaSynth.exporter.initialize",
			glReverb: globalThis.__glExportReverbConfig === undefined ? globalThis.__glReverbConfig : globalThis.__glExportReverbConfig,
			exporterId: this._exporterId,`;

export function patchAlphaTabSource(code: string): string {
  let out = code;
  for (const r of REPLACEMENTS) {
    const n = out.split(r.from).length - 1;
    if (n !== 1) throw new Error(`alphaTab : code attendu introuvable (${r.what}), trouvé ${n} fois.`);
    out = out.replace(r.from, r.to);
  }
  const n = out.split(EXPORT_INIT).length - 1;
  if (n !== 2) throw new Error(`alphaTab : initialisation de l'export introuvable (trouvée ${n} fois).`);
  out = out.split(EXPORT_INIT).join(EXPORT_INIT_TO);
  const engine = readFileSync(resolve(here, 'glReverb.js'), 'utf8');
  return `${engine}\n${out}`;
}

export function alphaTabReverbPatch(): Plugin {
  return {
    name: 'guitar-lab-alphatab-reverb',
    enforce: 'pre',
    transform(code, id) {
      const file = id.split('?')[0].replace(/\\/g, '/');
      if (!/\/alphaTab\.core\.mjs$/.test(file)) return null;
      return { code: patchAlphaTabSource(code), map: null };
    },
  };
}
