// Réverbération par piste : lecture et export ; volumes des pistes à l'export.
import { chromium } from 'playwright';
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
// Deux pistes, 4 mesures : A joue une noire en mesure 1, B une noire en mesure 3, silence ailleurs.
const load = (opts) => page.evaluate((o) => {
  const st = window.__guitarLab.store.getState(); const s = st.history.present; const song = structuredClone(s.song);
  const mb = song.masterBars[0]; song.masterBars = Array.from({ length: 4 }, () => structuredClone(mb));
  const base = song.tracks[0]; let id = 0;
  const bar = (play) => ({ voices: [{ beats: play ? [{ id: 'b' + id++, duration: 4, dots: 0, notes: [{ string: 3, fret: 5, effects: {} }], effects: {} }, { id: 'b' + id++, duration: 4, dots: 0, notes: [], effects: {} }, { id: 'b' + id++, duration: 2, dots: 0, notes: [], effects: {} }] : [{ id: 'b' + id++, duration: 1, dots: 0, notes: [], effects: {} }] }] });
  const A = { ...structuredClone(base), id: 'tA', name: 'A', volume: o.volA, reverb: o.revA, bars: [bar(true), bar(false), bar(false), bar(false)] };
  const B = { ...structuredClone(base), id: 'tB', name: 'B', channel: base.channel + 1, volume: o.volB, reverb: o.revB, bars: [bar(false), bar(false), bar(true), bar(false)] };
  song.tracks = [A, B]; song.tempo = 120; song.reverb = 0.6; song.reverbType = 'ballad';
  st.loadDocument({ ...s, song, cursor: { track: 0, bar: 0, voice: 0, beat: 0, string: 2 }, anchor: null }, null);
}, opts);
const mod = async (name) => page.evaluate((n) => performance.getEntriesByType('resource').map((e) => e.name).find((x) => x.includes(n)), name);
// Export : énergie (RMS) par demi-seconde.
const exportProfile = async () => page.evaluate(async (u) => {
  const m = await import(u);
  const song = window.__guitarLab.store.getState().history.present.song;
  const a = await m.renderSong({ metronome: false, song, reverb: true });
  const sr = a.sampleRate, w = sr / 2, out = [];
  for (let i = 0; i < a.left.length; i += w) { let e = 0, n = 0; for (let k = i; k < Math.min(i + w, a.left.length); k++) { e += a.left[k] ** 2 + a.right[k] ** 2; n++; } out.push(Math.sqrt(e / (2 * n))); }
  return { seconds: a.seconds, rms: out };
}, (await mod('/src/audio/audioExport.ts')) ?? '/src/audio/audioExport.ts');
const db = (v) => (20 * Math.log10(Math.max(v, 1e-9))).toFixed(0);

// 1) A sans réverbe, B avec : silence net après A, longue queue après B.
await load({ volA: 0.8, volB: 0.8, revA: 0, revB: 1 });
await page.waitForTimeout(2500);
let p = await exportProfile();
// Mesure 1 = 0–2 s (note A 0–0,5 s), mesure 3 = 4–6 s (note B 4–4,5 s).
const afterA = p.rms[3], afterB = p.rms[11], noteA = p.rms[0], noteB = p.rms[8];
console.log('  profil dB :', p.rms.map(db).join(' '), `(${p.seconds.toFixed(1)} s)`);
ok(afterA / noteA < 0.01, `piste A à 0 % : son sec, ${db(afterA / noteA)} dB 1,5 s après sa note`);
ok(afterB / noteB > 0.05, `piste B à 100 % : réverbe longue, ${db(afterB / noteB)} dB 1,5 s après sa note`);
ok(p.seconds > 8 + 3, `l'export laisse la réverbe s'éteindre à la fin (${p.seconds.toFixed(1)} s pour 8 s de musique)`);

// 2) Les deux sans réverbe, volumes différents : B 4× plus faible à l'export.
await load({ volA: 0.8, volB: 0.2, revA: 0, revB: 0 });
await page.waitForTimeout(2500);
p = await exportProfile();
const ratio = p.rms[0] / p.rms[8];
ok(ratio > 3 && ratio < 5.5, `volumes des pistes repris à l'export : A/B = ${ratio.toFixed(2)} (attendu ≈ 4)`);
// Piste muette : silence.
await page.evaluate(() => { const st = window.__guitarLab.store.getState(); const song = structuredClone(st.history.present.song); song.tracks[1].mute = true; st.loadDocument({ ...st.history.present, song }, null); });
await page.waitForTimeout(2500);
p = await exportProfile();
ok(p.rms[8] < p.rms[0] * 0.003, `piste muette : silencieuse à l'export (${db(p.rms[8] / p.rms[0])} dB)`);

// 3) Lecture : la queue après la note de B dépend du réglage de B.
const fxUrl = await mod('/src/audio/fx.ts');
const tailLive = async (revB) => {
  await load({ volA: 0.8, volB: 0.8, revA: 0, revB });
  await page.waitForTimeout(2500);
  await page.evaluate(() => window.__guitarLab.player.seekTo?.({ track: 1, bar: 2, voice: 0, beat: 0, string: 2 }));
  await page.click('.transport .tool.play');
  // Mesure ~1,5 s après le début de la note de B.
  let note = 0, tail = 0; const t0 = Date.now();
  while (Date.now() - t0 < 2200) {
    const v = await page.evaluate(async (u) => (await import(u)).measureOutput().output, fxUrl);
    if (Date.now() - t0 < 600) note = Math.max(note, v); else if (Date.now() - t0 > 1500) tail = Math.max(tail, v);
    await page.waitForTimeout(50);
  }
  await page.click('.transport .tool.play');
  await page.waitForTimeout(300);
  return { note, tail };
};
await tailLive(0); // échauffement : la première lecture démarre plus tard
const dryLive = await tailLive(0), wetLive = await tailLive(1);
ok(wetLive.tail > dryLive.tail * 5 && wetLive.note > 0.02, `lecture : queue de B ${wetLive.tail.toFixed(3)} avec réverbe contre ${dryLive.tail.toFixed(3)} sans`);

// 4) Curseur Réverb dans le panneau Pistes : change la piste et l'enregistre.
// Les réglages détaillés ne sont dépliés que pour la piste active : on sélectionne B.
await page.locator('.track-name').nth(1).click();
await page.locator('[aria-label="Réverbération de B"]').fill('0.3');
const saved = await page.evaluate(() => window.__guitarLab.store.getState().history.present.song.tracks[1].reverb);
ok(saved === 0.3, `curseur de piste : réglage enregistré (${saved})`);
await page.locator('.track').nth(1).screenshot({ path: '/tmp/trackrev.png' }).catch(() => {});
ok(errors.length === 0, `aucune erreur ${errors.join(' | ')}`);
await browser.close();
