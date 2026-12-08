// Instruments MuseScore : chargés à la demande, audibles (différents de la banque de base), sans erreur.
import { chromium } from 'playwright';
const URL = process.env.URL || 'http://localhost:1420/';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
let ok = true;
const check = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) ok = false; };
const errors = [];
async function render(basic, program, kind, notes) {
  const page = await browser.newPage({ locale: 'fr-FR' });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(URL);
  await page.evaluate((b) => { localStorage.clear(); localStorage.setItem('guitar-lab:prefs', JSON.stringify({ welcomeDone: true })); if (b) localStorage.setItem('guitar-lab:basic-sounds', '1'); }, basic);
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
  if (!basic) await page.waitForFunction(() => window.__guitarLab.player.soundStatus.musescore.length + window.__guitarLab.player.soundStatus.musescoreMissing.length > 0, null, { timeout: 30000 });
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
const CASES = [[28, 'guitar', 'muted'], [0, 'keys', 'piano'], [33, 'bass', 'basse']];
for (const [program, kind, label] of CASES) {
  const notes = kind === 'bass' ? [[3, 3], [3, 5], [2, 5], [3, 3]] : [[3, 5], [2, 5], [1, 3], [2, 5]];
  const ms = await render(false, program, kind, notes);
  const base = await render(true, program, kind, notes);
  console.log(`${label}: ${ms.status}`);
  check(ms.nan === 0 && ms.rms > 0.02, `${label} : son valide (rms ${ms.rms.toFixed(3)})`);
  check(diff(ms.samples, base.samples) > 0.2, `${label} : différent de la banque de base (écart ${diff(ms.samples, base.samples).toFixed(2)})`);
}
check(errors.length === 0, 'aucune erreur de page ' + errors.join(' | '));
await browser.close();
process.exit(ok ? 0 : 1);
