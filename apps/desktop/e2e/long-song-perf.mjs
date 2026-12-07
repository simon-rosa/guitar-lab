// Fluidité pendant la lecture d'un long morceau (SLOW=6 pour simuler un processeur lent) : node long-song-perf.mjs 150 50
import { chromium } from 'playwright';
const BARS = Number(process.argv[2] ?? 120);
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const page = await browser.newPage({ locale: 'fr-FR', viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.addInitScript(() => {
  window.__long = [];
  new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__long.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ type: 'longtask', buffered: true });
});
await page.goto('http://localhost:1420/');
await page.evaluate(() => { localStorage.clear(); localStorage.setItem('guitar-lab:prefs', JSON.stringify({ welcomeDone: true })); });
await page.reload();
await page.waitForSelector('.at-surface');
await page.waitForTimeout(1500);
// Morceau long : guitare en croches + basse en noires, sur N mesures.
await page.evaluate((n) => {
  const st = window.__guitarLab.store.getState();
  const s = st.history.present;
  const song = structuredClone(s.song);
  const mb0 = song.masterBars[0];
  song.masterBars = Array.from({ length: n }, (_, i) => ({ ...structuredClone(mb0), ...(i % 8 === 0 ? { section: { marker: String.fromCharCode(65 + (i / 8) % 26), text: 'Partie ' + (i / 8 + 1) } } : {}) }));
  let id = 0;
  const beat = (d, string, fret) => ({ id: 'b' + id++, duration: d, dots: 0, notes: [{ string, fret, effects: {} }], effects: {} });
  song.tracks[0].bars = Array.from({ length: n }, (_, i) => ({ voices: [{ beats: Array.from({ length: 16 }, (_, k) => beat(16, 1 + (k % 3), (i + k) % 12)) }] }));
  st.loadDocument({ ...s, song, cursor: { track: 0, bar: 0, voice: 0, beat: 0, string: 1 }, anchor: null }, null);
}, BARS);
await page.waitForTimeout(4000);
if (process.env.SLOW) { const cdp = await page.context().newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.SLOW) }); }
await page.evaluate(() => { window.__long = []; });
// Lecture à 200 % pour parcourir vite.
await page.evaluate(() => window.__guitarLab.player.setSpeed(1));
await page.keyboard.press('Space');
const samples = [];
const t0 = Date.now();
for (let i = 0; i < Number(process.argv[3] ?? 40); i++) {
  const t = Date.now();
  const v = await page.evaluate(() => {
    const sc = document.querySelector('.score-scroll');
    const cur = document.querySelector('.at-cursor-bar');
    const cr = cur?.getBoundingClientRect(); const sr = sc.getBoundingClientRect();
    const vis = cr ? (cr.top >= sr.top - 5 && cr.bottom <= sr.bottom + 5 ? 'vu' : 'HORS') : 'none';
    return [document.querySelector('.time')?.textContent, window.__guitarLab.store.getState().player.playingBeat?.bar, vis, Math.round(sc.scrollTop)];
  });
  samples.push([Date.now() - t, ...v]);
  await page.waitForTimeout(500);
}
await page.keyboard.press('Space');
const long = await page.evaluate(() => window.__long);
const total = long.reduce((s, x) => s + x[1], 0);
console.log(`${BARS} mesures — tâches longues : ${long.length}, total ${total} ms sur ${Date.now() - t0} ms, plus longue ${Math.max(0, ...long.map((x) => x[1]))} ms`);
console.log('réactivité (ms, temps affiché, mesure jouée) :', samples.filter((_, i) => i % 4 === 0).map((s) => s.join(' ')).join(' | '));
console.log('erreurs:', errors.slice(0, 3));
await browser.close();
