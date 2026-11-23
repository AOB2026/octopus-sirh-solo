// Test de bout en bout du lot 10 : campagnes, entretiens (manager → signature), objectifs, matrice 9-box, PDF, droits.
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
const ENTRETIEN = BASE + '/performance/entretiens/101'; // j.noel (collaborateur) conduit par a.francois (manager) : brouillon dans les données de démonstration

(async () => {
  const browser = await chromium.launch();
  const rh = await connecter(browser, 'm.durand@entreprise.fr');
  check('Menu : lien Entretiens', (await rh.page.locator('nav[aria-label="Navigation principale"] a[href="/performance"]').count()) === 1);

  // --- RH : campagnes
  await rh.page.goto(BASE + '/performance/campagnes');
  check('Campagnes : 2 campagnes de démonstration', (await rh.page.locator('tbody tr').count()) >= 2);
  await rh.page.getByRole('link', { name: /Entretiens annuels 2026/ }).first().click();
  await rh.page.waitForURL(/campagnes\/\d+$/);
  const txt = await rh.page.innerText('main');
  check('Fiche campagne : avancement et note moyenne', /Avancement/.test(txt) && /Note moyenne/.test(txt) && /Entretiens signés/.test(txt));
  check('Fiche campagne : tableau des entretiens', (await rh.page.locator('tbody tr').count()) > 50);
  // campagne sans personne concernée : ouverture refusée
  await rh.page.goto(BASE + '/performance/campagnes');
  await rh.page.fill('input[name=services]', 'XXX'); await rh.page.fill('input[name=dateDebut]', '2026-11-01'); await rh.page.fill('input[name=dateFin]', '2026-12-31');
  await rh.page.getByRole('button', { name: /Créer la campagne/ }).click();
  await rh.page.waitForURL(/campagnes\/\d+$/, { timeout: 10000 });
  check('Campagne créée en brouillon', (await rh.page.innerText('main')).includes('Brouillon'));
  await rh.page.getByRole('button', { name: 'Ouvrir la campagne' }).click(); await rh.page.waitForSelector('.erreur');
  check('Ouverture refusée sans personne concernée', /Aucun collaborateur/.test(await rh.page.locator('.erreur').first().innerText()));

  // --- RH : matrice 9-box
  await rh.page.goto(BASE + '/performance/talents');
  check('9-box : neuf cases', (await rh.page.locator('.neuf-case').count()) === 9);
  check('9-box : collaborateurs positionnés', (await rh.page.locator('.neuf-case li').count()) >= 10);
  check('9-box : liste des non positionnés avec réglage du potentiel', (await rh.page.getByText(/Personnes non positionnées/).count()) === 1);

  // --- Collaborateur : ne voit pas le brouillon, sa fiche est masquée
  const c = await connecter(browser, 'j.noel@entreprise.fr');
  await c.page.goto(ENTRETIEN);
  check('Collaborateur : compte rendu masqué avant soumission', /prépare l'entretien/.test(await c.page.innerText('main')) && (await c.page.locator('textarea').count()) === 0);
  check('Collaborateur : pas de PDF avant soumission', (await c.ctx.request.get(BASE + '/api/performance/entretien/101')).status() === 409);
  for (const chemin of ['/performance/talents', '/performance/campagnes']) { await c.page.goto(BASE + chemin); check('Collaborateur : ' + chemin + ' interdit', c.page.url().includes('acces=refuse')); }

  // --- Manager : saisie, brouillon, soumission
  const m = await connecter(browser, 'a.francois@entreprise.fr');
  await m.page.goto(BASE + '/performance');
  check('Manager : entretiens à mener listés', (await m.page.locator('tbody tr').count()) >= 1 && /à mener/.test(await m.page.innerText('main')));
  await m.page.goto(ENTRETIEN);
  check('Manager : formulaire à 5 sections', (await m.page.locator('textarea[name]').count()) >= 5);
  await m.page.fill('textarea[name=bilanPeriode]', 'Objectifs atteints et bonne autonomie.');
  await m.page.getByRole('button', { name: 'Soumettre au collaborateur' }).click(); await m.page.waitForSelector('.erreur');
  check('Soumission refusée si le formulaire est incomplet', /Pour soumettre l'entretien, renseignez/.test(await m.page.locator('.erreur').first().innerText()));
  await m.page.getByRole('button', { name: 'Enregistrer le brouillon' }).click(); await m.page.waitForSelector('.succes');
  check('Brouillon enregistré', /Brouillon enregistré/.test(await m.page.locator('.succes').innerText()));
  const max = await m.page.locator('input[name=dateEntretien]').getAttribute('max');
  await m.page.fill('input[name=dateEntretien]', max);
  await m.page.selectOption('select[name=noteGlobale]', '3');
  for (const [n, v] of [['evaluationCompetences', 'Compétences solides.'], ['souhaitsEvolution', 'Évolution vers un poste senior.'], ['besoinsFormation', 'Excel avancé.'], ['syntheseManager', 'Très bonne année.']]) await m.page.fill(`textarea[name=${n}]`, v);
  await m.page.getByRole('button', { name: 'Soumettre au collaborateur' }).click(); await m.page.locator('textarea[name=bilanPeriode]').waitFor({ state: 'detached', timeout: 15000 });
  await m.page.reload();
  check('Entretien soumis : verrouillé en lecture seule', (await m.page.locator('textarea[name=bilanPeriode]').count()) === 0 && /à signer/i.test(await m.page.innerText('.page-entete')), (await m.page.innerText('.page-entete')) + '|' + (await m.page.locator('textarea[name=bilanPeriode]').count()));
  // Objectif lié à l'entretien
  await m.page.fill('input[name=intitule]', 'Obtenir la certification métier'); await m.page.fill('input[name=echeance]', '2027-06-30');
  await m.page.getByRole('button', { name: "Ajouter l'objectif" }).click(); await m.page.waitForTimeout(1500); await m.page.reload();
  check('Objectif ajouté à l\'entretien', (await m.page.innerText('main')).includes('Obtenir la certification métier'));

  // --- Collaborateur : signature
  await c.page.goto(ENTRETIEN);
  check('Collaborateur : compte rendu visible après soumission', /Très bonne année/.test(await c.page.innerText('main')));
  await c.page.fill('textarea[name=commentaire]', 'Merci, je suis d\'accord.');
  await c.page.getByRole('button', { name: "Signer l'entretien" }).click(); await c.page.waitForTimeout(2000);
  await c.page.reload();
  check('Entretien signé', (await c.page.locator('.page-entete .badge').innerText()) === 'Signé');
  const pdf = await c.ctx.request.get(BASE + '/api/performance/entretien/101'); const buf = await pdf.body();
  check('Compte rendu PDF valide', pdf.status() === 200 && buf.slice(0, 4).toString() === '%PDF', buf.length + ' octets');
  await c.page.goto(BASE + '/performance/objectifs');
  check('Collaborateur : voit son objectif et peut le mettre à jour', (await c.page.getByText('Obtenir la certification métier').count()) === 1 && (await c.page.getByRole('button', { name: 'Mettre à jour' }).count()) >= 1);
  check('Collaborateur : pas de formulaire de création d\'objectif', (await c.page.getByRole('button', { name: "Ajouter l'objectif" }).count()) === 0);

  // --- Un autre collaborateur ne voit pas cet entretien
  const autre = await connecter(browser, 'c.fontaine@entreprise.fr');
  await autre.page.goto(ENTRETIEN);
  await autre.page.waitForFunction(() => /404|introuvable|could not be found/i.test(document.body.innerText), null, { timeout: 8000 }).catch(() => {});
  check('Tiers : entretien introuvable', /404|introuvable|could not be found/i.test(await autre.page.innerText('body')));
  check('Tiers : API PDF refusée', (await autre.ctx.request.get(BASE + '/api/performance/entretien/101')).status() === 404);

  // --- RH : réouverture, fiche collaborateur
  await rh.page.goto(ENTRETIEN);
  await rh.page.getByRole('button', { name: "Rouvrir l'entretien" }).click(); await rh.page.fill('input[name=motif]', 'Correction de la note'); await rh.page.getByRole('button', { name: 'Confirmer' }).click();
  await rh.page.waitForTimeout(1500); await rh.page.reload();
  check('RH : entretien rouvert en cours', (await rh.page.locator('.page-entete .badge').innerText()) === 'En cours');

  const ok = res.filter(Boolean).length;
  console.log(`\n${ok}/${res.length} vérifications réussies`);
  await browser.close(); process.exit(ok === res.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
