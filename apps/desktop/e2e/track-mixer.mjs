// Pistes : muet, solo et volume à 0 puis rétablis après une modification — le son doit revenir.
import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ locale: 'fr-FR', viewport: { width: 1440, height: 900 } });
const ok = (c, l) => { console.log(c ? '✓' : '✗', l); if (!c) process.exitCode = 1; };
await page.addInitScript(() => { localStorage.setItem('guitar-lab:prefs', JSON.stringify({ welcomeDone: true })); });
await page.goto('http://localhost:1420/');
await page.evaluate(() => indexedDB.deleteDatabase('guitar-lab'));
await page.waitForFunction(() => window.__guitarLab?.player?.soundStatus?.loadedEvents > 0, null, { timeout: 40000 });
await page.evaluate(() => {
  const st = window.__guitarLab.store.getState(); const s = st.history.present; const song = structuredClone(s.song);
  const mb = song.masterBars[0]; song.masterBars = Array.from({ length: 16 }, () => structuredClone(mb)); song.reverb = 0;
  let id = 0; const bars = (f) => Array.from({ length: 16 }, () => ({ voices: [{ beats: [0, 1, 2, 3].map((k) => ({ id: 'w' + id++, duration: 4, dots: 0, notes: [{ string: 2, fret: f + k, effects: {} }], effects: {} })) }] }));
  const t1 = { ...structuredClone(song.tracks[0]), id: 'g1', name: 'Guitare 1', bars: bars(3) };
  const t2 = { ...structuredClone(song.tracks[0]), id: 'g2', name: 'Guitare 2', program: 29, channel: 1, bars: bars(5) };
  song.tracks = [t1, t2];
  st.loadDocument({ ...s, song, cursor: { track: 0, bar: 0, voice: 0, beat: 0, string: 2 }, anchor: null }, null);
});
await page.waitForTimeout(1500);
const fxUrl = await page.evaluate(() => performance.getEntriesByType('resource').map((e) => e.name).find((n) => n.includes('/src/audio/fx.ts')));
const level = async () => { let m = 0; for (let i = 0; i < 12; i++) { await page.waitForTimeout(60); const v = await page.evaluate(async (u) => (await import(u)).measureOutput().output, fxUrl); m = Math.max(m, Number.isNaN(v) ? 9 : v); } return m; };
const edit = async () => { await page.evaluate(() => window.__guitarLab.store.getState().edit((s) => ({ ...s, song: { ...s.song, meta: { ...s.song.meta, title: 'x' + Math.random() } } }))); await page.waitForTimeout(1200); };
const playing = async () => { if (!(await page.evaluate(() => window.__guitarLab.store.getState().player.playing))) { await page.click('.transport .tool.play'); await page.waitForTimeout(800); } };
const mBtn = (i) => page.locator('.track').nth(i).locator('button:has-text("M")').first();
const sBtn = (i) => page.locator('.track').nth(i).locator('button:has-text("S")').first();
await playing();
const both = await level();
// Les deux pistes muettes, une modification, puis on les remet.
await mBtn(0).click(); await mBtn(1).click(); await page.waitForTimeout(300);
const muted = await level();
await edit();
await mBtn(0).click(); await mBtn(1).click(); await page.waitForTimeout(200);
await playing();
const back = await level();
ok(muted < 0.002 && back > 0.1, `muet puis remis après une modification : ${both.toFixed(3)} → ${muted.toFixed(3)} → ${back.toFixed(3)}`);
// Solo puis retrait du solo après une modification.
await sBtn(1).click(); await page.waitForTimeout(300);
await edit(); await sBtn(1).click(); await page.waitForTimeout(200);
await playing();
const afterSolo = await level();
ok(afterSolo > 0.1, `solo retiré après une modification : ${afterSolo.toFixed(3)}`);
// Volume des deux pistes à 0, modification, remontés.
const sl = page.locator('input[aria-label^="Volume de"]');
await sl.nth(0).fill('0'); await sl.nth(1).fill('0'); await edit();
await sl.nth(0).fill('1'); await sl.nth(1).fill('1'); await page.waitForTimeout(200);
await playing();
const volBack = await level();
ok(volBack > 0.1, `volumes à 0 puis remontés après une modification : ${volBack.toFixed(3)}`);
await page.screenshot({ path: '/tmp/barnums.png', clip: { x: 260, y: 130, width: 1180, height: 330 } });
await browser.close();
