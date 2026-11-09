// Test de bout en bout du lot 17 : démarches RH en libre-service (demande d'attestation, traitement RH, réponse, droits).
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
  const co = await connecter(browser, 'j.noel@entreprise.fr');
  check('Menu : Démarches RH', (await co.page.locator('nav[aria-label="Navigation principale"] a[href="/demandes"]').count()) === 1);
  await co.page.goto(BASE + '/demandes');
  check('Collaborateur : pas de file de traitement', (await co.page.getByText('À traiter').count()) === 0);
  await co.page.selectOption('select[name=type]', 'autre');
  await co.page.fill('textarea[name=commentaire]', 'court');
  await co.page.getByRole('button', { name: 'Envoyer la demande' }).click();
  await co.page.waitForSelector('.erreur');
  check('Demande libre trop courte refusée, saisie conservée', /10 caractères/.test(await co.page.locator('.erreur').first().innerText()) && (await co.page.inputValue('textarea[name=commentaire]')) === 'court');
  await co.page.selectOption('select[name=type]', 'attestation_travail');
  await co.page.fill('textarea[name=commentaire]', '');
  await co.page.getByRole('button', { name: 'Envoyer la demande' }).click();
  await co.page.locator('li', { hasText: 'Attestation de travail' }).getByText('En attente').waitFor({ timeout: 10000 });
  check('Demande envoyée, statut En attente', true);

  const rh = await connecter(browser, 'm.durand@entreprise.fr');
  check('RH : compteur dans le menu', (await rh.page.locator('a[href="/demandes"] .compteur-menu').count()) === 1);
  await rh.page.goto(BASE + '/demandes');
  const carte = rh.page.locator('section[aria-label="Demandes à traiter"] li', { hasText: 'Attestation de travail' }).first();
  check('RH : demande visible dans la file', (await carte.count()) === 1);
  await carte.getByRole('button', { name: "Générer l'attestation" }).click();
  await rh.page.locator('section[aria-label="Demandes à traiter"] li', { hasText: 'Attestation de travail' }).waitFor({ state: 'detached', timeout: 15000 });
  check('RH : demande traitée, sortie de la file', true);

  await co.page.goto(BASE + '/demandes');
  const li = co.page.locator('li', { hasText: 'Attestation de travail' }).first();
  check('Collaborateur : statut Traitée et lien de téléchargement', /Traitée/i.test(await li.innerText()) && (await li.locator('a[href^="/api/documents/"]').count()) === 1);
  const dl = await co.ctx.request.get(BASE + (await li.locator('a[href^="/api/documents/"]').getAttribute('href')));
  check('Téléchargement de l\'attestation (PDF)', dl.status() === 200 && (await dl.body()).slice(0, 5).toString() === '%PDF-');
  await co.page.goto(BASE + '/notifications');
  check('Notification reçue', /démarche RH a été traitée/.test(await co.page.locator('main').innerText()));

  const mg = await connecter(browser, 'a.francois@entreprise.fr');
  await mg.page.goto(BASE + '/demandes');
  check('Manager : ne voit ni la file ni les demandes des autres', (await mg.page.getByText('À traiter').count()) === 0 && (await mg.page.locator('li', { hasText: 'Attestation de travail' }).count()) === 0);
  await browser.close();
  const ko = res.filter((x) => !x).length;
  console.log(ko === 0 ? `Lot 17 réussi : ${res.length} contrôles` : `ÉCHEC : ${ko} contrôle(s) en échec`);
  process.exit(ko ? 1 : 0);
})();
