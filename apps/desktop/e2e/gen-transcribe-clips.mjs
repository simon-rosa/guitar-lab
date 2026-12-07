// Génère des extraits audio avec le vrai son de l'app (SONiVOX) et leur vérité terrain, pour mesurer la transcription.
// Usage : node gen-transcribe-clips.mjs [dossier de sortie]
import { chromium } from 'playwright';
import fs from 'node:fs';
const OUT = process.argv[2] ?? '/tmp/tr';
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const page = await browser.newPage({ locale: 'fr-FR' });
await page.goto('http://localhost:1420/');
await page.evaluate(() => { localStorage.clear(); localStorage.setItem('guitar-lab:prefs', JSON.stringify({ welcomeDone: true })); });
await page.reload();
await page.waitForFunction(() => window.__guitarLab?.player?.soundStatus?.loadedEvents > 0, null, { timeout: 40000 });

// Générateur pseudo-aléatoire reproductible.
const rng = (seed) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const CASES = [
  { id: 'nylon-80', program: 24, tempo: 80, reverb: false, seed: 1, grid: 8 },
  { id: 'clean-100', program: 27, tempo: 100, reverb: false, seed: 2, grid: 8 },
  { id: 'clean-100-rev', program: 27, tempo: 100, reverb: true, seed: 3, grid: 8 },
  { id: 'steel-120', program: 25, tempo: 120, reverb: false, seed: 4, grid: 8 },
  { id: 'steel-90-16', program: 25, tempo: 90, reverb: false, seed: 5, grid: 16 },
  { id: 'drive-110', program: 29, tempo: 110, reverb: false, seed: 6, grid: 8 },
  { id: 'dist-100', program: 30, tempo: 100, reverb: true, seed: 7, grid: 8 },
  { id: 'clean-140-16', program: 27, tempo: 140, reverb: false, seed: 8, grid: 16 },
  { id: 'jazz-70', program: 26, tempo: 70, reverb: true, seed: 9, grid: 8 },
  { id: 'clean-low', program: 27, tempo: 90, reverb: false, seed: 10, grid: 8, low: true },
];
for (const c of CASES) {
  const r = rng(c.seed * 977);
  const res = await page.evaluate(async ([c, seeds]) => {
    let k = 0;
    const r = () => seeds[k++ % seeds.length];
    const st = window.__guitarLab.store.getState();
    const s = st.history.present;
    const song = structuredClone(s.song);
    song.tempo = c.tempo;
    song.masterBars = song.masterBars.slice(0, 1);
    const BARS = 4;
    while (song.masterBars.length < BARS) song.masterBars.push(structuredClone(song.masterBars[0]));
    for (const mb of song.masterBars) { delete mb.tempo; }
    song.tracks = [song.tracks[0]];
    const t = song.tracks[0];
    t.program = c.program; t.capo = 0;
    const tuning = t.tuning; // corde 1 (aiguë) → N
    // Marche aléatoire dans une position de main, durées en croches / noires (et doubles croches si grid 16).
    const unit = c.grid === 16 ? 0.25 : 0.5; // en temps
    const lens = c.grid === 16 ? [0.25, 0.25, 0.5, 0.5, 1] : [0.5, 0.5, 1, 1, 2];
    let hand = c.low ? 1 : 3;
    let str = c.low ? 5 : 3;
    const truth = [];
    const bars = [];
    let tBeat = 0;
    for (let b = 0; b < BARS; b++) {
      const beats = [];
      let left = 4;
      while (left > 1e-9) {
        let len = lens[Math.floor(r() * lens.length)];
        if (len > left) len = left;
        const rest = r() < 0.08;
        const dur = len === 4 ? 1 : len === 2 ? 2 : len === 1 ? 4 : len === 0.5 ? 8 : 16;
        if (rest) beats.push({ id: 'r' + b + beats.length, duration: dur, dots: 0, notes: [], effects: {} });
        else {
          if (r() < 0.35) str = Math.min(t.tuning.length, Math.max(1, str + (r() < 0.5 ? -1 : 1)));
          if (r() < 0.2) hand = Math.max(1, Math.min(12, hand + (r() < 0.5 ? -2 : 2)));
          const fret = r() < 0.12 ? 0 : hand + Math.floor(r() * 4);
          beats.push({ id: 'n' + b + beats.length, duration: dur, dots: 0, notes: [{ string: str, fret, effects: {} }], effects: {} });
          truth.push({ beat: tBeat, len, string: str, fret, midi: tuning[str - 1] + fret });
        }
        tBeat += len; left -= len;
      }
      bars.push({ voices: [{ beats }] });
    }
    t.bars = bars;
    st.loadDocument({ ...s, song }, null);
    await new Promise((res) => setTimeout(res, 1200));
    const m = await import('/src/audio/audioExport.ts');
    const a = await m.renderSong({ metronome: false, reverb: c.reverb, normalize: true, song: window.__guitarLab.store.getState().history.present.song });
    // Mono 44,1 kHz en Float32 → base64.
    const mono = new Float32Array(a.left.length);
    for (let i = 0; i < mono.length; i++) mono[i] = (a.left[i] + a.right[i]) / 2;
    const u8 = new Uint8Array(mono.buffer);
    let sb = ''; for (let i = 0; i < u8.length; i += 0x8000) sb += String.fromCharCode(...u8.subarray(i, i + 0x8000));
    return { b64: btoa(sb), sampleRate: a.sampleRate, truth, tempo: c.tempo, tuning };
  }, [c, Array.from({ length: 4000 }, () => r())]);
  fs.writeFileSync(`${OUT}/${c.id}.f32`, Buffer.from(res.b64, 'base64'));
  fs.writeFileSync(`${OUT}/${c.id}.json`, JSON.stringify({ id: c.id, sampleRate: res.sampleRate, tempo: res.tempo, tuning: res.tuning, grid: c.grid, truth: res.truth }));
  console.log('ok', c.id, res.truth.length, 'notes');
}
await browser.close();
