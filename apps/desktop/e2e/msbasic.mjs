// Instruments MuseScore : chaque famille (guitares, basses, claviers, cordes d'orchestre, batterie) se charge à la demande,
// est audible et sans valeur invalide, et deux instruments différents ne sonnent pas pareil.
import { chromium } from 'playwright';
const URL = process.env.URL || 'http://localhost:1420/';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
let ok = true;
const check = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) ok = false; };
const errors = [];
async function render(program, kind, notes) {
  const page = await browser.newPage({ locale: 'fr-FR' });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(URL);
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem('guitar-lab:prefs', JSON.stringify({ welcomeDone: true })); });
  await page.reload();
  await page.waitForFunction(() => window.__guitarLab?.player?.soundStatus?.loadedEvents > 0, null, { timeout: 40000 });
  await page.evaluate(([program, kind, notes]) => {
    const st = window.__guitarLab.store.getState();
    const s = st.history.present;
    const song = structuredClone(s.song);
    const t = song.tracks[0];
    t.program = program; t.kind = kind;
    t.bars[0].voices[0].beats = notes.map((n, i) => ({ id: 'n' + i, duration: 4, dots: 0, notes: [{ string: n[0], fret: n[1], effects: {} }], effects: {} }));
    st.edit((c) => ({ ...c, song }));
  }, [program, kind, notes]);
  await page.waitForFunction(() => window.__guitarLab.player.soundStatus.musescore.length + window.__guitarLab.player.soundStatus.musescoreMissing.length > 0, null, { timeout: 30000 });
  await page.waitForTimeout(5000);
  const r = await page.evaluate(async () => {
    const m = await import('/src/audio/audioExport.ts');
    const a = await m.renderSong({ metronome: false, reverb: false, normalize: true, song: window.__guitarLab.store.getState().history.present.song });
    const n = Math.min(a.left.length, 44100 * 3);
    let e = 0, nan = 0; const out = [];
    for (let i = 0; i < n; i += 11) { out.push(a.left[i]); e += a.left[i] ** 2; if (Number.isNaN(a.left[i])) nan++; }
    return { rms: Math.sqrt(e / out.length), nan, samples: out.slice(0, 12000), status: window.__guitarLab.player.soundStatus.musescore.join(',') + '|' + window.__guitarLab.player.soundStatus.musescoreMissing.join(',') };
  });
  await page.close();
  return r;
}
const diff = (a, b) => { let d = 0, n = 0; const L = Math.min(a.length, b.length); for (let i = 0; i < L; i++) { d += (a[i] - b[i]) ** 2; n += a[i] ** 2 + b[i] ** 2; } return d / (n || 1); };
const CASES = [
  [24, 'guitar', 'nylon'], [25, 'guitar', 'folk acier'], [27, 'guitar', 'électrique claire'], [28, 'guitar', 'étouffée'], [29, 'guitar', 'saturée'], [30, 'guitar', 'distorsion'],
  [0, 'keys', 'piano'], [33, 'bass', 'basse doigts'], [48, 'keys', 'cordes (ensemble)'], [45, 'keys', 'cordes pizzicato'], [27, 'drums', 'batterie'],
];
const seen = [];
for (const [program, kind, label] of CASES) {
  const notes = kind === 'bass' ? [[3, 3], [3, 5], [2, 5], [3, 3]] : kind === 'drums' ? [[1, 36], [1, 38], [1, 42], [1, 38]] : [[3, 5], [2, 5], [1, 3], [2, 5]];
  const r = await render(program, kind, notes);
  console.log(`${label}: ${r.status}`);
  check(r.nan === 0 && r.rms > 0.02, `${label} : son valide (rms ${r.rms.toFixed(3)})`);
  check(!r.status.split('|')[1], `${label} : aucun fichier d'instrument absent`);
  for (const [l, o] of seen) if (l !== label && kind !== 'drums' && o.kind === kind && diff(r.samples, o.samples) < 0.05) check(false, `${label} sonne comme ${l}`);
  seen.push([label, { kind, samples: r.samples }]);
}
check(errors.length === 0, 'aucune erreur de page ' + errors.join(' | '));
await browser.close();
process.exit(ok ? 0 : 1);
