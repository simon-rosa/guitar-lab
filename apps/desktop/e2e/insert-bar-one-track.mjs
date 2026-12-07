// + sur une mesure : seule la piste affichée se décale, les autres reçoivent une mesure vide à la fin.
import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const page = await browser.newPage({ locale: 'fr-FR', viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
const ok = (c, l) => { console.log(c ? '✓' : '✗', l); if (!c) process.exitCode = 1; };
await page.addInitScript(() => { localStorage.setItem('guitar-lab:prefs', JSON.stringify({ welcomeDone: true })); });
await page.goto('http://localhost:1420/');
await page.evaluate(() => indexedDB.deleteDatabase('guitar-lab'));
await page.waitForFunction(() => window.__guitarLab?.store.getState().player.ready, null, { timeout: 30000 });
await page.evaluate(() => {
  const st = window.__guitarLab.store.getState(); const s = st.history.present; const song = structuredClone(s.song);
  const mb = song.masterBars[0]; song.masterBars = Array.from({ length: 4 }, () => structuredClone(mb));
  let id = 0; const bars = (base) => Array.from({ length: 4 }, (_, b) => ({ voices: [{ beats: [0, 1, 2, 3].map(() => ({ id: 'i' + id++, duration: 4, dots: 0, notes: [{ string: 2, fret: base + b, effects: {} }], effects: {} })) }] }));
  song.tracks = [{ ...structuredClone(song.tracks[0]), id: 'g', name: 'Guitare', bars: bars(1) }, { ...structuredClone(song.tracks[0]), id: 'b', name: 'Basse', channel: 1, bars: bars(11) }];
  st.loadDocument({ ...s, song, cursor: { track: 0, bar: 0, voice: 0, beat: 0, string: 2 }, anchor: null }, null);
});
await page.waitForTimeout(1500);
const frets = (t) => page.evaluate((t) => window.__guitarLab.store.getState().history.present.song.tracks[t].bars.map((b) => b.voices[0].beats.find((x) => x.notes.length)?.notes[0].fret ?? '-').join(' '), t);
// Clic sur le + de la mesure 1 (piste Guitare affichée).
await page.locator('.bar-tool.add').first().click();
// Le + propose « toutes les pistes » ou « cette piste seulement » (depuis la 0.5.3).
await page.click('.bar-add-menu button:has-text("seulement")');
await page.waitForTimeout(600);
const g = await frets(0), b = await frets(1);
ok(g === '1 - 2 3 4', `guitare : mesure vide insérée après la mesure 1, suite décalée → ${g}`);
ok(b === '11 12 13 14 -', `basse inchangée, mesure vide ajoutée à la fin → ${b}`);
const cur = await page.evaluate(() => window.__guitarLab.store.getState().history.present.cursor);
ok(cur.track === 0 && cur.bar === 1, `curseur sur la nouvelle mesure (piste ${cur.track + 1}, mesure ${cur.bar + 1})`);
// Les notes oubliées y sont écrites, puis Ctrl+Z annule.
await page.keyboard.press('Escape'); await page.keyboard.press('9');
await page.waitForTimeout(300);
ok((await frets(0)).startsWith('1 9 2'), `note écrite dans la mesure insérée → ${await frets(0)}`);
ok(errors.length === 0, `aucune erreur ${errors.join(' | ')}`);
await browser.close();
