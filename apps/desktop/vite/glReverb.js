// Effets par piste de Guitar Lab (ampli, réverbération), injectés dans le synthétiseur
// d'alphaTab (voir alphatabPatch.ts).
//
// Le synthétiseur mélange toutes les notes dans un seul tampon : c'est le seul endroit où
// le son de chaque piste est encore séparé. Les notes d'une piste avec ampli sont rendues
// ensemble dans le bus de leur canal, qui passe par l'ampli (GlAmp) ; les autres notes sont
// rendues une à une. Puis chaque son est :
// - ajouté au son direct (un peu baissé quand sa piste a beaucoup de réverbération) ;
// - envoyé vers la réverbération selon le réglage de sa piste (canal MIDI).
// La réverbération elle-même est un réseau de 8 lignes à retard (FDN) avec pré-délai,
// diffusion, premières réflexions et aigus qui s'éteignent plus vite que les graves.
//
// Configuration (posée par l'application) :
// { key, seconds, predelay, brightness, early, size, energy, wet, channels: { [canal]: quantité 0…1 },
//   amps: { [canal]: réglage d'ampli (voir GlAmp) } }
// Ce fichier est du JavaScript sans dépendance : il est collé tel quel dans alphaTab.

const GL_LINE_SECONDS = [0.0297, 0.0371, 0.0411, 0.0437, 0.053, 0.0599, 0.0677, 0.0731];
const GL_DIFFUSE_SECONDS = [[0.0047, 0.0127], [0.0036, 0.0093]];
const GL_EARLY_SECONDS = [0.0031, 0.0073, 0.0113, 0.0173, 0.0229, 0.0311];
const glNormCache = new Map();

/** Filtre biquadratique (formules RBJ), forme transposée II. */
class GlBiquad {
	constructor() {
		this.b0 = 1; this.b1 = 0; this.b2 = 0; this.a1 = 0; this.a2 = 0; this.z1 = 0; this.z2 = 0;
	}
	set(type, f, q, db, sr) {
		const w = 2 * Math.PI * Math.min(f, sr * 0.49) / sr;
		const cw = Math.cos(w), sw = Math.sin(w);
		const alpha = sw / (2 * (q || 0.7071));
		const A = Math.pow(10, (db || 0) / 40);
		let b0, b1, b2, a0, a1, a2;
		if (type === 'lp') { b1 = 1 - cw; b0 = b2 = b1 / 2; a0 = 1 + alpha; a1 = -2 * cw; a2 = 1 - alpha; }
		else if (type === 'hp') { b1 = -(1 + cw); b0 = b2 = (1 + cw) / 2; a0 = 1 + alpha; a1 = -2 * cw; a2 = 1 - alpha; }
		else if (type === 'peak') { b0 = 1 + alpha * A; b1 = -2 * cw; b2 = 1 - alpha * A; a0 = 1 + alpha / A; a1 = -2 * cw; a2 = 1 - alpha / A; }
		else {
			const sq = 2 * Math.sqrt(A) * alpha;
			if (type === 'low') {
				b0 = A * ((A + 1) - (A - 1) * cw + sq); b1 = 2 * A * ((A - 1) - (A + 1) * cw); b2 = A * ((A + 1) - (A - 1) * cw - sq);
				a0 = (A + 1) + (A - 1) * cw + sq; a1 = -2 * ((A - 1) + (A + 1) * cw); a2 = (A + 1) + (A - 1) * cw - sq;
			} else {
				b0 = A * ((A + 1) + (A - 1) * cw + sq); b1 = -2 * A * ((A - 1) + (A + 1) * cw); b2 = A * ((A + 1) + (A - 1) * cw - sq);
				a0 = (A + 1) - (A - 1) * cw + sq; a1 = 2 * ((A - 1) - (A + 1) * cw); a2 = (A + 1) - (A - 1) * cw - sq;
			}
		}
		this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0; this.a1 = a1 / a0; this.a2 = a2 / a0;
		return this;
	}
	run(x) {
		const y = this.b0 * x + this.z1;
		this.z1 = this.b1 * x - this.a1 * y + this.z2;
		this.z2 = this.b2 * x - this.a2 * y;
		return y;
	}
	reset() { this.z1 = this.z2 = 0; }
}

