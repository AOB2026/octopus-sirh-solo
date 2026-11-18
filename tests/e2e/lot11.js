// Test de bout en bout du lot 11 : tableau de bord direction, export CSV, déclaration et annulation de sortie.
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
  check('Menu : lien Tableau de bord', (await rh.page.locator('nav[aria-label="Navigation principale"] a[href="/pilotage"]').count()) === 1);
  await rh.page.goto(BASE + '/pilotage');
  const txt = await rh.page.innerText('main');
  check('Pilotage : 4 indicateurs clés', /Effectif actif/i.test(txt) && /Turnover/i.test(txt) && /Absentéisme/i.test(txt) && /Masse salariale brute/i.test(txt));
  check('Pilotage : graphiques', (await rh.page.locator('main svg').count()) >= 5);
  check('Pilotage : tableau par service', (await rh.page.locator('tbody tr').count()) >= 3);
  const csv = await rh.page.evaluate(async () => { const r = await fetch('/api/pilotage/csv'); return { s: r.status, t: await r.text() }; });
  check('Export CSV', csv.s === 200 && csv.t.includes('mois;effectif;entrees'));
  const effectifAvant = Number((await rh.page.locator('.kpi .chiffre').first().innerText()).replace(/\D/g, ''));

  // Déclaration de sortie sur une fiche
  await rh.page.goto(BASE + '/collaborateurs');
  const fiche = await rh.page.locator('tbody tr:has-text("CDI") a[href^="/collaborateurs/"]').first().getAttribute('href');
  await rh.page.goto(BASE + fiche + '?onglet=carriere');
  check('Fiche : section sortie', (await rh.page.getByText('Sortie du collaborateur').count()) === 1);
  await rh.page.fill('input[name=dateSortie]', '2026-10-31');
  await rh.page.getByRole('button', { name: 'Déclarer la sortie' }).click();
  await rh.page.getByRole('button', { name: 'Annuler la sortie' }).waitFor({ timeout: 10000 });
  check('Sortie enregistrée', true);
  await rh.page.goto(BASE + '/pilotage');
  const apres = Number((await rh.page.locator('.kpi .chiffre').first().innerText()).replace(/\D/g, ''));
  check('Effectif actif diminue de 1', apres === effectifAvant - 1, `${effectifAvant} → ${apres}`);
  await rh.page.goto(BASE + fiche + '?onglet=carriere');
  await rh.page.getByRole('button', { name: 'Annuler la sortie' }).click();
  await rh.page.getByRole('button', { name: 'Déclarer la sortie' }).waitFor({ timeout: 10000 });
  check('Sortie annulée', true);

  // Droits
  const mg = await connecter(browser, 'a.francois@entreprise.fr');
  const r = await mg.page.goto(BASE + '/pilotage');
  check('Manager : pilotage refusé', !/Tableau de bord direction/.test(await mg.page.innerText('body')), String(r && r.status()));
  const c = await connecter(browser, 'j.noel@entreprise.fr');
  const api = await c.page.evaluate(async () => (await fetch('/api/pilotage/csv')).status);
  check('Collaborateur : CSV refusé', api === 404);
  await browser.close();
  const ko = res.filter((x) => !x).length;
  console.log(ko === 0 ? `Lot 11 réussi : ${res.length} contrôles` : `ÉCHEC : ${ko} contrôle(s) en échec`);
  process.exit(ko ? 1 : 0);
})();
