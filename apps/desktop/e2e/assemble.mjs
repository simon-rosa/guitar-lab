// Assembler deux morceaux : modes rapides, bloc par bloc, routage des pistes, Ctrl+Z.
import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const page = await browser.newPage({ locale: 'fr-FR', viewport: { width: 1366, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const ok = (c, l) => { console.log(c ? '✓' : '✗', l); if (!c) process.exitCode = 1; };
await page.addInitScript(() => localStorage.setItem('guitar-lab:prefs', JSON.stringify({ welcomeDone: true })));
await page.goto('http://localhost:1420/');
await page.evaluate(() => indexedDB.deleteDatabase('guitar-lab'));
await page.reload();
await page.waitForFunction(() => window.__guitarLab?.store, null, { timeout: 30000 });
await page.waitForTimeout(2000);
const libUrl = (await page.evaluate(() => performance.getEntriesByType('resource').map((e) => e.name).find((x) => x.includes('/src/app/library.ts')))) ?? '/src/app/library.ts';
// A (ouvert) : « Couplet », 3 mesures, guitare. B (Mes morceaux) : « Solo », 4 mesures, guitare + basse, 90 BPM, 2 sections.
await page.evaluate(async (u) => {
  const st = window.__guitarLab.store.getState(); const s = st.history.present;
  const mk = (title, bars, base, extra) => {
    const song = structuredClone(s.song); song.meta.title = title; song.tempo = extra.tempo ?? 120;
    const mb = song.masterBars[0]; song.masterBars = Array.from({ length: bars }, () => ({ ...structuredClone(mb), section: undefined }));
    const bar = (f, str = 1) => ({ voices: [{ beats: [{ id: 'x' + Math.random(), duration: 1, dots: 0, notes: [{ string: str, fret: f, effects: {} }], effects: {} }] }] });
    song.tracks = [{ ...structuredClone(s.song.tracks[0]), id: title + 'g', name: 'Guitare', bars: Array.from({ length: bars }, (_, i) => bar(base + i)) }];
    if (extra.bass) song.tracks.push({ ...structuredClone(s.song.tracks[0]), id: title + 'b', name: 'Basse', kind: 'bass', program: 33, tuning: [43, 38, 33, 28], bars: Array.from({ length: bars }, (_, i) => bar(i, 3)) });
    for (const [i, t] of Object.entries(extra.sections ?? {})) song.masterBars[i].section = { marker: '', text: t };
    return song;
  };
  const B = mk('Solo', 4, 10, { tempo: 90, bass: true, sections: { 0: 'Montée', 2: 'Final' } });
  await (await import(u)).saveToLibrary(B, null);
  const A = mk('Couplet', 3, 0, {});
  st.loadDocument({ ...s, song: A, cursor: { track: 0, bar: 0, voice: 0, beat: 0, string: 1 }, anchor: null }, null);
}, libUrl);
await page.waitForTimeout(800);
const result = () => page.evaluate(() => { const s = window.__guitarLab.store.getState().history.present.song; return { bars: s.masterBars.length, tracks: s.tracks.map((t) => t.name), frets: s.tracks.map((t) => t.bars.map((b) => b.voices[0]?.beats.find((x) => x.notes.length)?.notes[0]?.fret ?? '-').join(',')), tempo2: s.masterBars.map((m) => m.tempo ?? '').join(','), sections: s.masterBars.map((m) => m.section?.text ?? '').join('|') }; });
const openDialog = async () => {
  await page.locator('.menubar button', { hasText: 'Fichier' }).click();
  await page.locator('text=Assembler avec un autre morceau…').click();
  await page.waitForTimeout(400);
  await page.locator('select[aria-label="Choisir dans Mes morceaux"]').selectOption({ label: 'Solo (4 mesures)' });
  await page.waitForSelector('.assemble-modes');
};

// 1) Couplet puis Solo, pistes à part (par défaut).
await openDialog();
const summary = await page.locator('.assemble-summary').textContent();
ok(/7 mesures, 3 pistes/.test(summary), `résumé avant d’assembler : « ${summary.trim()} »`);
await page.screenshot({ path: '/tmp/assemble.png' });
await page.locator('.modal footer button.primary').click();
await page.waitForTimeout(500);
let r = await result();
console.log('  ', JSON.stringify(r));
ok(r.bars === 7 && r.tracks.length === 3 && r.frets[0] === '0,1,2,-,-,-,-' && r.frets[1] === '-,-,-,10,11,12,13', 'Couplet puis Solo, pistes séparées');
ok(r.tempo2.split(',')[3] === '90' && r.sections.split('|')[3] === 'Montée', 'tempo du Solo et sa section repris au bon endroit');
await page.keyboard.press('Control+z');
await page.waitForTimeout(300);
ok((await result()).bars === 3, 'Ctrl+Z annule l’assemblage');

// 2) Solo puis Couplet, tout dans les pistes du Couplet (la basse reste à part : pas d'équivalent).
await openDialog();
await page.locator('.mode-card', { hasText: 'puis « Couplet »' }).click();
await page.locator('button', { hasText: 'Tout dans les pistes de « Couplet »' }).click();
await page.locator('.modal footer button.primary').click();
await page.waitForTimeout(500);
r = await result();
ok(r.tracks.length === 2 && r.frets[0] === '10,11,12,13,0,1,2', `Solo puis Couplet dans la guitare du Couplet (${r.frets[0]}) ; pistes : ${r.tracks.join(', ')}`);
await page.keyboard.press('Control+z');

// 3) Bloc par bloc : Final du Solo d'abord, puis le Couplet joué avec la Montée ; basse ignorée.
await openDialog();
await page.locator('.mode-card', { hasText: 'Bloc par bloc' }).click();
const labels = await page.locator('.block-label').allTextContents();
ok(labels.join(' / ') === 'Début (m. 1–3) / Montée (m. 1–2) / Final (m. 3–4)', `blocs proposés : ${labels.join(' / ')}`);
// Ordre voulu : Final, Début, Montée (en même temps que Début).
await page.locator('.block-list li').nth(2).locator('button[aria-label=Monter]').click();
await page.locator('.block-list li').nth(1).locator('button[aria-label=Monter]').click();
await page.locator('.block-list li').nth(2).locator('select').selectOption('together');
await page.locator('select[aria-label="Destination de la piste Basse"]').selectOption('ignore');
await page.screenshot({ path: '/tmp/assemble-blocks.png' });
await page.locator('.modal footer button.primary').click();
await page.waitForTimeout(500);
r = await result();
console.log('  ', JSON.stringify(r));
ok(r.tracks.length === 2 && r.frets[0] === '-,-,0,1,2' && r.frets[1] === '12,13,10,11,-', 'Final, puis Couplet + Montée en même temps, basse ignorée');
ok(errors.length === 0, `aucune erreur ${errors.join(' | ')}`);
await browser.close();