const GL_OS = 4; // suréchantillonnage de la saturation (évite les sifflements de repliement)

/**
 * Un côté (gauche ou droite) d'un ampli : préampli → saturation → tone stack → baffle.
 * Réglage p : { hp, midF, midQ, midDb, drive, bias, bass, mid, midPostF, treble, presence, cabLp, level }
 */
class GlAmpSide {
	constructor(p, sr) {
		const os = sr * GL_OS;
		this.pre = [new GlBiquad().set('hp', p.hp, 0.7, 0, sr), new GlBiquad().set('peak', p.midF, p.midQ, p.midDb, sr), new GlBiquad().set('lp', p.preLp || 9000, 0.7, 0, sr)];
		this.up = [new GlBiquad().set('lp', sr * 0.45, 0.54, 0, os), new GlBiquad().set('lp', sr * 0.45, 1.31, 0, os)];
		this.down = [new GlBiquad().set('lp', sr * 0.42, 0.54, 0, os), new GlBiquad().set('lp', sr * 0.42, 1.31, 0, os)];
		this.post = [
			// L'asymétrie de la saturation crée un grondement très grave : coupé avant le tone stack.
			new GlBiquad().set('hp', 45, 0.7, 0, sr),
			new GlBiquad().set('low', 120, 0.7, p.bass, sr),
			new GlBiquad().set('peak', p.midPostF, 0.8, p.mid, sr),
			new GlBiquad().set('high', 3000, 0.7, p.treble, sr),
			// Baffle : coupure des graves profonds, bosse de résonance, creux, présence, chute des aigus.
			new GlBiquad().set('hp', 75, 0.7, 0, sr),
			new GlBiquad().set('peak', 110, 1.1, 3, sr),
			new GlBiquad().set('peak', 420, 1, -3, sr),
			new GlBiquad().set('peak', 2300, 1.3, p.presence, sr),
			new GlBiquad().set('lp', p.cabLp, 0.75, 0, sr),
			new GlBiquad().set('lp', p.cabLp * 1.15, 0.6, 0, sr),
		];
		this.drive = p.drive;
		this.bias = p.bias;
		this.biasOut = Math.tanh(p.bias);
		this.level = p.level;
		this.prev = 0;
	}
	run(x) {
		for (const f of this.pre) x = f.run(x);
		x *= this.drive;
		const prev = this.prev;
		this.prev = x;
		let y = 0;
		const u0 = this.up[0], u1 = this.up[1], d0 = this.down[0], d1 = this.down[1], bias = this.bias, bo = this.biasOut;
		for (let k = 1; k <= GL_OS; k++) {
			let v = prev + (x - prev) * (k / GL_OS);
			v = u1.run(u0.run(v));
			v = Math.tanh(v + bias) - bo;
			y = d1.run(d0.run(v));
		}
		for (const f of this.post) y = f.run(y);
		return y * this.level;
	}
}

/** Ampli d'un canal (stéréo), avec noise gate pour les gains élevés. */
class GlAmp {
	constructor(p, sr) {
		this.key = p.key;
		this.l = new GlAmpSide(p, sr);
		this.r = new GlAmpSide(p, sr);
		this.gateThr = p.gate || 0;
		this.env = 0;
		this.gain = 1;
		this.relEnv = Math.exp(-1 / (0.05 * sr));
		this.att = 1 - Math.exp(-1 / (0.002 * sr));
		this.rel = 1 - Math.exp(-1 / (0.06 * sr));
	}
	process(buf, pos, end) {
		const thr = this.gateThr;
		for (let i = pos; i < end; i += 2) {
			let a = buf[i], b = buf[i + 1];
			if (thr > 0) {
				const m = Math.max(Math.abs(a), Math.abs(b));
				this.env = m > this.env ? m : this.env * this.relEnv;
				const target = this.env > thr ? 1 : 0;
				this.gain += (target - this.gain) * (target > this.gain ? this.att : this.rel);
				a *= this.gain;
				b *= this.gain;
			}
			buf[i] = this.l.run(a);
			buf[i + 1] = this.r.run(b);
		}
	}
}

