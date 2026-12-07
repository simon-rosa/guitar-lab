// Transcription : une mélodie jouée avec le vrai son de guitare (export WAV) est réimportée
// dans « Transcrire un enregistrement » ; on compare notes, rythme et tempo à l'original.
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ locale: 'fr-FR', viewport: { width: 1366, height: 860 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const ok = (c, l) => { console.log(c ? '✓' : '✗', l); if (!c) process.exitCode = 1; };
await page.addInitScript(() => localStorage.setItem('guitar-lab:prefs', JSON.stringify({ welcomeDone: true })));
await page.goto('http://localhost:1420/');
await page.evaluate(() => indexedDB.deleteDatabase('guitar-lab'));
await page.waitForFunction(() => window.__guitarLab?.player?.soundStatus?.loadedEvents > 0, null, { timeout: 40000 });
const TEMPO = 96;
// Mélodie (corde, case, durée) : croches, noires, note répétée, blanche.
const melody = [
  [[3, 7, 8], [3, 9, 8], [2, 7, 4], [2, 8, 8], [2, 10, 8], [1, 7, 4]],
  [[1, 8, 8], [1, 7, 8], [2, 10, 4], [2, 10, 4], [2, 8, 4]],
  [[3, 9, 4], [3, 7, 4], [4, 9, 2]],
];
await page.evaluate(({ melody, TEMPO }) => {
  const st = window.__guitarLab.store.getState(); const s = st.history.present; const song = structuredClone(s.song);
  const mb = song.masterBars[0]; song.masterBars = Array.from({ length: 3 }, () => structuredClone(mb));
  let id = 0;
  song.tracks = [{ ...song.tracks[0], program: 27, reverb: 0, amp: 'off', bars: melody.map((bar) => ({ voices: [{ beats: bar.map(([string, fret, duration]) => ({ id: 'm' + id++, duration, dots: 0, notes: [{ string, fret, effects: {} }], effects: {} })) }] })) }];
  song.tempo = TEMPO; song.reverb = 0;
  st.loadDocument({ ...s, song, cursor: { track: 0, bar: 0, voice: 0, beat: 0, string: 1 }, anchor: null }, null);
}, { melody, TEMPO });
await page.waitForTimeout(2500);
const expUrl = (await page.evaluate(() => performance.getEntriesByType('resource').map((e) => e.name).find((x) => x.includes('/src/audio/audioExport.ts')))) ?? '/src/audio/audioExport.ts';
const wav = await page.evaluate(async (u) => {
  const m = await import(u);
  const song = window.__guitarLab.store.getState().history.present.song;
  const a = await m.renderSong({ metronome: false, song, reverb: false });
  const w = m.encodeWav(a); let bin = ''; for (let i = 0; i < w.length; i += 0x8000) bin += String.fromCharCode(...w.subarray(i, i + 0x8000));
  return btoa(bin);
}, expUrl);
writeFileSync('/tmp/melodie.wav', Buffer.from(wav, 'base64'));
// Original : hauteurs et positions rythmiques (en croches).
const tuning = [64, 59, 55, 50, 45, 40];
const orig = []; let t = 0;
for (const bar of melody) for (const [s, f, d] of bar) { orig.push({ midi: tuning[s - 1] + f, at: t }); t += 8 / d; }

await page.locator('.menubar button', { hasText: 'Outils' }).click();
await page.locator('text=Transcrire un enregistrement').click();
await page.locator('input[type=file][aria-label="Fichier audio à transcrire"]').setInputFiles('/tmp/melodie.wav');
await page.waitForSelector('.piano-roll', { timeout: 30000 });
const tempoField = await page.locator('.transcribe-options input[type=number]').inputValue();
ok(Math.abs(Number(tempoField) - TEMPO) <= 2, `tempo retrouvé : ${tempoField} BPM (joué à ${TEMPO})`);
await page.locator('.transcribe-options input[type=number]').fill(String(TEMPO));
await page.screenshot({ path: '/tmp/transcribe.png' });
await page.locator('.modal footer button.primary').click();
await page.waitForTimeout(800);
const res = await page.evaluate(() => {
  const s = window.__guitarLab.store.getState().history.present.song;
  const t = s.tracks[s.tracks.length - 1];
  const out = []; let pos = 0;
  const ticks = (b) => (4 / b.duration) * (b.dots ? 1.5 : 1) * 2; // en croches
  for (const bar of t.bars) for (const b of bar.voices[0].beats) {
    for (const n of b.notes) if (!n.tie) out.push({ midi: t.tuning[n.string - 1] + t.capo + n.fret, at: pos, pos: `${n.string}/${n.fret}` });
    pos += ticks(b);
  }
  return { name: t.name, tracks: s.tracks.length, notes: out };
});
console.log('  original   :', orig.map((n) => `${n.midi}@${n.at}`).join(' '));
console.log('  transcrit  :', res.notes.map((n) => `${n.midi}@${n.at}`).join(' '));
console.log('  positions  :', res.notes.map((n) => n.pos).join(' '));
ok(res.tracks === 2 && res.name.startsWith('Transcription'), `nouvelle piste « ${res.name} »`);
ok(JSON.stringify(res.notes.map((n) => n.midi)) === JSON.stringify(orig.map((n) => n.midi)), `toutes les hauteurs justes (${res.notes.length}/${orig.length})`);
ok(JSON.stringify(res.notes.map((n) => n.at)) === JSON.stringify(orig.map((n) => n.at)), 'rythme exact');
ok(errors.length === 0, `aucune erreur ${errors.join(' | ')}`);
await browser.close();
