// Ampli par piste : niveau et timbre de chaque ampli à l'export, changement pendant la lecture,
// passage automatique en son clair, aucune valeur invalide.
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ locale: 'fr-FR', viewport: { width: 1366, height: 800 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const ok = (c, l) => { console.log(c ? '✓' : '✗', l); if (!c) process.exitCode = 1; };
await page.addInitScript(() => localStorage.setItem('guitar-lab:prefs', JSON.stringify({ welcomeDone: true })));
await page.goto('http://localhost:1420/');
await page.evaluate(() => indexedDB.deleteDatabase('guitar-lab'));
await page.waitForFunction(() => window.__guitarLab?.player?.soundStatus?.loadedEvents > 0, null, { timeout: 40000 });
// Riff : accord de Mi (power chord), puis notes.
const setSong = (patch) => page.evaluate((patch) => {
  const st = window.__guitarLab.store.getState(); const s = st.history.present; const song = structuredClone(s.song);
  const mb = song.masterBars[0]; song.masterBars = Array.from({ length: 8 }, () => structuredClone(mb));
  let id = 0; const n = (string, fret) => ({ string, fret, effects: {} });
  const beat = (notes, duration = 8) => ({ id: 'a' + id++, duration, dots: 0, notes, effects: {} });
  const chord = [n(6, 0), n(5, 2), n(4, 2)];
  const bars = () => [
    { voices: [{ beats: [beat(chord), beat(chord), beat([n(6, 0)]), beat([n(6, 0)]), beat(chord), beat(chord), beat([n(6, 3)]), beat([n(6, 5)])] }] },
    { voices: [{ beats: [beat([n(3, 7)], 4), beat([n(3, 9)], 4), beat([n(2, 8)], 2)] }] },
  ];
  song.tracks = [{ ...song.tracks[0], program: 27, reverb: 0, ...patch, bars: [...bars(), ...bars(), ...bars(), ...bars()] }];
  song.tempo = 110; song.reverb = 0.2; song.reverbType = 'studio';
  st.loadDocument({ ...s, song, cursor: { track: 0, bar: 0, voice: 0, beat: 0, string: 6 }, anchor: null }, null);
}, patch);
const mod = async (n) => (await page.evaluate((n) => performance.getEntriesByType('resource').map((e) => e.name).find((x) => x.includes(n)), n)) ?? n;
const expUrl = await mod('/src/audio/audioExport.ts');
// Export brut (sans normalisation) : on mesure le niveau et la part d'aigus (harmoniques de saturation).
const render = () => page.evaluate(async (u) => {
  const m = await import(u);
  const song = window.__guitarLab.store.getState().history.present.song;
  const a = await m.renderSong({ metronome: false, song, reverb: true });
  const wav = m.encodeWav(a);
  let bin = ''; for (let i = 0; i < wav.length; i += 0x8000) bin += String.fromCharCode(...wav.subarray(i, i + 0x8000));
  // Part d'énergie au-dessus de 1,5 kHz (filtre passe-haut simple du 1er ordre, répété 2 fois).
  const sr = a.sampleRate, rc = 1 / (2 * Math.PI * 1500), al = rc / (rc + 1 / sr);
  let e = 0, eh = 0, y1 = 0, x1 = 0, y2 = 0, x2 = 0, bad = 0;
  for (let i = 0; i < a.left.length; i++) {
    const x = a.left[i]; if (!Number.isFinite(x)) bad++;
    const h1 = al * (y1 + x - x1); x1 = x; y1 = h1; const h2 = al * (y2 + h1 - x2); x2 = h1; y2 = h2;
    e += x * x; eh += h2 * h2;
  }
  return { hf: eh / e, bad, wav: btoa(bin) };
}, expUrl);
const results = {};
for (const amp of ['off', 'clean', 'crunch', 'lead', 'metal']) {
  await setSong({ amp, ampGain: 0.5 });
  await page.waitForTimeout(2200);
  const r = await render();
  results[amp] = r;
  writeFileSync(`/tmp/amp-${amp}.wav`, Buffer.from(r.wav, 'base64'));
  console.log(`  ${amp.padEnd(6)} aigus ${(r.hf * 100).toFixed(1)} %`);
  ok(r.bad === 0, `${amp} : aucune valeur invalide`);
}

// Niveau brut (avant normalisation) : on le relit via la sortie en lecture.
const fxUrl = await mod('/src/audio/fx.ts');
const level = async () => { let m = 0, nan = false; for (let i = 0; i < 30; i++) { await page.waitForTimeout(70); const v = await page.evaluate(async (u) => (await import(u)).measureOutput().input, fxUrl); if (Number.isNaN(v)) nan = true; else m = Math.max(m, v); } return nan ? NaN : m; };
await setSong({ amp: 'off' });
await page.waitForTimeout(2200);
await page.click('.transport .tool.play');
await page.waitForTimeout(500);
const lv = { off: await level() };
for (const amp of ['clean', 'crunch', 'lead', 'metal']) {
  await page.locator('[aria-label^="Ampli de"]').first().selectOption(amp);
  lv[amp] = await level();
}
const playing = await page.evaluate(() => window.__guitarLab.store.getState().player.playing);
console.log('  crêtes en lecture :', Object.entries(lv).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(', '));
ok(Object.values(lv).every((v) => v > 0.03 && v < 1.2), 'son présent avec chaque ampli, changé pendant la lecture, sans saturation numérique');
ok(playing, 'la lecture continue pendant les changements d’ampli');
await page.click('.transport .tool.play');
// Interface : choisir Métal sur un son saturé → passe en clean.
await setSong({ amp: 'off', program: 29 });
await page.waitForTimeout(1500);
await page.locator('[aria-label^="Ampli de"]').first().selectOption('metal');
await page.waitForTimeout(300);
const t = await page.evaluate(() => window.__guitarLab.store.getState().history.present.song.tracks[0]);
ok(t.amp === 'metal' && t.program === 27, `Métal sur un son saturé : son repassé en clean (programme ${t.program})`);
await page.locator('[aria-label^="Gain de l’ampli"]').first().fill('0.8');
const g = await page.evaluate(() => window.__guitarLab.store.getState().history.present.song.tracks[0].ampGain);
ok(g === 0.8, `gain réglé : ${g}`);
await page.locator('.track').first().screenshot({ path: '/tmp/amp-ui.png' });
ok(errors.length === 0, `aucune erreur ${errors.join(' | ')}`);
await browser.close();