class GlReverb {
	constructor(sampleRate) {
		this.sr = sampleRate;
		this.key = '';
		this.cfg = null;
		this.tmp = null;
		this.sendBuf = null;
		this.active = false;
		this.quietFrames = Infinity;
		this.tailFrames = 0;
	}

	/** Prépare les lignes pour une configuration (sans calcul si rien n'a changé). */
	configure(cfg) {
		if (cfg.key === this.key) {
			this.cfg = cfg;
			return;
		}
		const sr = this.sr;
		const sameRoom = this.cfg && this.cfg.seconds === cfg.seconds && this.cfg.predelay === cfg.predelay && this.cfg.size === cfg.size && this.cfg.brightness === cfg.brightness && this.cfg.early === cfg.early && this.cfg.energy === cfg.energy;
		this.key = cfg.key;
		this.cfg = cfg;
		if (sameRoom && this.lines) return; // seuls les envois des pistes ont changé : la queue continue
		this._build(cfg);
		const nk = `${sr}|${cfg.seconds}|${cfg.predelay}|${cfg.size}|${cfg.brightness}|${cfg.early}|${cfg.energy}`;
		let norm = glNormCache.get(nk);
		if (norm === undefined) {
			norm = this._measureNorm();
			glNormCache.set(nk, norm);
		}
		this.norm = norm;
		this.reset();
	}

	_build(cfg) {
		const sr = this.sr;
		const size = cfg.size || 1;
		this.preLen = Math.max(1, Math.round(cfg.predelay * sr)) + Math.ceil(0.04 * size * sr) + 2;
		this.preL = new Float32Array(this.preLen);
		this.preR = new Float32Array(this.preLen);
		this.preDelay = Math.max(1, Math.round(cfg.predelay * sr));
		this.earlyTaps = GL_EARLY_SECONDS.map((s, k) => ({
			l: Math.min(this.preLen - 1, Math.round((cfg.predelay * 0.35 + s * size) * sr)),
			r: Math.min(this.preLen - 1, Math.round((cfg.predelay * 0.35 + s * size * 1.13) * sr)),
			g: (k % 2 ? -1 : 1) * cfg.early * (1 - k / 8) * 0.35,
		}));
		this.diff = GL_DIFFUSE_SECONDS.map((side) => side.map((s) => {
			const n = Math.max(2, Math.round(s * sr * Math.sqrt(size)));
			return { buf: new Float32Array(n), n, i: 0 };
		}));
		this.lines = GL_LINE_SECONDS.map((s) => {
			const n = Math.max(8, Math.round(s * size * sr));
			return { buf: new Float32Array(n), n, i: 0, lp: 0, g: Math.pow(10, (-3 * n) / (cfg.seconds * sr)) };
		});
		this.damp = Math.min(0.85, Math.max(0.02, 0.6 * (1 - cfg.brightness)));
		this.y = new Float64Array(8);
		this.tailFrames = Math.ceil((cfg.predelay + cfg.seconds * 1.1 + 0.1) * sr);
	}

	reset() {
		if (!this.lines) return;
		this.preL.fill(0);
		this.preR.fill(0);
		this.preI = 0;
		for (const side of this.diff) for (const d of side) d.buf.fill(0);
		for (const l of this.lines) {
			l.buf.fill(0);
			l.lp = 0;
		}
		this.quietFrames = Infinity;
	}

