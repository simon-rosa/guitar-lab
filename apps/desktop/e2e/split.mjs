// Écran partagé : deux pistes côte à côte, édition dans chaque volet, défilement synchronisé,
// lecture (son dans le volet gauche, mesure jouée surlignée à droite), fermeture sans recharger les sons.
import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ locale: 'fr-FR', viewport: { width: 1600, height: 950 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto('http://localhost:1420/');
await page.evaluate(() => { localStorage.clear(); localStorage.setItem('guitar-lab:prefs', JSON.stringify({ welcomeDone: true })); });
await page.reload();
await page.waitForSelector('.at-surface');
let ok = true;
const check = (label, cond, v) => { console.log((cond ? 'OK   ' : 'ÉCHEC') + ' ' + label, v === undefined ? '' : JSON.stringify(v)); if (!cond) ok = false; };
// Morceau : guitare et basse, 32 mesures, notes différentes pour les reconnaître.
await page.evaluate(() => {
  const st = window.__guitarLab.store.getState();
  st.edit((s) => {
    const song = structuredClone(s.song);
    const mkBar = (fret) => ({ voices: [{ beats: [0, 1, 2, 3].map((k) => ({ id: 'b' + Math.random(), duration: 4, dots: 0, notes: [{ string: 3, fret: (fret + k) % 15, effects: {} }], effects: {} })) }] });
    const mb = song.masterBars[0];
    song.masterBars = Array.from({ length: 32 }, () => ({ ...structuredClone(mb), id: 'm' + Math.random() }));
    song.tracks[0].bars = Array.from({ length: 32 }, (_, i) => mkBar(i));
    const bass = structuredClone(song.tracks[0]);
    bass.id = 'bass'; bass.name = 'Basse'; bass.bars = Array.from({ length: 32 }, (_, i) => mkBar(i + 5)); bass.channel = 2;
    song.tracks.push(bass);
    return { ...s, song };
  });
});
await page.waitForTimeout(1500);
const soundEventsBefore = await page.evaluate(() => window.__guitarLab.player.soundStatus.loadedEvents);
await page.keyboard.press('Control+Shift+D');
await page.waitForSelector('.score-area.split .score-pane:nth-child(2) .at-surface');
await page.waitForTimeout(2500);
const heads = await page.locator('.pane-head select').evaluateAll((els) => els.map((e) => e.options[e.selectedIndex].text));
check('deux volets : Guitare à gauche, Basse à droite', heads.join('|') === 'Guitare|Basse', heads);
await page.screenshot({ path: '/tmp/split-1.png' });
// Clic dans le volet droit : le curseur passe sur la basse, le volet gauche garde la guitare.
const rightHost = page.locator('.score-pane:nth-child(2) .score-host');
const rb = await rightHost.boundingBox();
const target = await page.evaluate(() => { const r = window.__guitarLabSide.barRect(1, 1); return { x: r.x + r.w * 0.3, y: r.staffY + 2 }; });
await page.mouse.click(rb.x + target.x, rb.y + target.y);
await page.waitForTimeout(500);
let c = await page.evaluate(() => { const s = window.__guitarLab.store.getState(); return { track: s.history.present.cursor.track, bar: s.history.present.cursor.bar, split: s.split }; });
check('clic à droite : curseur sur la basse, mesure 2, volet droit actif', c.track === 1 && c.bar === 1 && c.split.focus === 1 && c.split.tracks.join() === '0,1', c);
check('sélecteur de case ouvert dans le volet droit', (await page.locator('.score-pane:nth-child(2) .fret-picker').count()) === 1 && (await page.locator('.score-pane:nth-child(1) .fret-picker').count()) === 0);
await page.keyboard.press('Escape');
await page.keyboard.press('9');
await page.waitForTimeout(800);
const fret = await page.evaluate(() => { const s = window.__guitarLab.store.getState().history.present; return s.song.tracks[1].bars[1].voices[0].beats.map((b) => b.notes[0]?.fret); });
check('frette tapée dans le volet droit écrite dans la basse', fret.includes(9), fret);
// Défilement synchronisé.
await page.evaluate(() => document.querySelectorAll('.score-scroll')[0].scrollTo({ top: 900 }));
await page.waitForTimeout(600);
let tops = await page.evaluate(() => [...document.querySelectorAll('.score-scroll')].map((e) => Math.round(e.scrollTop)));
check('défilement synchronisé : le volet droit suit', tops[1] > 600, tops);
await page.screenshot({ path: '/tmp/split-2.png' });
// Détachés : le droit ne suit plus.
await page.click('.pane-sync');
await page.evaluate(() => document.querySelectorAll('.score-scroll')[0].scrollTo({ top: 0 }));
await page.waitForTimeout(600);
tops = await page.evaluate(() => [...document.querySelectorAll('.score-scroll')].map((e) => Math.round(e.scrollTop)));
check('détachés : le volet droit reste en place', tops[0] === 0 && tops[1] > 600, tops);
await page.click('.pane-sync');
// Changer la piste d'un volet par son en-tête.
await page.selectOption('.score-pane:nth-child(1) .pane-head select', '1');
await page.waitForTimeout(800);
c = await page.evaluate(() => { const s = window.__guitarLab.store.getState(); return { track: s.history.present.cursor.track, tracks: s.split.tracks }; });
check('en-tête : basse dans les deux volets', c.tracks.join() === '1,1' && c.track === 1, c);
await page.selectOption('.score-pane:nth-child(1) .pane-head select', '0');
await page.waitForTimeout(800);
// Lecture : le son part, la mesure jouée est surlignée à droite.
await page.evaluate(() => document.querySelectorAll('.score-scroll')[0].scrollTo({ top: 0 }));
await page.keyboard.press('Home').catch(() => {});
await page.click('.transport button[title*="début"], .transport button:has-text("⏮")').catch(() => {});
await page.keyboard.press('Space');
await page.waitForTimeout(2500);
const playing = await page.evaluate(() => window.__guitarLab.store.getState().player);
const playBar = await page.locator('.score-pane:nth-child(2) .play-bar').count();
await page.keyboard.press('Space');
check('lecture en écran partagé, mesure jouée surlignée à droite', playing.playing && playBar === 1, { t: Math.round(playing.currentTime), playBar });
// Fermeture : un seul volet, sons pas rechargés.
await page.click('.pane-close');
await page.waitForTimeout(800);
const after = await page.evaluate(() => ({ panes: document.querySelectorAll('.score-pane').length, events: window.__guitarLab.player.soundStatus.loadedEvents, api: !!window.__guitarLab.player.api }));
check('fermeture : un volet, lecteur gardé, sons non rechargés', after.panes === 1 && after.api && after.events === soundEventsBefore, { ...after, before: soundEventsBefore });
console.log('erreurs :', errors.length ? errors.join(' | ') : 'aucune');
console.log(ok && !errors.length ? 'OK' : 'ÉCHEC');
await browser.close();
