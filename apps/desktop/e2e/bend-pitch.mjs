// Mesure la hauteur réelle des bends (avec /tmp/pitch.py) : chaque bend doit monter vite puis tenir.
// Rend en audio une note tenue avec bend (et sans), pour mesurer la hauteur dans le temps.
import { chromium } from 'playwright';
import fs from 'node:fs';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const page = await browser.newPage({ locale: 'fr-FR' });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto('http://localhost:1420/');
await page.evaluate(() => { localStorage.clear(); localStorage.setItem('guitar-lab:prefs', JSON.stringify({ welcomeDone: true })); });
await page.reload();
await page.waitForFunction(() => window.__guitarLab?.player?.soundStatus?.loadedEvents > 0, null, { timeout: 40000 });
const PROGRAM = Number(process.argv[2] ?? 27);
for (const [name, bend] of [['none', null], ['bend2', { type: 'bend', semitones: 2 }], ['bend4', { type: 'bend', semitones: 4 }], ['prebendrel', { type: 'pre-bend-release', semitones: 2 }], ['bendrel', { type: 'bend-release', semitones: 2 }]]) {
  await page.evaluate(([bend, program]) => {
    const st = window.__guitarLab.store.getState();
    const s = st.history.present;
    const song = structuredClone(s.song);
    song.masterBars = song.masterBars.slice(0, 1);
    song.tracks = [song.tracks[0]];
    song.tracks[0].program = program;
    // Ronde, corde 3 frette 7 (ré, 293,7 Hz sonnant… guitare transposée d'une octave : 146,8 Hz).
    song.tracks[0].bars = [{ voices: [{ beats: [{ id: 'x', duration: 1, dots: 0, notes: [{ string: 3, fret: 7, effects: bend ? { bend } : {} }], effects: {} }] }] }];
    st.loadDocument({ ...s, song }, null);
  }, [bend, PROGRAM]);
  await page.waitForTimeout(1500);
  const b64 = await page.evaluate(async () => {
    const m = await import('/src/audio/audioExport.ts');
    const a = await m.renderSong({ metronome: false, reverb: false, song: window.__guitarLab.store.getState().history.present.song });
    const bytes = m.encodeWav(a);
    let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(s);
  });
  fs.writeFileSync(`/tmp/bend-${name}.wav`, Buffer.from(b64, 'base64'));
}
console.log('erreurs:', errors);
await browser.close();
