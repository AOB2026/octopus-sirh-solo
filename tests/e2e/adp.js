// Test de bout en bout de l'ADP (alertes, GED, PDF). Prérequis : base neuve, `npm run build`, serveur sur le port 3100 (voir parcours-roles.js).
const { chromium } = require('playwright');
const fs = require('fs');
const BASE = 'http://localhost:3100', MDP = 'Octopus!2026';
const res = [];
const check = (nom, ok, d = '') => { res.push(ok); console.log((ok ? 'OK  ' : 'ÉCHEC ') + nom + (d ? ' — ' + d : '')); };
async function connecter(browser, email, vp = { width: 1280, height: 900 }) {
  const ctx = await browser.newContext({ viewport: vp, acceptDownloads: true }); const page = await ctx.newPage();
  await page.goto(BASE + '/login'); await page.fill('input[name=email]', email); await page.fill('input[name=motDePasse]', MDP);
  await page.click('button[type=submit]'); await page.waitForURL('**/accueil'); return { ctx, page };
}
const texte = async (p) => (await p.locator('main').innerText()).replace(/\s+/g, ' ');
const idsAlertes = async (p) => (await p.locator('tbody tr td:nth-child(3) a').evaluateAll((as) => as.map((a) => Number(a.getAttribute('href').split('/').pop()))));

