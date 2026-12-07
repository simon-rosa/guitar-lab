// Mesure la qualité de la transcription sur des extraits générés par e2e/gen-transcribe-clips.mjs.
// Usage : npx tsx scripts/eval-transcribe.ts /tmp/tr [-v] [-hard]   (-hard : salle, souffle, ronflement ; WET=0.35 règle la salle)
import fs from 'node:fs';
import { detectNotes, estimateTempo, quantize, assignFrets } from '../packages/features/src/input/transcribe';
function harden(x: Float32Array, sr: number, id: string): Float32Array {
  let seed = [...id].reduce((a, c) => a + c.charCodeAt(0), 7);
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  // Salle : réponse impulsionnelle de bruit à décroissance exponentielle (0,5 s), mélange 35 %.
  const L = Math.round(0.5 * sr);
  const ir = new Float32Array(L);
  for (let i = 0; i < L; i++) ir[i] = rnd() * Math.exp((-6.9 * i) / L);
  const out = new Float32Array(x.length + 4000);
  // convolution creuse (un échantillon sur 4 de l'IR, suffisant pour une queue diffuse)
  const wet = new Float32Array(x.length);
  const step = 8;
  for (let i = 0; i < x.length; i += step) { const v = x[i]; if (Math.abs(v) < 1e-4) continue; for (let k = 0; k < L && i + k * 1 < x.length; k += 16) wet[i + k] += v * ir[k] * 0.35 * step * 0.35; }
  let pk = 0; for (const v of x) pk = Math.max(pk, Math.abs(v));
  const rms = (a: Float32Array) => Math.sqrt(a.reduce((q, v) => q + v * v, 0) / a.length);
  const g = (Number(process.env.WET ?? 0.35) * rms(x)) / (rms(wet) || 1);
  for (let i = 0; i < wet.length; i++) wet[i] *= g;
  for (let i = 0; i < x.length; i++) out[i] = process.env.HARD === 'noise' ? x[i] : x[i] * 0.8 + wet[i];
  // Souffle (-42 dB du maximum) et ronflement 50 Hz, plus petits bruits de doigts.
  if (process.env.HARD !== 'room') for (let i = 0; i < out.length; i++) out[i] += rnd() * pk * 0.008 + Math.sin((2 * Math.PI * 50 * i) / sr) * pk * 0.01;
  return out;
}
const dir = process.argv[2] ?? '/tmp/tr';
const verbose = process.argv.includes('-v');
let T = { truth: 0, found: 0, tp: 0, oct: 0, pitchOnly: 0, extra: 0, missing: 0, rhythmOk: 0, rhythmN: 0, tempoOk: 0, clips: 0, strOk: 0, strN: 0 };
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json')).sort()) {
  const meta = JSON.parse(fs.readFileSync(`${dir}/${f}`, 'utf8'));
  const buf = fs.readFileSync(`${dir}/${meta.id}.f32`);
  let x = new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
  if (process.argv.includes('-hard')) x = harden(x, meta.sampleRate, meta.id);
  const t0 = Date.now();
  const det = detectNotes(x, meta.sampleRate, { minMidi: Math.min(...meta.tuning) - 1, maxMidi: Math.max(...meta.tuning) + 24 });
  const spb = 60 / meta.tempo;
  // Instant de la 1re note de la vérité = premier détecté (le placement « première note sur le premier temps »).
  const tr = meta.truth;
  const off = det.length ? det[0].start : 0;
  const truthSec = tr.map((n: any) => ({ ...n, t: (n.beat - tr[0].beat) * spb + off }));
  const used = new Set<number>();
  let tp = 0, oct = 0, po = 0;
  const miss: any[] = [];
  for (const n of truthSec) {
    let bi = -1, bd = 1e9;
    det.forEach((d, i) => { if (used.has(i)) return; const dd = Math.abs(d.start - n.t); if (dd < bd) { bd = dd; bi = i; } });
    if (bi >= 0 && bd < 0.08) {
      used.add(bi);
      const d = det[bi];
      if (d.midi === n.midi) tp++;
      else if ((d.midi - n.midi) % 12 === 0) { oct++; if (verbose) console.log(`  oct ${n.midi}→${d.midi} @${n.t.toFixed(2)}`); }
      else { po++; if (verbose) console.log(`  pitch ${n.midi}→${d.midi} @${n.t.toFixed(2)}`); }
    } else { miss.push(n); if (verbose) console.log(`  MISS ${n.midi} @${n.t.toFixed(2)} len ${n.len}`); }
  }
  const extra = det.length - used.size;
  if (verbose) det.forEach((d, i) => { if (!used.has(i)) console.log(`  EXTRA ${d.midi} @${d.start.toFixed(2)}`); });
  const est = estimateTempo(det);
  const tempoOk = est !== null && Math.abs(est - meta.tempo) <= 2;
  // Rythme : notes calées avec le bon tempo, positions relatives à la 1re note.
  const q = quantize(det, { tempo: meta.tempo, offset: off, grid: meta.grid });
  const step = 960 * 4 / meta.grid;
  let rok = 0, rn = 0;
  for (const n of tr) {
    const want = Math.round((n.beat - tr[0].beat) * 960);
    rn++;
    if (q.some((z) => z.startTick === want && z.midi === n.midi)) rok++;
  }
  const pos = assignFrets(det.map((d) => d.midi), meta.tuning);
  let so = 0, sn = 0;
  det.forEach((d, i) => { const m = truthSec.find((n: any) => Math.abs(n.t - d.start) < 0.08 && n.midi === d.midi); if (m) { sn++; if (pos[i] && pos[i]!.string === m.string) so++; } });
  console.log(`${meta.id.padEnd(15)} vérité ${String(tr.length).padStart(2)} | juste ${String(tp).padStart(2)} oct ${oct} hauteur ${po} manquée ${miss.length} en trop ${extra} | tempo ${est ?? '-'}/${meta.tempo}${tempoOk ? '' : ' ✗'} | rythme ${rok}/${rn} | cordes ${so}/${sn} | ${Date.now() - t0} ms`);
  T.truth += tr.length; T.tp += tp; T.oct += oct; T.pitchOnly += po; T.missing += miss.length; T.extra += extra; T.rhythmOk += rok; T.rhythmN += rn; T.tempoOk += tempoOk ? 1 : 0; T.clips++; T.strOk += so; T.strN += sn;
}
const pc = (a: number, b: number) => (b ? Math.round((100 * a) / b) : 0) + ' %';
console.log(`\nTOTAL notes justes ${pc(T.tp, T.truth)} (octave ${T.oct}, autre ${T.pitchOnly}, manquées ${T.missing}, en trop ${T.extra}) | rythme exact ${pc(T.rhythmOk, T.rhythmN)} | tempo ${T.tempoOk}/${T.clips} | cordes ${pc(T.strOk, T.strN)}`);
