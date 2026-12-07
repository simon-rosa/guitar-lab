// Synthés et kits de batterie : sons chargés à la demande, kit 808/909 différent du kit standard,
// synthés audibles, menu « Son » de la batterie et du synthé. Écrit un extrait d'écoute.
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1366, height: 800 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const ok = (c, l, v) => { console.log(c ? '✓' : '✗', l, v === undefined ? '' : JSON.stringify(v)); if (!c) process.exitCode = 1; };
await page.addInitScript(() => localStorage.setItem('guitar-lab:prefs', JSON.stringify({ welcomeDone: true })));
await page.goto('http://localhost:1420/');
await page.waitForFunction(() => window.__guitarLab?.player?.realisticReady, null, { timeout: 40000 });
// Morceau techno : batterie 4 temps (grosse caisse, caisse claire, charleston), basse synthé, nappe, lead.
const setSong = (kit, synths = true) => page.evaluate(({ kit, synths }) => {
  const st = window.__guitarLab.store.getState(); const s = st.history.present; const song = structuredClone(s.song);
  const mb = song.masterBars[0]; song.masterBars = Array.from({ length: 8 }, () => structuredClone(mb)); song.tempo = 128; song.reverb = 0.25;
  let id = 0; const n = (string, fret) => ({ string, fret, effects: {} });
  const beat = (notes, duration = 8) => ({ id: 'a' + id++, duration, dots: 0, notes, effects: {} });
  const base = song.tracks[0];
  const drumBar = () => ({ voices: [{ beats: [0, 1, 2, 3, 4, 5, 6, 7].map((k) => beat([...(k % 2 === 0 ? [n(1, 36)] : [n(1, 42)]), ...(k === 2 || k === 6 ? [n(1, 39)] : [])])) }] });
  const drums = { ...structuredClone(base), id: 'dr', name: 'Batterie', kind: 'drums', program: kit, channel: 10, reverb: 0.3, bars: Array.from({ length: 8 }, drumBar) };
  const tracks = [drums];
  if (synths) {
    const bassBar = (f) => ({ voices: [{ beats: [0, 1, 2, 3, 4, 5, 6, 7].map((k) => beat(k % 2 ? [n(4, f + 12)] : [n(4, f)])) }] });
    const bass = { ...structuredClone(base), id: 'bs', name: 'Basse synthé', kind: 'bass', program: 38, tuning: [43, 38, 33, 28], channel: 2, reverb: 0.1, bars: [0, 0, 3, 3, 5, 5, 3, 3].map(bassBar) };
    const padBar = (r) => ({ voices: [{ beats: [beat([n(3, r), n(2, r + 1), n(1, r)], 1)] }] });
    const pad = { ...structuredClone(base), id: 'pd', name: 'Nappe', kind: 'synth', program: 89, channel: 3, volume: 0.5, reverb: 1, bars: [2, 2, 5, 5, 7, 7, 5, 5].map(padBar) };
    const leadBar = (k) => ({ voices: [{ beats: k % 2 ? [beat([n(1, 12)], 4), beat([n(1, 10)], 4), beat([n(1, 7)], 2)] : [beat([n(1, 7)]), beat([n(1, 10)]), beat([n(1, 12)]), beat([n(1, 15)]), beat([n(1, 12)], 2)] }] });
    const lead = { ...structuredClone(base), id: 'ld', name: 'Lead', kind: 'synth', program: 81, channel: 4, volume: 0.55, reverb: 0.6, bars: Array.from({ length: 8 }, (_, k) => (k < 4 ? { voices: [{ beats: [] }] } : leadBar(k))) };
    tracks.push(bass, pad, lead);
  }
  song.tracks = tracks;
  st.loadDocument({ ...s, song, cursor: { track: 0, bar: 0, voice: 0, beat: 0, string: 1 }, anchor: null }, null);
}, { kit, synths });
const mod = async (n) => (await page.evaluate((n) => performance.getEntriesByType('resource').map((e) => e.name).find((x) => x.includes(n)), n)) ?? n;
const expUrl = await mod('/src/audio/audioExport.ts');
const render = (normalize = false) => page.evaluate(async ({ u, normalize }) => {
  const m = await import(u);
  const song = window.__guitarLab.store.getState().history.present.song;
  const a = await m.renderSong({ metronome: false, song, reverb: true, normalize });
  let e = 0, bad = 0, zc = 0, peak = 0;
  for (let i = 1; i < a.left.length; i++) { const x = a.left[i]; if (!Number.isFinite(x)) bad++; e += x * x; peak = Math.max(peak, Math.abs(x)); if ((x > 0) !== (a.left[i - 1] > 0)) zc++; }
  const wav = m.encodeWav(a);
  let bin = ''; for (let i = 0; i < wav.length; i += 0x8000) bin += String.fromCharCode(...wav.subarray(i, i + 0x8000));
  // Empreinte : énergie par tranche de 50 ms sur la première mesure.
  const step = Math.round(a.sampleRate * 0.05), env = [];
  for (let k = 0; k < 40; k++) { let s = 0; for (let i = k * step; i < (k + 1) * step && i < a.left.length; i++) s += a.left[i] ** 2; env.push(s); }
  return { rms: Math.sqrt(e / a.left.length), bad, zcr: zc / a.left.length, peak, env, wav: btoa(bin) };
}, { u: expUrl, normalize });
const dist = (a, b) => { const sa = a.reduce((x, y) => x + y, 0), sb = b.reduce((x, y) => x + y, 0); return a.reduce((s, x, i) => s + Math.abs(x / sa - b[i] / sb), 0); };

