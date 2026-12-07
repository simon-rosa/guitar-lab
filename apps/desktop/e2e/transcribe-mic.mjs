// Transcription au micro (micro simulé par Chrome qui joue /tmp/mic.wav) : décompte, enregistrement, notes.
import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-audio-capture=/tmp/mic.wav%noloop'] });
const page = await browser.newPage({ locale: 'fr-FR', viewport: { width: 1366, height: 860 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const ok = (c, l) => { console.log(c ? '✓' : '✗', l); if (!c) process.exitCode = 1; };
await page.addInitScript(() => localStorage.setItem('guitar-lab:prefs', JSON.stringify({ welcomeDone: true })));
await page.goto('http://localhost:1420/');
await page.waitForFunction(() => window.__guitarLab?.player?.ready ?? window.__guitarLab?.store, null, { timeout: 40000 });
await page.waitForTimeout(2000);
await page.evaluate(() => { const st = window.__guitarLab.store.getState(); const s = st.history.present; const song = structuredClone(s.song); song.tempo = 96; st.loadDocument({ ...s, song }, null); });
await page.locator('.menubar button', { hasText: 'Outils' }).click();
await page.locator('text=Transcrire un enregistrement').click();
await page.locator('.transcribe-sources input[type=checkbox]').uncheck(); // métronome seulement pour le décompte
await page.locator('button', { hasText: 'Enregistrer' }).click();
await page.waitForTimeout(900);
const countin = await page.locator('.rec-state').textContent();
ok(/Décompte/.test(countin ?? ''), `décompte affiché : « ${countin} »`);
let seenNote = '';
for (let i = 0; i < 44; i++) { await page.waitForTimeout(250); const n = (await page.locator('.rec-note').textContent().catch(() => '')) ?? ''; if (n) seenNote = n; }
const recState = await page.locator('.rec-state').textContent();
ok(/●/.test(recState ?? ''), `enregistrement en cours : « ${recState} » ; note entendue en direct : ${seenNote || '—'}`);
await page.locator('button', { hasText: 'Arrêter et transcrire' }).click();
await page.waitForSelector('.piano-roll, .transcribe .error', { timeout: 20000 });
const summary = await page.locator('.transcribe p').first().textContent();
console.log('  ', summary);
const count = Number((summary ?? '').match(/(\d+) notes/)?.[1] ?? 0);
ok(count >= 12 && count <= 15, `notes détectées au micro : ${count} (14 jouées)`);
ok(/Ré4 · Mi4 · Fa♯4 · Sol4 · La4 · Si4 · Do5/.test(summary ?? ''), 'hauteurs justes');
ok(errors.length === 0, `aucune erreur ${errors.join(' | ')}`);
await browser.close();