(async () => {
  fs.writeFileSync('/tmp/attestation-manager.pdf', '%PDF-1.4\n%depot manager\n');
  fs.writeFileSync('/tmp/test-contrat.pdf', '%PDF-1.4\n%contenu de test\n');
  fs.writeFileSync('/tmp/faux.pdf', '<html><script>alert(1)</script></html>');
  const browser = await chromium.launch();
  const rh = await connecter(browser, 'm.durand@entreprise.fr');

  // --- Date de référence : proche des échéances du fichier de test
  await rh.page.goto(BASE + '/reglages'); await rh.page.fill('input[name=date]', '2025-11-10');
  await rh.page.click('button[value=enregistrer]'); await rh.page.waitForSelector('.succes');
  await rh.page.goto(BASE + '/alertes');
  let t = await texte(rh.page);
  const nbRh = (await idsAlertes(rh.page)).length;
  check('RH : des alertes à traiter apparaissent', nbRh > 0, `${nbRh} alertes`);
  check('RH : types et urgences affichés', /Fin de contrat/.test(t) && /(Urgent|Bientôt|À prévoir)/.test(t));
  check('RH : pastille dans la navigation', (await rh.page.locator('nav .pastille').count()) === 1);
  await rh.page.screenshot({ path: '/tmp/adp-alertes.png', fullPage: true });

  // --- Traiter une alerte
  await rh.page.locator('tbody tr').first().locator('button[value=traitee]').click();
  await rh.page.waitForTimeout(800);
  check('Alerte traitée : sort de la liste', (await idsAlertes(rh.page)).length === nbRh - 1);
  await rh.page.goto(BASE + '/alertes?vue=suivies'); await rh.page.waitForTimeout(300);
  check('Alerte traitée : visible dans l\'onglet traitées', /Traitée/.test(await texte(rh.page)));
  await rh.page.locator('tbody tr').first().locator('button[value=rouverte]').click(); await rh.page.waitForTimeout(800);
  await rh.page.goto(BASE + '/alertes');
  check('Alerte rouverte : revient à traiter', (await idsAlertes(rh.page)).length === nbRh);

  // --- Manager : uniquement son équipe
  const m = await connecter(browser, 'a.francois@entreprise.fr');
  await m.page.goto(BASE + '/alertes');
  const equipe = new Set([1002, 1004, 1008, 1009, 1010, 1011]);
  const idsM = await idsAlertes(m.page);
  check('Manager : alertes limitées à son équipe', idsM.every((i) => equipe.has(i)), idsM.join(','));
  check('Manager : pas de réglages ni import', (await m.page.locator('nav a[href="/reglages"], nav a[href="/import"]').count()) === 0);

  // --- Collaborateur : aucune alerte
  const c = await connecter(browser, 'c.fontaine@entreprise.fr');
  await c.page.goto(BASE + '/alertes'); check('Collaborateur : /alertes interdit', c.page.url().includes('acces=refuse'));
  check('Collaborateur : pas de lien Alertes', (await c.page.locator('nav a[href="/alertes"]').count()) === 0);

  // --- GED : RH dépose un fichier
  await rh.page.goto(BASE + '/collaborateurs/1004?onglet=documents'); await rh.page.waitForTimeout(300);
  check('RH : section documents et formulaires visibles', (await rh.page.getByText('Documents du dossier').count()) === 1 && (await rh.page.locator('input[type=file]').count()) === 1);
  await rh.page.selectOption('select[name=categorie]', 'Contrat');
  await rh.page.setInputFiles('input[name=fichier]', '/tmp/faux.pdf');
  await rh.page.getByRole('button', { name: 'Ajouter', exact: true }).click(); await rh.page.waitForSelector('main .erreur');
  check('Faux PDF (contenu HTML) refusé', /Format non accepté/.test(await rh.page.locator('main .erreur').first().innerText()));
  await rh.page.setInputFiles('input[name=fichier]', '/tmp/test-contrat.pdf');
  await rh.page.getByRole('button', { name: 'Ajouter', exact: true }).click(); await rh.page.waitForSelector('.succes');
  await rh.page.waitForTimeout(600);
  check('PDF valide ajouté et listé', (await rh.page.locator('table a[href^="/api/documents/"]', { hasText: 'test-contrat.pdf' }).count()) === 1);

  // --- Génération d'un PDF
  await rh.page.selectOption('select[name=type]', 'attestation_travail');
  await rh.page.getByRole('button', { name: 'Générer' }).click(); await rh.page.waitForSelector('.succes >> nth=-1');
  await rh.page.waitForTimeout(800);
  const lienGen = rh.page.locator('table a[href^="/api/documents/"]', { hasText: 'Attestation de travail' }).first();
  check('Attestation générée : listée avec badge « généré »', (await lienGen.count()) === 1 && /généré/.test(await rh.page.locator('table', { hasText: 'Attestation de travail' }).innerText()));
  await rh.page.selectOption('select[name=type]', 'fin_contrat');
  await rh.page.getByRole('button', { name: 'Générer' }).click(); await rh.page.waitForSelector('main .erreur');
  check('Modèle inadapté au contrat refusé (CDI sans fin de contrat)', /ne s'applique pas/.test(await rh.page.locator('main .erreur').last().innerText()));

  // --- Téléchargement et droits
  const href = await lienGen.getAttribute('href');
  const rep = await rh.ctx.request.get(BASE + href);
  const corps = await rep.body();
  check('RH : téléchargement d\'un vrai PDF', rep.status() === 200 && corps.subarray(0, 5).toString() === '%PDF-' && /attachment/.test(rep.headers()['content-disposition']) && rep.headers()['x-content-type-options'] === 'nosniff', `${corps.length} octets`);
  const repC = await c.ctx.request.get(BASE + href);
  check('Salarié concerné : peut télécharger son document', repC.status() === 200);
  await c.page.goto(BASE + '/collaborateurs/1004?onglet=documents'); await c.page.waitForTimeout(300);
  check('Salarié : voit ses documents, sans formulaire d\'ajout', (await c.page.locator('table a[href^="/api/documents/"]').count()) >= 2 && (await c.page.locator('input[type=file]').count()) === 0);
  const repM = await m.ctx.request.get(BASE + href);
  check('Manager : accès au document refusé (404)', repM.status() === 404);
  const repA = await (await connecter(browser, 's.meyer@entreprise.fr')).ctx.request.get(BASE + href);
  check('Autre salarié : accès refusé (404)', repA.status() === 404);
  const anon = await browser.newContext(); const repN = await anon.request.get(BASE + href);
  check('Non connecté : 401', repN.status() === 401);
  await m.page.goto(BASE + '/collaborateurs/1004?onglet=documents'); await m.page.waitForTimeout(300);
  check('Manager : voit la section mais aucun document déposé par les RH', (await m.page.getByText('Documents du dossier').count()) === 1 && (await m.page.locator('table a[href^="/api/documents/"]').count()) === 0);
  const catsM = await m.page.locator('select[name=categorie] option').allInnerTexts();
  check('Manager : catégories limitées, pas de génération de PDF', catsM.join('|') === 'Attestation|Diplôme|Autre' && (await m.page.getByRole('button', { name: 'Générer' }).count()) === 0, catsM.join('|'));
  await m.page.selectOption('select[name=categorie]', 'Attestation'); await m.page.fill('input[name=dateDocument]', '2025-09-30');
  await m.page.setInputFiles('input[name=fichier]', '/tmp/attestation-manager.pdf');
  await m.page.getByRole('button', { name: 'Ajouter', exact: true }).click(); await m.page.waitForSelector('.succes'); await m.page.waitForTimeout(600);
  check('Manager : son dépôt est listé avec la date du document', (await m.page.locator('table a[href^="/api/documents/"]').count()) === 1 && /30\/09\/2025/.test(await m.page.locator('main table', { hasText: 'attestation-manager.pdf' }).innerText()));
  await rh.page.goto(BASE + '/collaborateurs/1004?onglet=documents'); await rh.page.waitForTimeout(300);
  check('RH : voit aussi le dépôt du manager', /30\/09\/2025/.test(await rh.page.locator('main table', { hasText: 'attestation-manager.pdf' }).innerText()));

  // --- Suppression
  await rh.page.goto(BASE + '/collaborateurs/1004?onglet=documents'); await rh.page.waitForTimeout(300);
  const avant = await rh.page.locator('table a[href^="/api/documents/"]').count();
  await rh.page.locator('tbody tr', { hasText: 'test-contrat.pdf' }).getByRole('button', { name: 'Supprimer' }).click(); await rh.page.waitForTimeout(900);
  check('Suppression d\'un document', (await rh.page.locator('table a[href^="/api/documents/"]').count()) === avant - 1);

  // --- Réglages entreprise
  await rh.page.goto(BASE + '/reglages');
  await rh.page.fill('input[name=nom]', 'Octopus Distribution E2E'); await rh.page.getByRole('button', { name: 'Enregistrer' }).last().click(); await rh.page.waitForSelector('.succes >> nth=-1');
  check('Identité de l\'entreprise enregistrée', /enregistrée/.test(await rh.page.locator('.succes').last().innerText()));

  // --- Mobile
  const mob = await connecter(browser, 'm.durand@entreprise.fr', { width: 390, height: 800 });
  await mob.page.goto(BASE + '/alertes'); await mob.page.waitForTimeout(400);
  const debord = await mob.page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
  check('Mobile : pas de débordement horizontal de la page', !debord);
  await mob.page.screenshot({ path: '/tmp/adp-mobile.png', fullPage: true });

  // remise à la date du jour
  await rh.page.goto(BASE + '/reglages'); await rh.page.click('button[value=reinitialiser]'); await rh.page.waitForSelector('.succes');
  await browser.close();
  const ko = res.filter((x) => !x).length;
  console.log(`\n${res.length - ko}/${res.length} vérifications réussies`); process.exit(ko ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
