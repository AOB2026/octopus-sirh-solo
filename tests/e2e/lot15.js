// Test de bout en bout du lot 15 : journal d'activité consultable, filtré et exportable par les RH.
const { chromium } = require('playwright');
const BASE = 'http://localhost:3100', MDP = 'Octopus!2026';
const res = [];
const check = (nom, ok, d = '') => { res.push(ok); console.log((ok ? 'OK  ' : 'ÉCHEC ') + nom + (d ? ' — ' + d : '')); };
async function connecter(browser, email) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } }); const page = await ctx.newPage();
  await page.goto(BASE + '/login'); await page.fill('input[name=email]', email); await page.fill('input[name=motDePasse]', MDP);
  await page.click('button[type=submit]'); await page.waitForURL('**/accueil'); return { ctx, page };
}
(async () => {
  const browser = await chromium.launch();
  const rh = await connecter(browser, 'm.durand@entreprise.fr');
  check('Menu : Journal d\'activité', (await rh.page.locator('nav[aria-label="Navigation principale"] a[href="/journal"]').count()) === 1);
  await rh.page.goto(BASE + '/journal');
  check('Journal : 4 indicateurs', (await rh.page.locator('.kpi').count()) === 4);
  check('Journal : lignes avec connexion', (await rh.page.locator('tbody tr').count()) > 0 && /Connexion/.test(await rh.page.locator('tbody').innerText()));
  await rh.page.selectOption('select[name=categorie]', 'Connexions et sécurité');
  await rh.page.getByRole('button', { name: 'Filtrer' }).click();
  await rh.page.waitForURL(/categorie=/);
  const lignes = await rh.page.locator('tbody tr').allInnerTexts();
  check('Filtre par catégorie', lignes.length > 0 && lignes.every((l) => /connexion|mot de passe|compte|session/i.test(l)), String(lignes.length));
  // un échec de connexion apparaît
  const anon = await browser.newContext(); const pg = await anon.newPage();
  await pg.goto(BASE + '/login'); await pg.fill('input[name=email]', 'inconnu.e2e@entreprise.fr'); await pg.fill('input[name=motDePasse]', 'mauvais'); await pg.click('button[type=submit]');
  await pg.getByText('mot de passe incorrect').waitFor({ timeout: 20000 });
  await rh.page.goto(BASE + '/journal?q=inconnu.e2e');
  check('Échec de connexion tracé et recherchable', /Échec de connexion/.test(await rh.page.locator('tbody').innerText()));
  const csv = await rh.page.evaluate(async () => { const r = await fetch('/api/journal/csv?action=connexion_echec'); return { s: r.status, t: await r.text() }; });
  check('Export CSV filtré', csv.s === 200 && csv.t.includes('date;auteur;role') && csv.t.includes('inconnu.e2e'));
  await rh.page.goto(BASE + '/journal?action=journal_export');
  check('L\'export est lui-même tracé', /Export du journal/.test(await rh.page.locator('tbody').innerText()));
  const mg = await connecter(browser, 'a.francois@entreprise.fr');
  await mg.page.goto(BASE + '/journal');
  check('Manager : journal refusé', mg.page.url().includes('acces=refuse') || !/Journal d'activité/.test(await mg.page.locator('h1').innerText().catch(() => '')));
  check('Manager : CSV refusé', (await mg.ctx.request.get(BASE + '/api/journal/csv')).status() === 404);
  check('Manager : menu sans journal', (await mg.page.locator('nav[aria-label="Navigation principale"] a[href="/journal"]').count()) === 0);
  await browser.close();
  const ko = res.filter((x) => !x).length;
  console.log(ko === 0 ? `Lot 15 réussi : ${res.length} contrôles` : `ÉCHEC : ${ko} contrôle(s) en échec`);
  process.exit(ko ? 1 : 0);
})();
