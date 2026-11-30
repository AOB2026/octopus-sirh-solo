// Test de bout en bout du lot 18 : offboarding (déclaration de sortie, checklist de départ, suivi des sorties, droits).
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
  check('Menu : Sorties', (await rh.page.locator('nav[aria-label="Navigation principale"] a[href="/sorties"]').count()) === 1);
  // fiche d'un équipier du manager a.francois (dernier de sa liste, hors lui-même)
  const mg = await connecter(browser, 'a.francois@entreprise.fr');
  await mg.page.goto(BASE + '/collaborateurs');
  const liens = await mg.page.locator('tbody a[href^="/collaborateurs/"]').evaluateAll((a) => a.map((x) => x.getAttribute('href')));
  // lot 82 : la démission concerne un CDI : dernier équipier en CDI (contrat lu sur la fiche)
  let fiche = BASE + liens[liens.length - 1] + '?onglet=carriere';
  for (const l of [...liens].reverse()) { await rh.page.goto(BASE + l + '?onglet=carriere'); if ((await rh.page.locator('select[name=motif] option', { hasText: 'Démission' }).count()) > 0) { fiche = BASE + l + '?onglet=carriere'; break; } }
  await rh.page.goto(fiche);
  await rh.page.fill('input[name=dateSortie]', '2027-01-31');
  await rh.page.selectOption('select[name=motif]', 'Démission');
  await rh.page.getByRole('button', { name: 'Déclarer la sortie' }).click();
  await rh.page.getByRole('heading', { name: 'Checklist de départ' }).waitFor({ timeout: 15000 });
  check('Checklist de départ créée selon le motif (démission : 15 tâches)', (await rh.page.locator('ul.checklist li').count()) === 15);
  await rh.page.getByRole('button', { name: /Marquer comme fait : Mener l'entretien de départ/ }).click();
  await rh.page.getByRole('button', { name: /Marquer à faire : Mener l'entretien de départ/ }).waitFor({ timeout: 10000 });
  check('Tâche cochée par les RH', true);

  await rh.page.goto(BASE + '/sorties');
  const ligne = rh.page.locator('tbody tr', { hasText: 'Démission' }).first();
  check('Suivi des sorties : départ à venir et avancement 1/15', (await ligne.count()) === 1 && /1\/15/.test(await ligne.innerText()));
  check('Contrats échus à régulariser', (await rh.page.getByText('Contrats arrivés à échéance').count()) === 1);

  await mg.page.goto(fiche);
  check('Manager : voit la checklist de départ de son équipier', (await mg.page.locator('ul.checklist li').count()) === 15);
  check('Manager : ne peut cocher que ses tâches', (await mg.page.locator('ul.checklist button:not([disabled])').count()) === 2 && (await mg.page.locator('ul.checklist button[disabled]').count()) === 13);
  check('Manager : pas de formulaire de sortie', (await mg.page.getByRole('button', { name: 'Déclarer la sortie' }).count()) === 0 && (await mg.page.getByRole('button', { name: 'Annuler la sortie' }).count()) === 0);
  await mg.page.goto(BASE + '/sorties');
  check('Manager : page Sorties refusée', mg.page.url().includes('acces=refuse') || !/Sorties et départs/.test(await mg.page.locator('h1').innerText().catch(() => '')));

  await rh.page.goto(fiche);
  await rh.page.getByRole('button', { name: 'Annuler la sortie' }).click();
  await rh.page.getByRole('button', { name: 'Déclarer la sortie' }).waitFor({ timeout: 10000 });
  check('Annulation de la sortie : checklist supprimée', (await rh.page.locator('ul.checklist li').count()) === 0);
  await browser.close();
  const ko = res.filter((x) => !x).length;
  console.log(ko === 0 ? `Lot 18 réussi : ${res.length} contrôles` : `ÉCHEC : ${ko} contrôle(s) en échec`);
  process.exit(ko ? 1 : 0);
})();