	/** Facteur pour que l'énergie de la réponse corresponde à l'ancienne réverbération. */
	_measureNorm() {
		this.norm = 1;
		this.reset();
		this.quietFrames = 0;
		const n = this.tailFrames;
		const L = new Float32Array(2);
		let energy = 0;
		for (let i = 0; i < n; i++) {
			const x = i === 0 ? 1 : 0;
			this._frame(x, x, L);
			energy += (L[0] * L[0] + L[1] * L[1]) / 2;
		}
		// Énergie de la réponse voulue (mesurée à 44,1 kHz ; elle varie comme 1 / fréquence).
		const target = (this.cfg.energy || 0.25) * 44100 / this.sr;
		return Math.sqrt(target / Math.max(1e-12, energy));
	}

	_allpass(d, x) {
		const v = d.buf[d.i];
		const w = x + v * 0.6;
		d.buf[d.i] = w;
		d.i = d.i + 1 === d.n ? 0 : d.i + 1;
		return v - w * 0.6;
	}

	/** Un échantillon stéréo : entrée (inL, inR) → sortie de réverbération dans out[0], out[1]. */
	_frame(inL, inR, out) {
		const pre = this.preLen;
		let pi = this.preI;
		this.preL[pi] = inL;
		this.preR[pi] = inR;
		let ri = pi - this.preDelay;
		if (ri < 0) ri += pre;
		let dl = this.preL[ri];
		let dr = this.preR[ri];
		let el = 0;
		let er = 0;
		for (const t of this.earlyTaps) {
			let a = pi - t.l;
			if (a < 0) a += pre;
			let b = pi - t.r;
			if (b < 0) b += pre;
			el += this.preL[a] * t.g;
			er += this.preR[b] * t.g;
		}
		this.preI = pi + 1 === pre ? 0 : pi + 1;
		for (const d of this.diff[0]) dl = this._allpass(d, dl);
		for (const d of this.diff[1]) dr = this._allpass(d, dr);
		const y = this.y;
		const lines = this.lines;
		const damp = this.damp;
		for (let j = 0; j < 8; j++) {
			const l = lines[j];
			const v = l.buf[l.i];
			l.lp = v + (l.lp - v) * damp;
			y[j] = l.lp * l.g;
		}
		// Mélange de Hadamard 8×8 (rapide), normalisé : énergie conservée, échos très denses.
		let a0 = y[0] + y[1], a1 = y[0] - y[1], a2 = y[2] + y[3], a3 = y[2] - y[3];
		let a4 = y[4] + y[5], a5 = y[4] - y[5], a6 = y[6] + y[7], a7 = y[6] - y[7];
		let b0 = a0 + a2, b1 = a1 + a3, b2 = a0 - a2, b3 = a1 - a3;
		let b4 = a4 + a6, b5 = a5 + a7, b6 = a4 - a6, b7 = a5 - a7;
		const s = 0.35355339059327373;
		const h = [(b0 + b4) * s, (b1 + b5) * s, (b2 + b6) * s, (b3 + b7) * s, (b0 - b4) * s, (b1 - b5) * s, (b2 - b6) * s, (b3 - b7) * s];
		for (let j = 0; j < 8; j++) {
			const l = lines[j];
			l.buf[l.i] = h[j] + (j & 1 ? dr : dl);
			l.i = l.i + 1 === l.n ? 0 : l.i + 1;
		}
		const norm = this.norm;
		out[0] = (y[0] - y[2] + y[4] - y[6] + y[1] * 0.5 - y[7] * 0.5 + el) * norm;
		out[1] = (y[1] - y[3] + y[5] - y[7] + y[2] * 0.5 - y[4] * 0.5 + er) * norm;
	}

	/** Début d'un bloc du synthétiseur. */
	begin(len, pos, frames) {
		if (!this.tmp || this.tmp.length < len) {
			this.tmp = new Float32Array(len);
			this.sendBuf = new Float32Array(len);
			this.buses = new Map();
		}
		this.sendBuf.fill(0, pos, pos + frames * 2);
		this.active = false;
		this.touched = [];
	}