// Menu « Son » de la batterie : les kits.
await setSong(0, false);
await page.waitForTimeout(2000);
const kitOptions = await page.locator('.track-card select, .tone-row select').first().evaluate((el) => [...el.options].map((o) => o.text));
ok(kitOptions.includes('808 / 909') && kitOptions.includes('Jazz'), 'menu Son de la batterie : kits proposés', kitOptions);
const std = await render();
await setSong(25, false);
await page.waitForFunction(() => window.__guitarLab.player.soundStatus.extras.includes('kits'), null, { timeout: 20000 });
await page.waitForTimeout(2500);
const k808 = await render();
ok(std.bad === 0 && k808.bad === 0, 'aucune valeur invalide');
const d = dist(std.env, k808.env);
ok(d > 0.15 && Math.abs(std.zcr - k808.zcr) > 0.002, 'le kit 808/909 sonne autrement que le kit standard', { d: d.toFixed(3), zStd: std.zcr.toFixed(4), z808: k808.zcr.toFixed(4) });
// Morceau complet avec synthés.
await setSong(25, true);
await page.waitForFunction(() => ['p081', 'p089'].every((b) => window.__guitarLab.player.soundStatus.extras.includes(b)), null, { timeout: 20000 });
await page.waitForTimeout(2500);
// Le menu Son n'est déplié que pour la piste active : on passe d'une piste à l'autre.
let synthOptions = [];
for (let i = 0; i < (await page.locator('.track-name').count()) && !synthOptions.includes('Nappe chaude'); i++) {
  await page.locator('.track-name').nth(i).click();
  await page.waitForTimeout(150);
  synthOptions = await page.locator('.track.selected .tone-row select').first().evaluate((el) => [...el.options].map((o) => o.text)).catch(() => []);
}
ok(synthOptions.includes('Lead dents de scie') && synthOptions.includes('Nappe chaude'), 'menu Son du synthé', synthOptions.slice(0, 6));
const full = await render(true);
ok(full.bad === 0 && full.rms > 0.05, 'morceau techno audible', { rms: full.rms.toFixed(3), peak: full.peak.toFixed(2) });
writeFileSync('/tmp/techno.wav', Buffer.from(full.wav, 'base64'));
writeFileSync('/tmp/kit-std.wav', Buffer.from(std.wav, 'base64'));
writeFileSync('/tmp/kit-808.wav', Buffer.from(k808.wav, 'base64'));
console.log('sons à la demande :', await page.evaluate(() => window.__guitarLab.player.soundStatus.extras));
ok(errors.length === 0, 'aucune erreur', errors.slice(0, 3));
await browser.close();
