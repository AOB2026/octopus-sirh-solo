// Test de bout en bout du lot 21 : compétences et GPEC (cartographie, recherche, droits RH/manager).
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
  const mg = await connecter(browser, 'a.francois@entreprise.fr');
  const co = await connecter(browser, 'j.noel@entreprise.fr');
  check('Menu RH : Compétences', (await rh.page.locator('nav[aria-label="Navigation principale"] a[href="/competences"]').count()) === 1);
  check('Menu manager : Compétences', (await mg.page.locator('nav[aria-label="Navigation principale"] a[href="/competences"]').count()) === 1);
  check('Menu collaborateur : pas de Compétences', (await co.page.locator('a[href="/competences"]').count()) === 0);

  await rh.page.goto(BASE + '/competences');
  check('RH : titre', (await rh.page.getByRole('heading', { name: 'Compétences et GPEC', level: 1 }).count()) === 1);
  const lignesRh = await rh.page.locator('table.carte-chaleur tbody tr').count();
  check('RH : carte des compétences par service', lignesRh >= 5, String(lignesRh));
  check('RH : section retraite visible', (await rh.page.getByRole('heading', { name: /Retraite à anticiper/ }).count()) === 1);
  const premiere = (await rh.page.locator('table.carte-chaleur tbody tr th').first().innerText()).trim();
  await rh.page.fill('main input[name=q]', premiere); await rh.page.locator('main form[role=search] button').click();
  await rh.page.locator('section[aria-label="Résultats de la recherche"]').waitFor({ timeout: 15000 });
  check('RH : recherche par compétence', (await rh.page.locator('section[aria-label="Résultats de la recherche"] li').count()) >= 1);
  await rh.page.goto(BASE + '/competences?q=zzzintrouvable');
  check('RH : recherche sans résultat', (await rh.page.getByText('Personne ne déclare cette compétence').count()) === 1);

  await mg.page.goto(BASE + '/competences');
  check('Manager : accès à la cartographie de son équipe', (await mg.page.getByRole('heading', { name: 'Compétences et GPEC', level: 1 }).count()) === 1);
  check('Manager : pas de données de retraite', (await mg.page.getByRole('heading', { name: /Retraite à anticiper/ }).count()) === 0);
  check('Manager : portée réduite', (await mg.page.locator('table.carte-chaleur tbody tr').count()) <= lignesRh);

  await co.page.goto(BASE + '/competences');
  check('Collaborateur : accès refusé', !(await co.page.getByRole('heading', { name: 'Compétences et GPEC', level: 1 }).count()));
  await browser.close();
  const ko = res.filter((x) => !x).length;
  console.log(ko === 0 ? `Lot 21 réussi : ${res.length} contrôles` : `ÉCHEC : ${ko} contrôle(s) en échec`);
  process.exit(ko ? 1 : 0);
})();
