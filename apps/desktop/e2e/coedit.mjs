// Co-rédaction : deux navigateurs, une salle ; chacun écrit dans une mesure, les deux voient tout.
import { chromium } from 'playwright';
const URL = process.env.URL || 'http://localhost:1420/';
const SERVER = process.env.COSERVER || 'ws://localhost:1299';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
let ok = true;
const check = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) ok = false; };
const errors = [];
async function open(name) {
  const ctx = await browser.newContext({ locale: 'fr-FR', viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(name + ': ' + e));
  await page.goto(URL);
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem('guitar-lab:prefs', JSON.stringify({ welcomeDone: true })); });
  await page.reload();
  await page.waitForSelector('.menubar');
  return page;
}
const A = await open('Alice');
const B = await open('Bob');
// Alice démarre.
await A.getByRole('button', { name: 'Fichier' }).click();
await A.getByText('Co-rédaction…').click();
await A.getByLabel('Votre nom').fill('Alice');
await A.getByLabel('Adresse du serveur').fill(SERVER);
await A.getByRole('button', { name: 'Démarrer la session' }).click();
await A.waitForSelector('input[aria-label="Invitation"]');
const invite = await A.inputValue('input[aria-label="Invitation"]');
check(invite.includes(encodeURIComponent(SERVER)) || invite.startsWith(SERVER + '/'), 'invitation : ' + invite);
await A.getByRole('button', { name: 'Fermer', exact: true }).last().click();
// Bob rejoint par l'invitation.
await B.getByRole('button', { name: 'Fichier' }).click();
await B.getByText('Co-rédaction…').click();
await B.getByLabel('Votre nom').fill('Bob');
await B.getByLabel('Invitation').fill(invite);
await B.getByRole('button', { name: 'Rejoindre' }).click();
await B.waitForSelector('.co-chip.connected');
await B.getByRole('button', { name: 'Fermer', exact: true }).last().click();
await A.waitForFunction(() => document.querySelector('.co-chip .co-count')?.textContent === '2', null, { timeout: 8000 });
check(true, 'deux participants vus par Alice');
// Alice écrit en mesure 1, Bob en mesure 3.
const setFret = (page, bar, fret) => page.evaluate(([bar, fret]) => {
  const st = window.__guitarLab.store.getState();
  const s = st.history.present;
  const song = structuredClone(s.song);
  song.tracks[0].bars[bar].voices[0].beats = [{ id: 'x' + Math.random(), duration: 4, dots: 0, notes: [{ string: 1, fret, effects: {} }], effects: {} }];
  st.edit((cur) => ({ ...cur, song }));
}, [bar, fret]);
await setFret(A, 0, 3);
await setFret(B, 2, 9);
await A.waitForTimeout(1200);
const read = (page) => page.evaluate(() => window.__guitarLab.store.getState().history.present.song.tracks[0].bars.map((b) => b.voices[0].beats[0]?.notes[0]?.fret ?? null));
const ra = await read(A), rb = await read(B);
console.log('Alice', JSON.stringify(ra), 'Bob', JSON.stringify(rb));
check(ra[0] === 3 && ra[2] === 9, 'Alice voit ses notes et celles de Bob');
check(rb[0] === 3 && rb[2] === 9, 'Bob voit ses notes et celles d’Alice');
check(JSON.stringify(ra) === JSON.stringify(rb), 'les deux morceaux sont identiques');
// Rafale : les deux écrivent en même temps dans des mesures différentes, avec des insertions de mesures.
for (let i = 0; i < 12; i++) {
  await Promise.all([setFret(A, 4, i), setFret(B, 6, 20 - i)]);
  if (i === 5) await A.evaluate(() => { const st = window.__guitarLab.store.getState(); const s = st.history.present; const song = structuredClone(s.song); song.masterBars.splice(7, 0, structuredClone(song.masterBars[0])); song.tracks.forEach((t) => t.bars.splice(7, 0, { voices: [{ beats: [] }] })); st.edit((c) => ({ ...c, song })); });
  await A.waitForTimeout(40);
}
await A.waitForTimeout(1500);
const fa = await read(A), fb = await read(B);
check(JSON.stringify(fa) === JSON.stringify(fb), 'après la rafale, les deux morceaux sont identiques');
check(fa.length === 9, 'la mesure insérée par Alice est chez les deux (' + fa.length + ' mesures)');
check(fa[4] === 11 && fa[6] === 9, 'dernières notes de chacun conservées ' + JSON.stringify(fa));
// Quitter.
await A.getByRole('button', { name: /Co-rédaction/ }).click();
await A.getByRole('button', { name: 'Quitter la session' }).click();
check((await A.locator('.co-chip').count()) === 0, 'Alice a quitté : plus de pastille');
check(errors.length === 0, 'aucune erreur de page ' + errors.join(' | '));
await browser.close();
process.exit(ok ? 0 : 1);
