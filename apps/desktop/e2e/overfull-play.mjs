// Une mesure plus longue que sa signature (5 noires en 4/4) est jouée en entier :
// la mesure suivante attend, la signature affichée ne change pas, l'export MIDI suit.
import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const page = await browser.newPage({ locale: 'fr-FR', viewport: { width: 1400, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
const ok = (c, m, d) => console.log(`${c ? '✓' : '✗'} ${m}${d !== undefined ? ' ' + JSON.stringify(d) : ''}`);
await page.addInitScript(() => localStorage.setItem('guitar-lab:prefs', JSON.stringify({ welcomeDone: true, autoRests: false })));
await page.goto('http://localhost:1420/');
await page.waitForFunction(() => window.__guitarLab?.player?.api, null, { timeout: 40000 });
await page.waitForTimeout(1500);
await page.evaluate(() => {
  const st = window.__guitarLab.store.getState();
  const s = structuredClone(st.history.present);
  const song = s.song;
  const mk = (f, d) => ({ id: 'b' + Math.random(), duration: d, notes: [{ string: 3, fret: f, effects: {} }], effects: {} });
  song.tracks[0].bars[0].voices = [{ beats: [1, 2, 3, 4, 5].map((f) => mk(f, 4)) }];
  song.tracks[0].bars[1].voices = [{ beats: [mk(9, 1)] }];
  st.loadDocument({ ...s, song, cursor: { track: 0, bar: 0, voice: 0, beat: 0, string: 3 }, anchor: null }, null);
});
await page.waitForTimeout(2500);
const r = await page.evaluate(async () => {
  const p = window.__guitarLab.player;
  const sc = p.api.score;
  const core = await import('/@id/@guitar-lab/core');
  const song = window.__guitarLab.store.getState().history.present.song;
  const mid = core.exportMidi(song);
  // Premier note-on de la piste 1 (après la piste de tempo) pour la hauteur de la case 9 sur la corde 3.
  return {
    starts: sc.masterBars.slice(0, 3).map((m) => m.start),
    numbers: sc.masterBars.slice(0, 3).map((m) => m.barNumberText),
    ts: [sc.masterBars[0].timeSignatureNumerator, sc.masterBars[0].timeSignatureDenominator],
    lookup: p.api.tickCache ? p.api.tickCache.masterBars.slice(0, 3).map((m) => [m.start, m.end]) : null,
    duration: core.songDurationSeconds(song),
    midiLen: mid.length,
    starts2: core.masterBarStartTicks(song).slice(0, 3),
  };
});
ok(r.starts[1] === 4800 && r.starts[2] === 8640, 'la mesure 2 attend la fin des 5 temps', r.starts);
ok(r.lookup && r.lookup[0][1] === 4800 && r.lookup[1][0] === 4800, 'lecture : la mesure 1 dure 5 temps', r.lookup);
ok(r.numbers.join() === '1,2,3', 'numéros de mesure inchangés', r.numbers);
ok(r.ts.join('/') === '4/4', 'signature affichée inchangée (4/4)', r.ts);
ok(r.starts2[1] === 4800, 'export MIDI et durée : même calcul', { starts: r.starts2, sec: r.duration.toFixed(2) });
// Écoute : on lit et on vérifie que la tête de lecture atteint la mesure 2 après ~5 temps (tempo 120 : 2,5 s).
await page.evaluate(() => window.__guitarLab.player.api.playbackSpeed = 1);
const t0 = await page.evaluate(() => { window.__guitarLab.player.api.play(); return performance.now(); });
await page.waitForFunction(() => window.__guitarLab.store.getState().player.currentTime > 2600, null, { timeout: 15000 });
const bar = await page.evaluate(() => window.__guitarLab.player.api.tickPosition);
await page.evaluate(() => window.__guitarLab.player.api.stop());
ok(bar > 4800, 'la lecture passe bien en mesure 2 après les 5 temps', { tick: bar });
// Repère discret (pointillés) et clic droit pour corriger.
ok((await page.locator('.bar-bad.over').count()) === 1, 'mesure repérée en pointillés');
await page.screenshot({ path: '/tmp/overfull.png' });
const rightClick = async () => {
  const p = await page.evaluate(() => {
    const host = document.querySelector('.score-pane .score-host').getBoundingClientRect();
    const b = window.__guitarLab.player.cursorBounds({ track: 0, bar: 0, voice: 0, beat: 1, string: 3 });
    return { x: host.left + b.beat.x + b.beat.w / 2, y: host.top + b.stringY };
  });
  await page.mouse.click(p.x, p.y, { button: 'right' });
  await page.waitForTimeout(400);
};
await rightClick();
await page.screenshot({ path: '/tmp/overfull-menu.png' });
await page.click('.ctx-menu button:has-text("Passer la mesure 1 en 5/4")');
await page.waitForTimeout(800);
const ts = await page.evaluate(() => window.__guitarLab.store.getState().history.present.song.masterBars.slice(0, 2).map((m) => m.timeSignature.join('/')));
ok(ts.join() === '5/4,4/4', 'Passer en 5/4 : seule cette mesure change', ts);
await page.keyboard.press('Control+z');
await page.waitForTimeout(800);
await rightClick();
await page.click('.ctx-menu button:has-text("Reporter le surplus")');
await page.waitForTimeout(800);
const frets = await page.evaluate(() => window.__guitarLab.store.getState().history.present.song.tracks[0].bars.slice(0, 2).map((b) => b.voices[0].beats.map((x) => x.notes[0]?.fret ?? '-').join(' ')));
ok(frets[0] === '1 2 3 4' && frets[1].startsWith('5 '), 'Reporter le surplus : le 5e temps passe en mesure 2', frets);
await page.keyboard.press('Control+z');
await page.waitForTimeout(800);
await page.evaluate(() => window.__guitarLab.store.getState().setPrefs({ showLongBars: false }));
await page.waitForTimeout(500);
ok((await page.locator('.bar-bad.over').count()) === 0, 'repère masquable (menu Affichage)');
await page.evaluate(() => window.__guitarLab.store.getState().setPrefs({ showLongBars: true }));
ok(errors.length === 0, 'aucune erreur', errors);
await browser.close();
