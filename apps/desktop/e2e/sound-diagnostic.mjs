// Diagnostic du son v2 : ok, poisoned (sortie déjà bloquée par des NaN), deadsynth (synthétiseur muet).
import { chromium } from 'playwright';
const mode = process.argv[2];
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ locale: 'fr-FR', viewport: { width: 1440, height: 900 } });
await page.addInitScript((mode) => {
  localStorage.setItem('guitar-lab:prefs', JSON.stringify({ welcomeDone: true })); localStorage.removeItem('guitar-lab:basic-sounds');
  const AC = window.AudioContext; window.AudioContext = class extends AC { constructor(o) { super({ ...(o || {}), sampleRate: 48000 }); } };
  if (mode === 'deadsynth') { const og = BaseAudioContext.prototype.createGain; let first = true; BaseAudioContext.prototype.createGain = function () { const g = og.call(this); if (first) { first = false; g.gain.value = 0; } return g; }; }
}, mode);
await page.goto('http://localhost:1420/');
await page.waitForFunction(() => window.__guitarLab?.player?.soundStatus?.loadedEvents > 0, null, { timeout: 40000 });
await page.evaluate(() => { const st = window.__guitarLab.store.getState(); st.edit((s) => { const song = structuredClone(s.song); song.tracks = [song.tracks[0]]; song.tracks[0].program = 29; song.tracks[0].bars[0].voices[0].beats = [5, 7, 8, 7].map((f, i) => ({ id: 'z' + i, duration: 4, dots: 0, notes: [{ string: 3, fret: f, effects: {} }], effects: {} })); return { ...s, song }; }); });
await page.waitForTimeout(2500);
await page.mouse.click(5, 5);
await page.click('.menu-btn:has-text("Aide")');
await page.click('.menu-list button:has-text("Diagnostic du son")');
if (mode === 'poisoned') {
  // Une note jouée avec un son absent du morceau, juste avant : la sortie se remplit de NaN.
  console.log('   note hors morceau :', await page.evaluate(() => window.__guitarLab.player.playTestNote(27, false)));
  await page.waitForTimeout(900);
}
const fxUrl = await page.evaluate(() => performance.getEntriesByType('resource').map((e) => e.name).find((n) => n.includes('/src/audio/fx.ts')));
console.log('   avant le test :', await page.evaluate(async (u) => { const fx = await import(u); return JSON.stringify(fx.audioContextsInfo()); }, fxUrl));
await page.click('button:has-text("Lancer le test")');
await page.waitForSelector('.diag-report', { timeout: 40000 });
console.log(`== ${mode}\n` + (await page.inputValue('.diag-report')).split('\n').filter((l) => /Niveau|>>>|---|Entrée|Son pur|Mesures/.test(l)).join('\n'));
await browser.close();
