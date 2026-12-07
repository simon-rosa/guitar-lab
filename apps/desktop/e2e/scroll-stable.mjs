// La partition ne doit pas défiler toute seule quand on modifie une note visible
// (frette tapée, durée changée, note effacée), en vue normale, en conducteur et en écran partagé.
import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const page = await browser.newPage({ locale: 'fr-FR', viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
const ok = (c, l, v) => { console.log(c ? '✓' : '✗', l, v === undefined ? '' : JSON.stringify(v)); if (!c) process.exitCode = 1; };
await page.addInitScript(() => localStorage.setItem('guitar-lab:prefs', JSON.stringify({ welcomeDone: true })));
await page.goto('http://localhost:1420/');
await page.waitForSelector('.at-surface');
await page.evaluate(() => {
  const st = window.__guitarLab.store.getState(); const s = st.history.present; const song = structuredClone(s.song);
  const mb = song.masterBars[0]; song.masterBars = Array.from({ length: 48 }, (_, i) => ({ ...structuredClone(mb), id: 'm' + i }));
  const mk = (i) => ({ voices: [{ beats: [0, 1, 2, 3].map((k) => ({ id: `b${i}-${k}`, duration: 4, dots: 0, notes: [{ string: 2 + (k % 3), fret: (i + k) % 10, effects: {} }], effects: {} })) }] });
  const base = song.tracks[0];
  song.tracks = [0, 1].map((t) => ({ ...structuredClone(base), id: 't' + t, name: t ? 'Basse' : 'Guitare', channel: t + 1, bars: Array.from({ length: 48 }, (_, i) => mk(i + t)) }));
  st.loadDocument({ ...s, song, cursor: { track: 0, bar: 0, voice: 0, beat: 0, string: 2 }, anchor: null }, null);
});
await page.waitForTimeout(2500);
// Échantillonne scrollTop pendant une action (toutes les 16 ms) : détecte aussi les sauts passagers.
const watch = async (sel, action, ms = 1500) => {
  await page.evaluate((sel) => {
    const el = document.querySelectorAll('.score-scroll')[sel];
    window.__samples = [el.scrollTop];
    window.__sampler = setInterval(() => window.__samples.push(el.scrollTop), 16);
  }, sel);
  await action();
  await page.waitForTimeout(ms);
  return page.evaluate(() => { clearInterval(window.__sampler); return window.__samples.map(Math.round); });
};
const jump = (s) => Math.max(...s.map((x) => Math.abs(x - s[0])));
const clickBeat = async (bar, beat) => {
  const p = await page.evaluate(({ bar, beat }) => {
    const host = document.querySelector('.score-pane .score-host').getBoundingClientRect();
    const b = window.__guitarLab.player.cursorBounds({ track: window.__guitarLab.store.getState().history.present.cursor.track, bar, voice: 0, beat, string: 3 });
    return b ? { x: host.left + b.beat.x + b.beat.w / 2, y: host.top + b.stringY } : null;
  }, { bar, beat });
  await page.mouse.click(p.x, p.y);
  await page.waitForTimeout(500);
  await page.keyboard.press('Escape');
};
async function scenario(label, sel = 0) {
  // Défilement au milieu du morceau, clic sur une note visible.
  await page.evaluate((sel) => document.querySelectorAll('.score-scroll')[sel].scrollTo({ top: 700 }), sel);
  await page.waitForTimeout(500);
  const bar = await page.evaluate((sel) => {
    const el = document.querySelectorAll('.score-scroll')[sel];
    const eng = sel ? window.__guitarLabSide : window.__guitarLab.player;
    const tr = sel ? window.__guitarLab.store.getState().split.tracks[1] : window.__guitarLab.store.getState().history.present.cursor.track;
    for (let b = 0; b < 48; b++) { const r = eng.barRect(tr, b); if (r && r.staffY > el.scrollTop + 60 && r.staffY + r.staffH < el.scrollTop + el.clientHeight - 140) return b; }
    return -1;
  }, sel);
  if (bar < 0) return ok(false, `${label} : aucune note visible pour le test`);
  if (sel === 0) await clickBeat(bar, 1);
  else {
    const p = await page.evaluate((bar) => { const host = document.querySelectorAll('.score-host')[1].getBoundingClientRect(); const r = window.__guitarLabSide.barRect(window.__guitarLab.store.getState().split.tracks[1], bar); return { x: host.left + r.x + r.w * 0.35, y: host.top + r.staffY + 2 }; }, bar);
    await page.mouse.click(p.x, p.y); await page.waitForTimeout(500); await page.keyboard.press('Escape');
  }
  await page.waitForTimeout(800);
  const cur = await page.evaluate(() => window.__guitarLab.store.getState().history.present.cursor);
  ok(cur.bar === bar, `${label} : le clic place le curseur sur la note cliquée`, { visée: bar + 1, curseur: cur.bar + 1 });
  for (const [name, act] of [['frette tapée', () => page.keyboard.press('7')], ['durée changée (croche)', () => page.keyboard.press('Control+3').catch(() => {})], ['note effacée', () => page.keyboard.press('Delete')], ['annuler', () => page.keyboard.press('Control+z')]]) {
    const s = await watch(sel, act);
    const others = sel === 0 ? null : await page.evaluate(() => Math.round(document.querySelectorAll('.score-scroll')[0].scrollTop));
    ok(jump(s) <= 4, `${label} — ${name} : pas de défilement`, { saut: jump(s), début: s[0], fin: s[s.length - 1], ...(others !== null ? { gauche: others } : {}) });
  }
}
await scenario('vue normale');
// Note en bas de l'écran : la barre de cases s'ouvre au-dessus, la partition ne défile pas.
{
  await page.evaluate(() => document.querySelector('.score-scroll').scrollTo({ top: 400 }));
  await page.waitForTimeout(500);
  const p = await page.evaluate(() => {
    const el = document.querySelector('.score-scroll'); const host = document.querySelector('.score-host').getBoundingClientRect();
    const tr = window.__guitarLab.store.getState().history.present.cursor.track; let last = null;
    for (let b = 0; b < 48; b++) { const r = window.__guitarLab.player.barRect(tr, b); if (r && r.staffY > el.scrollTop + 100 && r.staffY + r.staffH < el.scrollTop + el.clientHeight - 5) last = b; }
    const c = window.__guitarLab.player.cursorBounds({ track: tr, bar: last, voice: 0, beat: 0, string: 3 });
    return { x: host.left + c.beat.x + c.beat.w / 2, y: host.top + c.stringY, staffTop: host.top + c.beat.y };
  });
  const s = await watch(0, () => page.mouse.click(p.x, p.y));
  const pk = await page.locator('.fret-picker').boundingBox();
  ok(jump(s) <= 4 && pk && pk.y + pk.height <= p.staffTop + 2, 'note en bas d’écran : pas de défilement, barre de cases au-dessus', { saut: jump(s), barre: pk && Math.round(pk.y + pk.height), portée: Math.round(p.staffTop) });
  const fret = page.locator('.fret-picker .fret-grid button').nth(5);
  const s2 = await watch(0, () => fret.click());
  ok(jump(s2) <= 4, 'case choisie dans la barre : pas de défilement', { saut: jump(s2) });
  await page.keyboard.press('Escape');
}
await page.evaluate(() => window.__guitarLab.store.getState().setPrefs({ showAllTracks: true }));
await page.waitForTimeout(2000);
await scenario('conducteur');
await page.evaluate(() => window.__guitarLab.store.getState().setPrefs({ showAllTracks: false }));
await page.waitForTimeout(1500);
await page.keyboard.press('Control+Shift+D');
await page.waitForTimeout(2500);
await scenario('écran partagé, volet gauche', 0);
await scenario('écran partagé, volet droit', 1);
ok(errors.length === 0, 'aucune erreur', errors);
await browser.close();
