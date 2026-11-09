// Test de bout en bout du lot 14 : centre de documents RH (bibliothèque, modèles, génération de courriers en lot, aperçu).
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
  check('Menu : Centre de documents', (await rh.page.locator('nav[aria-label="Navigation principale"] a[href="/documents"]').count()) === 1);
  await rh.page.goto(BASE + '/documents');
  check('Bibliothèque : onglets et tableau', (await rh.page.locator('nav[aria-label="Centre de documents"] a').count()) === 3 && /document/.test(await rh.page.locator('.sous-titre').innerText()));

  // Modèles
  await rh.page.goto(BASE + '/documents/modeles');
  check('Modèles : 6 modèles fournis', (await rh.page.locator('ul.liste-simple li').count()) >= 6);
  await rh.page.fill('input[name=libelle]', 'Courrier de test e2e');
  await rh.page.fill('input[name=objet]', 'Objet e2e pour {{prenom}}');
  await rh.page.fill('textarea[name=corps]', 'Bonjour {{prenom}} {{variable_inconnue}}, ceci est un test.');
  await rh.page.getByRole('button', { name: 'Créer le modèle' }).click();
  await rh.page.waitForSelector('.erreur');
  check('Variable inconnue refusée', /inconnue/.test(await rh.page.locator('.erreur').first().innerText()));
  check('Saisie conservée après erreur', (await rh.page.inputValue('input[name=libelle]')) === 'Courrier de test e2e');
  await rh.page.fill('textarea[name=corps]', 'Bonjour {{prenom}}, ceci est un test de courrier en lot.');
  await rh.page.getByRole('button', { name: 'Créer le modèle' }).click();
  await rh.page.waitForURL(/documents\/modeles\/\d+$/, { timeout: 10000 });
  check('Modèle créé, page de modification', (await rh.page.getByRole('button', { name: 'Supprimer ce modèle' }).count()) === 1);

  // Génération
  await rh.page.goto(BASE + '/documents/generer?service=RH');
  await rh.page.selectOption('select[name=modele]', { label: 'Courrier de test e2e' });
  const nb = await rh.page.locator('input[name=ids]').count();
  check('Génération : liste filtrée par service', nb > 0 && nb < 60, String(nb));
  await rh.page.getByRole('button', { name: 'Tout sélectionner' }).click();
  check('Compteur de sélection', new RegExp(`${nb} sélectionné`).test(await rh.page.locator('legend').innerText()));
  const rep = await rh.ctx.request.get(BASE + '/api/documents/apercu?modele=' + (await rh.page.locator('select[name=modele]').inputValue()) + '&collab=' + (await rh.page.locator('input[name=ids]').first().getAttribute('value')));
  check('Aperçu PDF', rep.status() === 200 && (await rep.body()).slice(0, 5).toString() === '%PDF-');
  await rh.page.getByRole('button', { name: 'Générer et archiver' }).click();
  await rh.page.waitForSelector('.succes', { timeout: 15000 });
  check('Génération en lot', new RegExp(`${nb} courriers? généré`).test(await rh.page.locator('.succes').innerText()));

  // Bibliothèque
  await rh.page.goto(BASE + '/documents?categorie=Courrier');
  check('Bibliothèque : courriers archivés', (await rh.page.locator('tbody tr').count()) > 0 && /Courrier de test e2e/.test(await rh.page.locator('tbody').innerText()));
  const lien = await rh.page.locator('tbody a[href^="/api/documents/"]').first().getAttribute('href');
  const dl = await rh.ctx.request.get(BASE + lien);
  check('Téléchargement du courrier', dl.status() === 200 && (await dl.body()).slice(0, 5).toString() === '%PDF-');

  // Suppression du modèle de test
  await rh.page.goto(BASE + '/documents/modeles');
  await rh.page.locator('li', { hasText: 'Courrier de test e2e' }).getByRole('link', { name: 'Modifier' }).click();
  await rh.page.getByRole('button', { name: 'Supprimer ce modèle' }).click();
  await rh.page.waitForURL('**/documents/modeles', { timeout: 10000 });
  check('Modèle supprimé', (await rh.page.locator('li', { hasText: 'Courrier de test e2e' }).count()) === 0);

  // Droits
  const mg = await connecter(browser, 'a.francois@entreprise.fr');
  await mg.page.goto(BASE + '/documents');
  check('Manager : centre refusé', mg.page.url().includes('acces=refuse') || !/Centre de documents/.test(await mg.page.locator('h1').innerText().catch(() => '')));
  check('Manager : menu sans Centre de documents', (await mg.page.locator('nav[aria-label="Navigation principale"] a[href="/documents"]').count()) === 0);
  check('Manager : aperçu refusé', (await mg.ctx.request.get(BASE + '/api/documents/apercu?modele=1&collab=1')).status() === 404);
  await browser.close();
  const ko = res.filter((x) => !x).length;
  console.log(ko === 0 ? `Lot 14 réussi : ${res.length} contrôles` : `ÉCHEC : ${ko} contrôle(s) en échec`);
  process.exit(ko ? 1 : 0);
})();