	/** Rend une note à part : son direct + envoi vers la réverbération selon sa piste. */
	renderVoice(voice, synth, buffer, pos, frames, muted, amount) {
		const tmp = this.tmp;
		const end = pos + frames * 2;
		tmp.fill(0, pos, end);
		voice.render(synth, tmp, pos, frames, muted);
		this._mix(tmp, buffer, pos, end, amount);
	}

	/** Note d'une piste avec ampli : rendue dans le bus de son canal (traité en fin de bloc). */
	renderVoiceAmp(voice, synth, pos, frames, muted, channel) {
		let bus = this.buses.get(channel);
		if (!bus || bus.buf.length < this.tmp.length) {
			bus = { buf: new Float32Array(this.tmp.length), amp: bus ? bus.amp : null, used: false };
			this.buses.set(channel, bus);
		}
		if (!bus.used) {
			bus.buf.fill(0, pos, pos + frames * 2);
			bus.used = true;
			this.touched.push(channel);
		}
		voice.render(synth, bus.buf, pos, frames, muted);
	}

	_mix(src, buffer, pos, end, amount) {
		const dry = 1 - amount * 0.3;
		const send = amount * this.cfg.wet;
		const sb = this.sendBuf;
		if (send > 0) {
			for (let i = pos; i < end; i++) {
				const v = src[i];
				buffer[i] += v * dry;
				sb[i] += v * send;
			}
			this.active = true;
		} else for (let i = pos; i < end; i++) buffer[i] += src[i];
	}

	/** Fin du bloc : amplis des pistes, puis réverbération ; protège la sortie contre les valeurs invalides. */
	finish(buffer, pos, frames) {
		const end = pos + frames * 2;
		const amps = this.cfg.amps || {};
		for (const ch of this.touched) {
			const bus = this.buses.get(ch);
			const p = amps[ch];
			bus.used = false;
			if (!p) continue;
			if (!bus.amp || bus.amp.key !== p.key) bus.amp = new GlAmp(p, this.sr);
			bus.amp.process(bus.buf, pos, end);
			this._mix(bus.buf, buffer, pos, end, (this.cfg.channels && this.cfg.channels[ch]) || 0);
		}
		if (this.active) this.quietFrames = 0;
		else if (this.quietFrames > this.tailFrames) return this._sanitize(buffer, pos, end);
		const sb = this.sendBuf;
		const out = [0, 0];
		for (let i = pos; i < end; i += 2) {
			this._frame(sb[i], sb[i + 1], out);
			buffer[i] += out[0];
			buffer[i + 1] += out[1];
		}
		if (!this.active) {
			this.quietFrames += frames;
			if (this.quietFrames > this.tailFrames) this.reset(), (this.quietFrames = this.tailFrames + 1);
		}
		this._sanitize(buffer, pos, end);
	}

	_sanitize(buffer, pos, end) {
		for (let i = pos; i < end; i++) {
			if (!Number.isFinite(buffer[i])) {
				// Une valeur invalide resterait piégée dans les échos : on remet tout à zéro.
				buffer.fill(0, pos, end);
				this.reset();
				if (this.buses) for (const b of this.buses.values()) b.amp = null;
				globalThis.__glReverbNaN = (globalThis.__glReverbNaN || 0) + 1;
				return;
			}
		}
	}
}

/** Réverbération d'un synthétiseur (ou null si aucune piste n'en a). */
function __glReverbFor(synth) {
	const cfg = synth.__glReverbConfig !== undefined ? synth.__glReverbConfig : globalThis.__glReverbConfig;
	if (!cfg || synth.outputMode !== 0) return null;
	let r = synth.__glReverb;
	if (!r || r.sr !== synth.outSampleRate) r = synth.__glReverb = new GlReverb(synth.outSampleRate);
	r.configure(cfg);
	return r;
}
