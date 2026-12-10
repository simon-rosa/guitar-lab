// Mesure le niveau de chaque programme General MIDI (pic de quatre noires jouées au milieu du manche, sans effets)
// et affiche la table de coefficients de volume à coller dans MSBASIC_PROGRAM_GAIN (src/audio/msBasic.ts).
// Sert aussi de contrôle : avec la table en place, le niveau mesuré doit être proche de CIBLE pour tous les programmes
// (sauf ceux qui atteignent la borne : voir CIBLE / BORNES).
// Usage : serveur de développement sur le port 1420, puis `node e2e/sound-levels.mjs` (≈ 5 minutes).
import { chromium } from 'playwright';
import fs from 'node:fs';
const URL = process.env.URL || 'http://localhost:1420/';
const CIBLE = 0.4;
const BORNES = [0.5, 40];
const src = fs.readFileSync(new URL('../src/audio/msBasic.ts', import.meta.url), 'utf8');
const files = JSON.parse(src.match(/MSBASIC_FILES: string\[\] = (\[.*?\]);/)[1]);
const pf = JSON.parse(src.match(/MSBASIC_PROGRAM_FILE: number\[\] = (\[.*?\]);/)[1]);
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const page = await browser.newPage({ locale: 'fr-FR' });
await page.goto(URL);
await page.evaluate(() => { localStorage.clear(); localStorage.setItem('guitar-lab:prefs', JSON.stringify({ welcomeDone: true })); });
await page.reload();
await page.waitForFunction(() => window.__guitarLab?.player?.soundStatus?.loadedEvents > 0, null, { timeout: 40000 });
const gains = [];
let weak = 0;
for (let p = 0; p < 128; p++) {
  const name = files[pf[p]].split('.')[0];
  const r = await page.evaluate(async ([p, name]) => {
    const st = window.__guitarLab.store.getState();
    const song = structuredClone(st.history.present.song);
    const t = song.tracks[0]; t.program = p; t.kind = 'guitar';
    t.bars[0].voices[0].beats = [[3, 5], [2, 5], [1, 3], [2, 5]].map((n, i) => ({ id: 'n' + i, duration: 4, dots: 0, notes: [{ string: n[0], fret: n[1], effects: {} }], effects: {} }));
    st.edit((c) => ({ ...c, song }));
    const ss = window.__guitarLab.player.soundStatus;
    for (let i = 0; i < 120 && !ss.musescore.includes(name) && !ss.musescoreMissing.includes(name); i++) await new Promise((r) => setTimeout(r, 250));
    await new Promise((r) => setTimeout(r, 1500));
    const m = await import('/src/audio/audioExport.ts');
    const pl = await import('/src/audio/player.ts');
    const a = await m.renderSong({ metronome: false, reverb: false, normalize: false, song: window.__guitarLab.store.getState().history.present.song });
    let pk = 0; for (let i = 0; i < a.left.length; i++) pk = Math.max(pk, Math.abs(a.left[i]));
    return { peak: pk, gain: pl.instrumentGain(t) };
  }, [p, name]);
  const raw = r.peak / r.gain; // niveau sans compensation
  gains.push(+Math.min(BORNES[1], Math.max(BORNES[0], CIBLE / Math.max(raw, 1e-4))).toFixed(2));
  if (Math.abs(r.peak - CIBLE) > CIBLE * 0.5) { weak++; console.error(`programme ${p} (${name}) : pic ${r.peak.toFixed(3)} avec le coefficient actuel ${r.gain}`); }
}
console.log(JSON.stringify(gains));
console.error(weak ? `${weak} programme(s) loin de la cible` : 'tous les programmes sont proches de la cible');
await browser.close();
