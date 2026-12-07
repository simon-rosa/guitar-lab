// Lecture depuis une mesure placée après une reprise : elle doit partir de cette mesure,
// pas d'un passage de la reprise. Même chose pour le saut pendant la lecture et la boucle.
import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ locale: 'fr-FR', viewport: { width: 1366, height: 800 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
const ok = (c, l, v) => { console.log(c ? '✓' : '✗', l, v === undefined ? '' : JSON.stringify(v)); if (!c) process.exitCode = 1; };
await page.addInitScript(() => localStorage.setItem('guitar-lab:prefs', JSON.stringify({ welcomeDone: true })));
await page.goto('http://localhost:1420/');
await page.waitForFunction(() => window.__guitarLab?.store.getState().player.ready, null, { timeout: 40000 });
// 8 mesures ; reprise ×3 sur les mesures 1-2 ; une note différente par mesure.
await page.evaluate(() => {
  const st = window.__guitarLab.store.getState(); const s = st.history.present; const song = structuredClone(s.song);
  const mb = song.masterBars[0];
  song.masterBars = Array.from({ length: 8 }, (_, i) => ({ ...structuredClone(mb), id: 'm' + i }));
  song.masterBars[0].repeat = { start: true };
  song.masterBars[1].repeat = { endCount: 3 };
  song.tempo = 160;
  song.tracks[0].bars = Array.from({ length: 8 }, (_, i) => ({ voices: [{ beats: [0, 1, 2, 3].map((k) => ({ id: `b${i}${k}`, duration: 4, dots: 0, notes: [{ string: 3, fret: i, effects: {} }], effects: {} })) }] }));
  st.loadDocument({ ...s, song, cursor: { track: 0, bar: 0, voice: 0, beat: 0, string: 3 }, anchor: null }, null);
});
await page.waitForTimeout(2500);
// Mesures jouées ; la première lecture peut encore montrer la position d'avant (affichage en retard).
const playedBars = async (ms) => {
  const stale = await page.evaluate(() => window.__guitarLab.store.getState().player.playingBeat?.bar);
  const seen = [];
  let fresh = false;
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const b = await page.evaluate(() => window.__guitarLab.store.getState().player.playingBeat?.bar);
    if (!fresh && b === stale && Date.now() - t0 < 300) { await page.waitForTimeout(20); continue; }
    fresh = true;
    if (b !== undefined && seen[seen.length - 1] !== b) seen.push(b);
    await page.waitForTimeout(40);
  }
  return seen;
};
// 1) Curseur sur la mesure 5 (index 4), ▶.
await page.evaluate(() => window.__guitarLab.store.getState().nav((s) => ({ ...s, cursor: { ...s.cursor, bar: 4, beat: 0 }, anchor: null })));
await page.waitForTimeout(300);
await page.keyboard.press('Space');
let seen = await playedBars(1200);
await page.keyboard.press('Space');
await page.waitForTimeout(500);
ok(seen[0] === 4, '▶ depuis la mesure 5 (après une reprise ×3) part de la mesure 5', seen);
// 2) Pendant la lecture depuis le début, saut vers la mesure 7 (comme un clic sur une note).
await page.evaluate(() => window.__guitarLab.store.getState().nav((s) => ({ ...s, cursor: { ...s.cursor, bar: 0, beat: 0 }, anchor: null })));
await page.waitForTimeout(300);
await page.keyboard.press('Space');
await page.waitForTimeout(600);
await page.evaluate(() => window.__guitarLab.player.seekTo({ track: 0, bar: 6, voice: 0, beat: 0, string: 3 }));
seen = await playedBars(900);
await page.keyboard.press('Space');
await page.waitForTimeout(500);
ok(seen[0] === 6, 'saut pendant la lecture vers la mesure 7', seen);
// 3) Avant la reprise : la mesure 2 joue bien, puis revient à la mesure 1 (la reprise reste jouée).
await page.evaluate(() => window.__guitarLab.store.getState().nav((s) => ({ ...s, cursor: { ...s.cursor, bar: 1, beat: 0 }, anchor: null })));
await page.waitForTimeout(300);
await page.keyboard.press('Space');
seen = await playedBars(3200);
await page.keyboard.press('Space');
ok(seen[0] === 1 && seen.includes(0), '▶ depuis la mesure 2 : la reprise est jouée ensuite', seen);
// 4) Boucle sur les mesures 5-6 (après la reprise) : la lecture tourne sur 5-6.
await page.waitForTimeout(500);
await page.evaluate(() => window.__guitarLab.player.setLoop({ track: 0, bar: 4, voice: 0, beat: 0, string: 3 }, { track: 0, bar: 5, voice: 0, beat: 3, string: 3 }));
await page.evaluate(() => window.__guitarLab.store.getState().nav((s) => ({ ...s, cursor: { ...s.cursor, bar: 4, beat: 0 }, anchor: null })));
await page.keyboard.press('Space');
seen = await playedBars(4000);
await page.keyboard.press('Space');
await page.evaluate(() => window.__guitarLab.player.setLoop(null, null));
ok(seen.length >= 3 && seen.every((b) => b === 4 || b === 5), 'boucle sur les mesures 5-6 après une reprise', seen);
ok(errors.length === 0, 'aucune erreur', errors);
await browser.close();
