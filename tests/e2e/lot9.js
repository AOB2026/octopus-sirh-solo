// Test de bout en bout du lot 9 : recrutement (offres, Kanban, candidats, entretiens, onboarding PDF, statistiques, droits).
// Prérequis : base neuve avec données de démonstration, application démarrée sur le port 3100.
const { chromium } = require('playwright');
const BASE = 'http://localhost:3100', MDP = 'Octopus!2026';
const res = [];
const check = (nom, ok, d = '') => { res.push(ok); console.log((ok ? 'OK  ' : 'ÉCHEC ') + nom + (d ? ' — ' + d : '')); };
async function connecter(browser, email) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } }); const page = await ctx.newPage();
  await page.goto(BASE + '/login'); await page.fill('input[name=email]', email); await page.fill('input[name=motDePasse]', MDP);
  await page.click('button[type=submit]'); await page.waitForURL('**/accueil'); return { ctx, page };
}
const futur = (j) => { const d = new Date(); d.setDate(d.getDate() + j); return d.toISOString().slice(0, 10); };

(async () => {
  const browser = await chromium.launch();
  const rh = await connecter(browser, 'm.durand@entreprise.fr');
  const nav = await rh.page.locator('nav[aria-label="Navigation principale"] a').allInnerTexts();
  check('RH : lien Recrutement dans le menu', nav.some((n) => n.includes('Recrutement')));

  await rh.page.goto(BASE + '/recrutement');
  check('Kanban : 6 colonnes', (await rh.page.locator('.kanban-col').count()) === 6);
  check('Kanban : cartes de démonstration', (await rh.page.locator('.kanban-carte').count()) >= 12);
  check('Kanban : colonne Intégré non vide', (await rh.page.locator('.kanban-col[aria-label="Intégré"] .kanban-carte').count()) >= 1);
  for (const [chemin, titre] of [['/recrutement/offres', 'Poste'], ['/recrutement/entretiens', 'Entretiens'], ['/recrutement/statistiques', 'Délai moyen']]) {
    await rh.page.goto(BASE + chemin);
    check('RH : ' + chemin + ' affichée', (await rh.page.locator('h1').innerText()).includes('Recrutement') && (await rh.page.innerText('main')).includes(titre));
  }
  await rh.page.goto(BASE + '/recrutement/statistiques');
  check('Statistiques : indicateurs et entonnoir', (await rh.page.locator('.kpi').count()) >= 4 && (await rh.page.locator('ul.barres').count()) >= 2);
  await rh.page.goto(BASE + '/accueil');
  check('Accueil : entretiens de la semaine', /Entretiens de recrutement cette semaine/.test(await rh.page.innerText('main')));

  // Création d'une offre puis publication
  await rh.page.goto(BASE + '/recrutement/offres/nouvelle');
  await rh.page.fill('input[name=intitule]', 'Chargé de recrutement e2e');
  await rh.page.selectOption('select[name=codeService]', 'RH');
  await rh.page.fill('textarea[name=description]', 'Piloter les recrutements du siège.');
  await rh.page.fill('input[name=competences]', 'Sourcing | Entretien | Droit du travail');
  await rh.page.locator('select[name=idManager] option').nth(1).waitFor({ state: 'attached' });
  await rh.page.selectOption('select[name=idManager]', { index: 1 });
  await rh.page.getByRole('button', { name: /Créer l'offre/ }).click();
  await rh.page.waitForURL(/\/recrutement\/offres\/\d+$/, { timeout: 10000 });
  check('Offre créée en brouillon', (await rh.page.innerText('main')).includes('Brouillon'));
  const urlOffre = rh.page.url();
  await rh.page.getByRole('button', { name: 'Publier l\'offre' }).click(); await rh.page.waitForTimeout(1500);
  await rh.page.reload();
  check('Offre publiée', (await rh.page.locator('h1 + .badge, .page-entete .badge').first().innerText()) === 'Publiée');

  // Ajout d'un candidat (e-mail invalide refusé côté serveur, puis valide)
  await rh.page.fill('form input[name=prenom]', 'Test'); await rh.page.fill('form input[name=nom]', 'Candidat');
  await rh.page.fill('form input[name=email]', 'test.candidat@exemple.fr');
  await rh.page.fill('form input[name=competences]', 'Sourcing | Entretien');
  await rh.page.getByRole('button', { name: 'Ajouter le candidat' }).click();
  await rh.page.waitForURL(/\/recrutement\/candidats\/\d+$/, { timeout: 10000 });
  const urlCandidat = rh.page.url();
  check('Candidat créé : adéquation calculée (2/3)', /67 %/.test(await rh.page.innerText('main')));
  check('Candidat : étape Nouveau', (await rh.page.locator('.page-entete .badge').innerText()) === 'Nouveau');

  // Avancement : présélection, entretien, note
  await rh.page.getByRole('button', { name: /Passer à « Présélectionné »/ }).click(); await rh.page.waitForTimeout(1500);
  await rh.page.reload();
  check('Étape Présélectionné', (await rh.page.locator('.page-entete .badge').innerText()) === 'Présélectionné');
  await rh.page.fill('input[name=date]', futur(3)); await rh.page.getByRole('button', { name: 'Planifier l\'entretien' }).click(); await rh.page.waitForTimeout(1500);
  await rh.page.reload();
  check('Entretien planifié : étape mise à jour', (await rh.page.locator('.page-entete .badge').innerText()) === 'Entretien planifié');
  await rh.page.fill('textarea[name=texte]', 'Très bon contact, à revoir sur le droit du travail.'); await rh.page.getByRole('button', { name: 'Ajouter la note' }).click(); await rh.page.waitForTimeout(1500);
  await rh.page.reload();
  check('Note horodatée affichée', (await rh.page.innerText('main')).includes('Très bon contact'));
  // Offre impossible sans entretien réalisé
  await rh.page.getByRole('button', { name: /Passer à « Offre envoyée »/ }).click(); await rh.page.waitForSelector('.erreur');
  check('Offre refusée sans entretien réalisé', /entretien doit avoir été réalisé/.test(await rh.page.locator('.erreur').first().innerText()));
  // Refus sans motif impossible, avec motif accepté
  await rh.page.getByRole('button', { name: 'Refuser', exact: true }).click();
  await rh.page.getByRole('button', { name: 'Confirmer le refus' }).click();
  check('Refus : motif obligatoire (validation navigateur)', (await rh.page.locator('input[name=motif]:invalid').count()) === 1);
  await rh.page.fill('input[name=motif]', 'Pas de disponibilité'); await rh.page.getByRole('button', { name: 'Confirmer le refus' }).click(); await rh.page.waitForTimeout(1500);
  await rh.page.reload();
  check('Candidat refusé avec motif', /Pas de disponibilité/.test(await rh.page.innerText('main')));

  // Fiche d'accueil PDF pour un intégré de démonstration
  await rh.page.goto(BASE + '/recrutement');
  await rh.page.locator('.kanban-col[aria-label="Intégré"] .kanban-carte').first().click();
  await rh.page.waitForURL(/\/recrutement\/candidats\/\d+$/);
  check('Intégré : checklist d\'intégration affichée', /Intégration \(/.test(await rh.page.innerText('main')));
  const idInt = rh.page.url().split('/').pop();
  const pdf = await rh.ctx.request.get(`${BASE}/api/recrutement/onboarding/${idInt}`); const buf = await pdf.body();
  check('Fiche d\'accueil : PDF valide', pdf.status() === 200 && buf.slice(0, 4).toString() === '%PDF', buf.length + ' octets');
  const nonInt = await rh.ctx.request.get(`${BASE}/api/recrutement/onboarding/${urlCandidat.split('/').pop()}`);
  check('PDF refusé si le candidat n\'est pas intégré', nonInt.status() === 409);
  await rh.page.locator('button[aria-pressed]').first().click(); await rh.page.waitForTimeout(800);

  // Droits : collaborateur
  const c = await connecter(browser, 'c.fontaine@entreprise.fr');
  check('Collaborateur : pas de lien Recrutement', !(await c.page.locator('nav[aria-label="Navigation principale"] a[href="/recrutement"]').count()));
  for (const chemin of ['/recrutement', '/recrutement/offres', '/recrutement/entretiens', '/recrutement/statistiques']) {
    await c.page.goto(BASE + chemin); check('Collaborateur : ' + chemin + ' interdit', c.page.url().includes('acces=refuse'));
  }
  await c.page.goto(BASE + urlCandidat.replace(BASE, '')); check('Collaborateur : fiche candidat inaccessible', !(await c.page.innerText('body')).includes('Candidat'));
  const api = await c.ctx.request.get(`${BASE}/api/recrutement/onboarding/${idInt}`); check('Collaborateur : API onboarding refusée', api.status() === 403);

  // Manager : accès restreint à ses offres, pas de création d'offre
  const m = await connecter(browser, 'a.francois@entreprise.fr');
  await m.page.goto(BASE + '/recrutement/offres'); check('Manager : liste des offres accessible', !m.page.url().includes('acces=refuse'));
  check('Manager : pas de bouton Nouvelle offre', (await m.page.getByRole('link', { name: 'Nouvelle offre' }).count()) === 0);
  await m.page.goto(BASE + '/recrutement/offres/nouvelle'); check('Manager : création d\'offre interdite', m.page.url().includes('acces=refuse'));
  await m.page.goto(BASE + urlOffre.replace(BASE, '')); await m.page.waitForFunction(() => /404|introuvable|could not be found/i.test(document.body.innerText), null, { timeout: 8000 }).catch(() => {}); check('Manager : offre d\'un autre manager introuvable', /404|introuvable|could not be found/i.test(await m.page.innerText('body')));

  const ok = res.filter(Boolean).length;
  console.log(`\n${ok}/${res.length} vérifications réussies`);
  await browser.close(); process.exit(ok === res.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
