// Diagnostic du son : rapport sur un son normal (ok) ou un synthétiseur muet simulé (deadsynth).
import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.addInitScript((mode) => {
  localStorage.setItem('guitar-lab:prefs', JSON.stringify({ welcomeDone: true }));
  if (mode === 'deadsynth') {
    // Panne simulée : le synthétiseur ne sort que du silence.
    const og = BaseAudioContext.prototype.createGain; let first = true;
    BaseAudioContext.prototype.createGain = function () { const g = og.call(this); if (first) { first = false; g.gain.value = 0; } return g; };
  }
}, process.argv[2] ?? 'ok');
await page.goto('http://localhost:1420/');
await page.waitForFunction(() => window.__guitarLab?.player?.realisticReady, null, { timeout: 40000 });
await page.click('.menu-btn:has-text("Aide")');
await page.click('.menu-list button:has-text("Diagnostic du son")');
await page.click('button:has-text("Lancer le test")');
await page.waitForSelector('.diag-report', { timeout: 20000 });
console.log(await page.inputValue('.diag-report'));
await page.screenshot({ path: '/tmp/diag.png' });
await browser.close();
