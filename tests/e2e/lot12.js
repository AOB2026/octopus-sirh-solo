// Test de bout en bout du lot 12 : exports Excel et PDF, restreints à la portée de chaque rôle.
const { chromium } = require('playwright');
const BASE = 'http://localhost:3100', MDP = 'Octopus!2026';
const res = [];
const check = (nom, ok, d = '') => { res.push(ok); console.log((ok ? 'OK  ' : 'ÉCHEC ') + nom + (d ? ' — ' + d : '')); };
async function connecter(browser, email) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } }); const page = await ctx.newPage();
  await page.goto(BASE + '/login'); await page.fill('input[name=email]', email); await page.fill('input[name=motDePasse]', MDP);
  await page.click('button[type=submit]'); await page.waitForURL('**/accueil'); return { ctx, page };
}
const get = (c, url) => c.ctx.request.get(BASE + url);
(async () => {
  const browser = await chromium.launch();
  const rh = await connecter(browser, 'm.durand@entreprise.fr');
  await rh.page.goto(BASE + '/collaborateurs');
  check('Collaborateurs : boutons d\'export', (await rh.page.getByRole('link', { name: 'Exporter en Excel' }).count()) === 1 && (await rh.page.getByRole('link', { name: 'Exporter en PDF' }).count()) === 1);
  let r = await get(rh, '/api/export/collaborateurs?format=xlsx');
  let b = await r.body();
  check('Excel collaborateurs (RH)', r.status() === 200 && /spreadsheetml/.test(r.headers()['content-type']) && b.slice(0, 2).toString() === 'PK', `${b.length} octets`);
  r = await get(rh, '/api/export/collaborateurs?format=pdf'); b = await r.body();
  check('PDF collaborateurs (RH)', r.status() === 200 && b.slice(0, 5).toString() === '%PDF-');
  r = await get(rh, '/api/export/absences?format=xlsx'); check('Excel absences (RH)', r.status() === 200);
  r = await get(rh, '/api/export/pilotage?format=pdf'); check('PDF pilotage (RH)', r.status() === 200);
  r = await get(rh, '/api/export/inconnu?format=xlsx'); check('Type inconnu : 404', r.status() === 404);
  r = await get(rh, '/api/export/absences?format=docx'); check('Format inconnu : 404', r.status() === 404);
  await rh.page.goto(BASE + '/pilotage');
  check('Pilotage : boutons Excel et PDF', (await rh.page.getByRole('link', { name: 'Exporter en Excel' }).count()) === 1);

  const mg = await connecter(browser, 'a.francois@entreprise.fr');
  r = await get(mg, '/api/export/collaborateurs?format=xlsx'); check('Manager : export équipe autorisé', r.status() === 200);
  r = await get(mg, '/api/export/pilotage?format=xlsx'); check('Manager : export pilotage refusé', r.status() === 404);
  const c = await connecter(browser, 'j.noel@entreprise.fr');
  r = await get(c, '/api/export/pilotage?format=pdf'); check('Collaborateur : export pilotage refusé', r.status() === 404);
  r = await get(c, '/api/export/collaborateurs?format=xlsx'); check('Collaborateur : son propre dossier', r.status() === 200);
  const anon = await browser.newContext();
  r = await anon.request.get(BASE + '/api/export/collaborateurs?format=xlsx'); check('Anonyme : 401', r.status() === 401);
  await browser.close();
  const ko = res.filter((x) => !x).length;
  console.log(ko === 0 ? `Lot 12 réussi : ${res.length} contrôles` : `ÉCHEC : ${ko} contrôle(s) en échec`);
  process.exit(ko ? 1 : 0);
})();
