// Collaboration sans serveur : commentaires sur les mesures, historique des versions, fusion d'une copie reçue.
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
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
await page.waitForTimeout(2500);
const song = () => page.evaluate(() => window.__guitarLab.store.getState().history.present.song);
const notes = (s) => s.tracks.reduce((n, t) => n + t.bars.reduce((m, b) => m + b.voices.reduce((k, v) => k + v.beats.reduce((j, x) => j + x.notes.length, 0), 0), 0), 0);

// --- Commentaires
const host = page.locator('.score-host');
const box = await host.boundingBox();
await page.mouse.click(box.x + 120, box.y + 120, { button: 'right' });
await page.locator('.context-menu, [role=menu]').locator('text=/Commenter la mesure/').click();
await page.locator('textarea[aria-label^="Commentaire sur la mesure"]').fill('Ici on ralentit ?');
await page.locator('input[aria-label="Votre nom"]').fill('Simon');
await page.locator('.comment-new button[type=submit]').click();
let s = await song();
ok(s.comments?.length === 1 && s.comments[0].author === 'Simon', `commentaire ajouté : « ${s.comments?.[0]?.text} » par ${s.comments?.[0]?.author}`);
await page.waitForTimeout(800);
ok(await page.locator('.bar-comment').count() === 1, 'bulle 💬 au-dessus de la mesure');
await page.locator('.comment button', { hasText: 'Répondre' }).click();
await page.locator('textarea[aria-label="Réponse"]').fill('Oui, à 80 BPM');
await page.locator('.comment button[type=submit]', { hasText: 'Répondre' }).click();
s = await song();
ok(s.comments[0].replies?.[0]?.text === 'Oui, à 80 BPM', 'réponse enregistrée');
const prefsName = await page.evaluate(() => window.__guitarLab.store.getState().authorName);
ok(prefsName === 'Simon', 'nom mémorisé pour les prochains commentaires');
await page.locator('.comments-panel').screenshot({ path: '/tmp/comments.png' });

// --- Historique des versions
await page.keyboard.press('Control+s');
await page.waitForTimeout(600);
const before = notes(await song());
// Une note de plus, puis nouvel enregistrement.
await page.evaluate(() => { const st = window.__guitarLab.store.getState(); const sg = structuredClone(st.history.present.song); sg.tracks[0].bars[0].voices[0].beats.unshift({ id: 'zz', duration: 4, dots: 0, notes: [{ string: 1, fret: 5, effects: {} }], effects: {} }); st.edit(() => ({ ...st.history.present, song: sg })); });
await page.keyboard.press('Control+s');
await page.waitForTimeout(600);
const after = notes(await song());
await page.locator('.menubar button', { hasText: 'Fichier' }).click();
await page.locator('text=Historique des versions…').click();
await page.waitForSelector('.versions-list li');
const rows = await page.locator('.versions-list li').count();
ok(rows === 2, `2 versions gardées (enregistrements) : ${rows}`);
await page.screenshot({ path: '/tmp/versions.png' });
await page.locator('.versions-list li').nth(1).locator('button', { hasText: 'Restaurer' }).click();
await page.waitForTimeout(500);
ok(notes(await song()) === before && after === before + 1, `version précédente restaurée (${after} → ${notes(await song())} notes)`);
await page.keyboard.press('Control+z');
await page.waitForTimeout(300);
ok(notes(await song()) === after, 'Ctrl+Z annule la restauration');
await page.locator('.menubar button', { hasText: 'Fichier' }).click();
await page.locator('text=Historique des versions…').click();
await page.waitForSelector('.versions-list li');
const kinds = await page.locator('.v-meta').allTextContents();
ok(kinds.some((k) => k.includes('Avant restauration')), 'l’état d’avant la restauration est gardé dans l’historique');
await page.locator('.modal header button[aria-label=Fermer]').click();

// --- Fusion d'une copie reçue (le bassiste répond et ajoute un commentaire)
const received = await page.evaluate(() => {
  const sg = structuredClone(window.__guitarLab.store.getState().history.present.song);
  sg.comments[0].replies.push({ author: 'Léa', text: 'Je suis d’accord', at: Date.now() });
  if (!sg.masterBars[1].id) sg.masterBars[1].id = 'mb-lea';
  sg.comments.push({ id: 'c-lea', barId: sg.masterBars[1].id, author: 'Léa', text: 'Basse en octaves ici', at: Date.now() });
  return JSON.stringify({ app: 'guitar-lab', formatVersion: sg.formatVersion, savedAt: new Date().toISOString(), song: sg });
});
writeFileSync('/tmp/recu.glab', received);
await page.locator('.menubar button', { hasText: 'Fichier' }).click();
await page.locator('text=Partager…').click();
await page.screenshot({ path: '/tmp/share.png' });
const chooser = page.waitForEvent('filechooser');
await page.locator('button', { hasText: 'Ajouter les commentaires d’une copie reçue' }).click();
await (await chooser).setFiles('/tmp/recu.glab');
await page.waitForTimeout(800);
s = await song();
const toast = await page.locator('.toast').textContent().catch(() => '');
ok(s.comments.length === 2 && s.comments[0].replies.length === 2, `fusion : ${s.comments.length} commentaires, ${s.comments[0].replies.length} réponses — « ${toast} »`);
ok(await page.locator('.bar-comment').count() === 2, 'deux mesures commentées dans la partition');
ok(errors.length === 0, `aucune erreur ${errors.join(' | ')}`);
await browser.close();
