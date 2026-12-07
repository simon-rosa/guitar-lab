// Batterie avec la seule banque SONiVOX : la piste joue et produit du son, quel que soit le programme enregistré.
import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ locale: 'fr-FR', viewport: { width: 1366, height: 900 } });
const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
const ok = (c, l) => { console.log(c ? '✓' : '✗', l); if (!c) process.exitCode = 1; };
await page.addInitScript(() => localStorage.setItem('guitar-lab:prefs', JSON.stringify({ welcomeDone: true })));
await page.goto('http://localhost:1420/');
await page.waitForFunction(() => window.__guitarLab?.player?.soundStatus?.loadedEvents > 0, null, { timeout: 40000 });
const fxUrl = await page.evaluate(() => performance.getEntriesByType('resource').map((e) => e.name).find((x) => x.includes('/src/audio/fx.ts')));
for (const program of [0, 25]) {
  await page.evaluate(async (program) => {
    const st = window.__guitarLab.store.getState();
    st.edit((s) => {
      const song = structuredClone(s.song);
      const t = structuredClone(song.tracks[0]);
      t.id = 'dr'; t.name = 'Batterie'; t.kind = 'drums'; t.program = program; t.channel = 9;
      t.bars.forEach((b, bi) => b.voices.forEach((v) => { v.beats = [0, 1, 2, 3].map((i) => ({ id: `d${bi}${i}`, duration: 4, dots: 0, notes: [{ string: 1, fret: i % 2 ? 38 : 36, effects: {} }], effects: {} })); }));
      song.tracks = [t];
      return { ...s, song, cursor: { track: 0, bar: 0, voice: 0, beat: 0, string: 1 } };
    });
  }, program);
  await page.waitForTimeout(2000);
  await page.click('.transport .tool.play');
  let peak = 0; const t0 = Date.now();
  while (Date.now() - t0 < 2500) { peak = Math.max(peak, await page.evaluate(async (u) => (await import(u)).measureOutput().output, fxUrl)); await page.waitForTimeout(50); }
  await page.click('.transport .tool.play');
  ok(peak > 0.02, `batterie (programme enregistré ${program}) : son présent, pic ${peak.toFixed(3)}`);
}
ok(errors.length === 0, 'aucune erreur ' + errors.join('|'));
await browser.close();
