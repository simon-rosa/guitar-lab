// Mesures complétées automatiquement par des silences (saisie, insertion au milieu).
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
await page.waitForSelector('.at-surface');
await page.waitForFunction(() => window.__guitarLab?.store.getState().player.ready, null, { timeout: 30000 });
const bar = (i = 0) => page.evaluate((i) => window.__guitarLab.store.getState().history.present.song.tracks[0].bars[i].voices[0].beats.map((b) => b.notes.length ? b.notes.map((n) => n.fret).join('+') : `𝄽${b.duration}`).join(' '), i);
const box = await page.locator('.score-host').boundingBox();
const r = await page.evaluate(() => window.__guitarLab.player.barRect(0, 0));
await page.mouse.click(box.x + r.x + 40, box.y + r.staffY + 20);
await page.keyboard.press('Escape');
await page.keyboard.press('5');
await page.waitForTimeout(500);
ok((await bar()) === '5 𝄽4 𝄽2', `une noire écrite : ${await bar()}`);
await page.keyboard.press('ArrowRight'); await page.keyboard.press('7');
await page.keyboard.press('ArrowRight'); await page.keyboard.press('8');
await page.waitForTimeout(500);
ok((await bar()) === '5 7 8 𝄽4', `trois noires : ${await bar()}`);
ok((await page.locator('.bar-bad').count()) === 0, 'aucune mesure en rouge');
// Insertion au milieu (clic droit sur le 7).
const b = await page.evaluate(() => window.__guitarLab.player.cursorBounds({ track: 0, voice: 0, bar: 0, beat: 1, string: 2 }));
await page.mouse.click(box.x + b.beat.x + b.beat.w / 2, box.y + b.stringY, { button: 'right' });
await page.click('.ctx-menu button:has-text("Insérer une note après")');
await page.keyboard.press('9');
await page.waitForTimeout(500);
ok((await bar()) === '5 7 9 8', `note insérée : le silence de fin a été consommé : ${await bar()}`);
// Lecture depuis le début sans finir le morceau : les mesures vides sont des pauses.
await page.screenshot({ path: '/tmp/rests.png', clip: { x: 260, y: 130, width: 1180, height: 200 } });
ok(errors.length === 0, `aucune erreur ${errors.join(' | ')}`);
await browser.close();
