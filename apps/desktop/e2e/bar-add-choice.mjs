// Boutons + et − d'une mesure : choix « toutes les pistes » ou « cette piste seulement », Ctrl+Z.
import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const page = await browser.newPage({ locale: 'fr-FR', viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto('http://localhost:1420/');
await page.evaluate(() => { localStorage.clear(); localStorage.setItem('guitar-lab:prefs', JSON.stringify({ welcomeDone: true })); });
await page.reload();
await page.waitForSelector('.at-surface');
const G = () => window.__guitarLab.store.getState();
// Deux pistes, une note en mesure 2 de chacune pour suivre les décalages.
await page.evaluate(() => {
  const st = window.__guitarLab.store.getState();
  st.edit((s) => {
    const song = structuredClone(s.song);
    const t2 = structuredClone(song.tracks[0]); t2.id = 't2'; t2.name = 'Basse test'; song.tracks.push(t2);
    for (const t of song.tracks) t.bars[1].voices[0].beats = [{ id: 'x' + t.id, duration: 1, dots: 0, notes: [{ string: 1, fret: 7, effects: {} }], effects: {} }];
    return { ...s, song };
  });
});
await page.waitForTimeout(1500);
const state = () => page.evaluate(() => { const s = window.__guitarLab.store.getState().history.present.song; return { bars: s.masterBars.length, t0: s.tracks[0].bars.findIndex((b) => b.voices[0].beats.some((x) => x.notes.length)), t1: s.tracks[1].bars.findIndex((b) => b.voices[0].beats.some((x) => x.notes.length)) }; });
const before = await state();
let ok = true;
const check = (label, cond, v) => { console.log((cond ? 'OK   ' : 'ÉCHEC') + ' ' + label, JSON.stringify(v)); if (!cond) ok = false; };
// Choix 1 : toutes les pistes, sur la mesure 1.
await page.locator('.bar-tool.add').first().click();
await page.waitForSelector('.bar-add-menu');
await page.screenshot({ path: '/tmp/bar-add-menu.png' });
await page.click('.bar-add-menu button:has-text("toutes les pistes")');
await page.waitForTimeout(600);
let v = await state();
check('toutes les pistes : les deux pistes décalées', v.t0 === 2 && v.t1 === 2 && v.bars === before.bars + 1, v);
await page.keyboard.press('Control+z'); await page.waitForTimeout(500);
v = await state();
check('Ctrl+Z', v.t0 === 1 && v.t1 === 1 && v.bars === before.bars, v);
// Choix 2 : cette piste seulement.
await page.locator('.bar-tool.add').first().click();
await page.click('.bar-add-menu button:has-text("seulement")');
await page.waitForTimeout(600);
v = await state();
check('cette piste seulement : seule la piste affichée décalée', v.t0 === 2 && v.t1 === 1, v);
// Échap ferme le menu sans rien faire.
await page.locator('.bar-tool.add').first().click();
await page.keyboard.press('Escape'); await page.waitForTimeout(300);
check('Échap ferme le menu', (await page.locator('.bar-add-menu').count()) === 0, null);
// − : Ctrl+Z pour revenir à l'état initial, puis suppression de la mesure 1.
await page.keyboard.press('Control+z'); await page.waitForTimeout(500);
v = await state();
check('retour à l’état initial', v.t0 === 1 && v.t1 === 1, v);
await page.locator('.bar-tool:not(.add)').first().click();
await page.waitForSelector('.bar-add-menu');
await page.screenshot({ path: '/tmp/bar-del-menu.png' });
await page.click('.bar-add-menu button:has-text("seulement")');
await page.waitForTimeout(600);
v = await state();
check('− cette piste seulement : seule la piste affichée recule (la dernière mesure, vide partout, est retirée)', v.t0 === 0 && v.t1 === 1 && v.bars === before.bars - 1, v);
await page.keyboard.press('Control+z'); await page.waitForTimeout(500);
await page.locator('.bar-tool:not(.add)').first().click();
await page.click('.bar-add-menu button:has-text("toutes les pistes")');
await page.waitForTimeout(600);
v = await state();
check('− toutes les pistes : les deux pistes reculent', v.t0 === 0 && v.t1 === 0 && v.bars === before.bars - 1, v);
await page.keyboard.press('Control+z'); await page.waitForTimeout(500);
v = await state();
check('Ctrl+Z', v.t0 === 1 && v.t1 === 1 && v.bars === before.bars, v);
// « Avant la mesure 1 » : toutes les pistes, puis cette piste seulement (on part de l'état initial).
v = await state();
check('retour à l’état initial (avant)', v.t0 === 1 && v.t1 === 1, v);
const menuText = async () => { await page.locator('.bar-tool.add').first().click(); await page.waitForSelector('.bar-add-menu'); return page.locator('.bar-add-menu').textContent(); };
const txt = await menuText();
check('le menu + propose « Après » et « Avant »', /Après la mesure 1/.test(txt) && /Avant la mesure 1/.test(txt), txt);
await page.screenshot({ path: '/tmp/bar-add-before.png' });
await page.locator('.bar-add-group').nth(1).locator('button:has-text("toutes les pistes")').click();
await page.waitForTimeout(600);
v = await state();
const cur = await page.evaluate(() => window.__guitarLab.store.getState().history.present.cursor.bar);
check('avant la mesure 1, toutes les pistes : tout recule d’une mesure, curseur sur la nouvelle', v.t0 === 2 && v.t1 === 2 && v.bars === before.bars + 1 && cur === 0, { ...v, cur });
await page.keyboard.press('Control+z'); await page.waitForTimeout(500);
await menuText();
await page.locator('.bar-add-group').nth(1).locator('button:has-text("seulement")').click();
await page.waitForTimeout(600);
v = await state();
check('avant la mesure 1, cette piste seulement', v.t0 === 2 && v.t1 === 1, v);
await page.keyboard.press('Control+z'); await page.waitForTimeout(500);
// Clic droit → « Insérer une mesure avant (toutes les pistes) ».
await page.evaluate(() => window.__guitarLab.store.getState().nav((s) => ({ ...s, cursor: { ...s.cursor, bar: 0, beat: 0 }, anchor: null })));
await page.evaluate(() => import('/src/app/actions.ts').then((m) => m.runAction('bar.insertBeforeAll')));
await page.waitForTimeout(600);
v = await state();
check('action « insérer une mesure avant (toutes les pistes) »', v.t0 === 2 && v.t1 === 2, v);
await browser.close();
console.log('erreurs :', errors.length ? errors.join(' | ') : 'aucune');
console.log(ok && !errors.length ? 'OK' : 'ÉCHEC');
