// Import de fichiers MIDI : ouverture, rendu, lecture audible, bibliothèque.
// Fichiers MIDI de démonstration à placer dans /tmp/midi (take5.mid, battle.mid).
import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ locale: 'fr-FR', viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto('http://localhost:1420/');
await page.evaluate(() => { localStorage.clear(); localStorage.setItem('guitar-lab:prefs', JSON.stringify({ welcomeDone: true })); });
await page.reload();
await page.waitForSelector('.at-surface');
let ok = true;
for (const f of ['battle.mid', 'take5.mid']) {
  const chooser = page.waitForEvent('filechooser');
  await page.click('.menu-btn:has-text("Fichier")'); await page.click('.menu-list button:has-text("Importer un fichier")');
  await (await chooser).setFiles('/tmp/midi/' + f);
  await page.waitForTimeout(3000);
  const toast = await page.locator('.toast').textContent().catch(() => '');
  console.log(f.padEnd(12), '→', toast);
  if (!/ouvert/.test(toast)) ok = false;
  const info = await page.evaluate(() => {
    const s = window.__guitarLab.store.getState().history.present.song;
    return { tracks: s.tracks.length, bars: s.masterBars.length, tempo: s.tempo, first: s.tracks.map((t) => t.kind).join(',') };
  });
  console.log('   ', JSON.stringify(info));
  await page.screenshot({ path: `/tmp/imp-${f}.png` });
}
// Lecture : le son doit sortir.
await page.keyboard.press('Space');
await page.waitForTimeout(2500);
const pos = await page.evaluate(() => window.__guitarLab.player?.api?.timePosition ?? window.__guitarLab.alphaTab?.timePosition ?? -1);
await page.keyboard.press('Space');
console.log('position de lecture après 2,5 s :', Math.round(pos), 'ms');
await page.keyboard.press('Control+Shift+O');
await page.waitForSelector('.lib-item');
console.log('Mes morceaux :', (await page.locator('.lib-title').allTextContents()).join(' | '));
console.log('erreurs :', errors.length ? errors.join(' | ') : 'aucune');
console.log(ok && !errors.length ? 'OK' : 'ÉCHEC');
await browser.close();
