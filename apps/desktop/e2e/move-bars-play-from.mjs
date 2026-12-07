// ▶ depuis la note choisie et déplacement des mesures (poignée ⠿, Alt+Maj+flèches, bloc sélectionné).
import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const page = await browser.newPage({ locale: 'fr-FR', viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.text().startsWith('[playFrom]')) console.log('   ', m.text()); });
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const ok = (c, l) => { console.log(c ? '✓' : '✗', l); if (!c) process.exitCode = 1; };
await page.goto('http://localhost:1420/');
await page.evaluate(() => { localStorage.clear(); indexedDB.deleteDatabase('guitar-lab'); localStorage.setItem('guitar-lab:prefs', JSON.stringify({ welcomeDone: true })); });
await page.reload();
await page.waitForSelector('.at-surface');
await page.waitForFunction(() => window.__guitarLab?.store.getState().player.ready, null, { timeout: 30000 });
// 6 mesures : mesure i = 4 noires de frette i+1.
await page.evaluate(() => {
  const st = window.__guitarLab.store.getState();
  const s = st.history.present;
  const song = structuredClone(s.song);
  song.masterBars = song.masterBars.slice(0, 6);
  song.tracks = [song.tracks[0]];
  let id = 0;
  song.tracks[0].bars = Array.from({ length: 6 }, (_, i) => ({ voices: [{ beats: Array.from({ length: 4 }, () => ({ id: 'b' + id++, duration: 4, dots: 0, notes: [{ string: 2, fret: i + 1, effects: {} }], effects: {} })) }] }));
  st.loadDocument({ ...s, song, cursor: { track: 0, bar: 0, voice: 0, beat: 0, string: 2 }, anchor: null }, null);
});
await page.waitForTimeout(1500);
const state = () => page.evaluate(() => { const s = window.__guitarLab.store.getState(); const h = s.history.present; return { order: h.song.tracks[0].bars.map((b) => b.voices[0].beats[0].notes[0].fret).join(''), cursor: h.cursor, anchor: h.anchor, playing: s.player.playing, pbar: s.player.playingBeat?.bar, pbeat: s.player.playingBeat?.beat }; });
const clickBeat = async (bar, beat) => {
  const b = await page.evaluate(([bar, beat]) => window.__guitarLab.player.cursorBounds({ track: 0, voice: 0, bar, beat, string: 2 }), [bar, beat]);
  let box = await page.locator('.score-host').boundingBox();
  await page.mouse.click(box.x + b.beat.x + b.beat.w / 2, box.y + b.stringY);
  await page.keyboard.press('Escape');
};

// 3. ▶ part de la note sélectionnée.
await clickBeat(3, 2);
await page.click('.transport .tool.play');
await page.waitForTimeout(250);
let s = await state();
ok(s.playing && s.pbar === 3 && s.pbeat === 2, `▶ démarre à la note choisie (mesure ${s.pbar + 1}, temps ${s.pbeat + 1})`);
await page.waitForTimeout(700);
await page.click('.transport .tool.play'); // pause
await page.waitForTimeout(200);
s = await state();
const pausedAt = [s.pbar, s.pbeat];
await page.click('.transport .tool.play'); // reprise sans avoir bougé
await page.waitForTimeout(150);
s = await state();
ok(s.pbar === pausedAt[0] && Math.abs(s.pbeat - pausedAt[1]) <= 1, `sans nouvelle note choisie, ▶ reprend où la pause a eu lieu (m.${s.pbar + 1} t.${s.pbeat + 1})`);
await page.click('.transport .tool.play');
await clickBeat(1, 0);
await page.keyboard.press('Space');
await page.waitForTimeout(250);
s = await state();
ok(s.pbar === 1 && s.pbeat === 0, `Espace après un clic sur une autre note : départ mesure ${s.pbar + 1}, temps ${s.pbeat + 1} (lecture ${s.playing}, curseur m.${s.cursor.bar + 1} t.${s.cursor.beat + 1}, tick ${await page.evaluate(() => window.__guitarLab.player.api.tickPosition)})`);
await page.keyboard.press('Space');
await page.click('.transport .tool[title="Retour au début"]');
await page.waitForTimeout(150);
await page.keyboard.press('Space');
await page.waitForTimeout(250);
s = await state();
ok(s.pbar === 0, `après ⏮, ▶ repart du début (mesure ${s.pbar + 1})`);
await page.keyboard.press('Space');
await page.waitForTimeout(300);

// 2. Glisser la mesure 2 après la mesure 4.
ok(s.order === '123456', `ordre de départ ${s.order}`);
const grip = page.locator('.bar-grip').nth(1);
const gb = await grip.boundingBox();
let box = await page.locator('.score-host').boundingBox();
const r4 = await page.evaluate(() => window.__guitarLab.player.barRect(0, 3));
await page.mouse.move(gb.x + gb.width / 2, gb.y + gb.height / 2);
await page.mouse.down();
await page.mouse.move(box.x + r4.x + r4.w * 0.6, box.y + r4.staffY + 10, { steps: 10 });
await page.screenshot({ path: '/tmp/drag-bar.png', clip: { x: 260, y: 120, width: 1180, height: 200 } });
await page.mouse.up();
await page.waitForTimeout(500);
s = await state();
ok(s.order === '134256', `mesure 2 glissée après la mesure 4 : ${s.order}`);
// Alt+Maj+← sur la mesure sélectionnée (elle suit le curseur).
await page.keyboard.press('Alt+Shift+ArrowLeft');
await page.waitForTimeout(300);
s = await state();
ok(s.order === '132456', `Alt+Maj+← : ${s.order}`);
// Bloc sélectionné (mesures 1-2) glissé à la fin.
await clickBeat(0, 0);
await page.keyboard.down('Shift'); await clickBeat(1, 3); await page.keyboard.up('Shift');
// La sélection au clic peut faire défiler la partition : on remonte en haut pour voir les poignées.
await page.evaluate(() => document.querySelector('.score-scroll')?.scrollTo({ top: 0 }));
await page.waitForTimeout(300);
const g0 = await page.locator('.bar-grip').nth(0).boundingBox();
box = await page.locator('.score-host').boundingBox();
const r6 = await page.evaluate(() => window.__guitarLab.player.barRect(0, 5));
await page.mouse.move(g0.x + 10, g0.y + 9);
await page.mouse.down();
await page.mouse.move(box.x + r6.x + r6.w * 0.8, box.y + r6.staffY + 10, { steps: 10 });
await page.mouse.up();
await page.waitForTimeout(500);
s = await state();
ok(s.order === '245613', `bloc 1-2 glissé à la fin : ${s.order}`);
await page.keyboard.press('Control+z');
s = await state();
ok(s.order === '132456', `Ctrl+Z annule : ${s.order}`);
ok(errors.length === 0, `aucune erreur ${errors.slice(0, 3).join(' | ')}`);
await browser.close();
