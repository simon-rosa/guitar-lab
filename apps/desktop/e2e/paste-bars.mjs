// Copier 8 mesures et les coller dans une mesure vide : elles doivent occuper 8 mesures.
import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const page = await browser.newPage({ locale: 'fr-FR', viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const ok = (c, l) => { console.log(c ? '✓' : '✗', l); if (!c) process.exitCode = 1; };
await page.goto('http://localhost:1420/');
await page.evaluate(() => { localStorage.clear(); indexedDB.deleteDatabase('guitar-lab'); localStorage.setItem('guitar-lab:prefs', JSON.stringify({ welcomeDone: true })); });
await page.reload();
await page.waitForFunction(() => window.__guitarLab?.store.getState().player.ready, null, { timeout: 30000 });
// 16 mesures dont 8 remplies (4 noires chacune), comme écrites à la main.
await page.evaluate(() => {
  const st = window.__guitarLab.store.getState(); const s = st.history.present; const song = structuredClone(s.song);
  const mb = song.masterBars[0]; song.masterBars = Array.from({ length: 16 }, () => structuredClone(mb)); song.tracks = [song.tracks[0]];
  let id = 0;
  song.tracks[0].bars = Array.from({ length: 16 }, (_, b) => ({ voices: [{ beats: b < 8 ? [0, 1, 2, 3].map((k) => ({ id: 'b' + id++, duration: 4, dots: 0, notes: [{ string: 2, fret: b + k, effects: {} }], effects: {} })) : [] }] }));
  st.loadDocument({ ...s, song, cursor: { track: 0, bar: 0, voice: 0, beat: 0, string: 2 }, anchor: null }, null);
  st.edit((x) => ({ ...x, song: { ...x.song } })); // déclenche la complétion des mesures
});
await page.waitForTimeout(1200);
const sig = (from, to) => page.evaluate(([f, t]) => window.__guitarLab.store.getState().history.present.song.tracks[0].bars.slice(f, t + 1).map((b) => b.voices[0].beats.map((x) => x.notes.length ? x.notes[0].fret : 'r' + x.duration).join(' ')).join(' | '), [from, to]);
const clickBeat = async (bar, beat) => {
  const b = await page.evaluate(([bar, beat]) => window.__guitarLab.player.cursorBounds({ track: 0, voice: 0, bar, beat, string: 2 }), [bar, beat]);
  const box = await page.locator('.score-host').boundingBox();
  await page.mouse.click(box.x + b.beat.x + b.beat.w / 2, box.y + b.stringY);
  await page.keyboard.press('Escape');
};
await clickBeat(0, 0);
await page.keyboard.down('Shift'); await clickBeat(7, 3); await page.keyboard.up('Shift');
await page.keyboard.press('Control+c');
await clickBeat(8, 0);
await page.keyboard.press('Control+v');
await page.waitForTimeout(800);
const src = await sig(0, 7), dst = await sig(8, 15);
ok(dst === src, `8 mesures collées sur 8 mesures :\n   source : ${src}\n   collé  : ${dst}`);
const n = await page.evaluate(() => window.__guitarLab.store.getState().history.present.song.masterBars.length);
ok(n === 16, `nombre de mesures : ${n}`);
ok((await page.locator('.bar-bad').count()) === 0, 'aucune mesure en rouge');
await page.screenshot({ path: '/tmp/paste.png', clip: { x: 260, y: 130, width: 1180, height: 420 } });
ok(errors.length === 0, `aucune erreur ${errors.join(' | ')}`);
await browser.close();
