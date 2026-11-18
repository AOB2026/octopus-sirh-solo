// Test de bout en bout du lot 8 : formation (catalogue, sessions, inscriptions, habilitations, bilan PDF, export CSV, droits).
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

(async () => {
  const browser = await chromium.launch();
  const rh = await connecter(browser, 'm.durand@entreprise.fr');

  await rh.page.goto(BASE + '/formation');
  check('RH : catalogue de démonstration affiché', (await rh.page.locator('tbody tr, .carte').count()) >= 10);
  check('Menu : lien Formation présent', (await rh.page.locator('nav[aria-label="Navigation principale"] a[href="/formation"]').count()) === 1);
  check('Pastille de menu réservée aux Alertes', (await rh.page.locator('nav .pastille').count()) <= 1);
  check('Onglet Bilan annuel visible pour les RH', (await rh.page.getByRole('link', { name: /Bilan annuel/ }).count()) >= 1);

  for (const chemin of ['/formation/inscriptions', '/formation/habilitations', '/formation/bilan', '/formation/nouvelle']) {
    const r = await rh.page.goto(BASE + chemin);
    check('RH : ' + chemin + ' accessible', r.status() === 200 && !rh.page.url().includes('acces=refuse') && (await rh.page.locator('h1').count()) >= 1);
  }

  // Export PDF et CSV
  const pdf = await rh.ctx.request.get(BASE + '/api/formation/bilan?annee=2026');
  const buf = await pdf.body();
  check('Bilan PDF : fichier PDF valide', pdf.status() === 200 && buf.slice(0, 4).toString() === '%PDF', buf.length + ' octets');
  const csv = await rh.ctx.request.get(BASE + '/api/formation/export');
  const txt = await csv.text();
  check('Export CSV du catalogue', csv.status() === 200 && txt.includes(';') && txt.split('\n').length > 5);

  // Création d'une formation (d'abord une saisie invalide : la saisie doit être conservée)
  await rh.page.goto(BASE + '/formation/nouvelle');
  await rh.page.fill('input[name=intitule]', 'Formation invalide e2e');
  await rh.page.fill('input[name=dureeHeures]', '-5'); await rh.page.fill('input[name=organisme]', 'Organisme conservé');
  await rh.page.getByRole('button', { name: /Créer|Enregistrer/ }).first().click();
  await rh.page.waitForSelector('.erreur', { timeout: 10000 });
  check('Formation : saisie conservée après une erreur', (await rh.page.inputValue('input[name=organisme]')) === 'Organisme conservé' && (await rh.page.inputValue('input[name=intitule]')) === 'Formation invalide e2e');
  await rh.page.goto(BASE + '/formation/nouvelle');
  await rh.page.fill('input[name=intitule]', 'Gestes et postures — test e2e');
  await rh.page.fill('input[name=dureeHeures]', '7'); await rh.page.fill('input[name=coutUnitaire]', '450'); await rh.page.fill('input[name=organisme]', 'Organisme test');
  await rh.page.getByRole('button', { name: /Créer|Enregistrer/ }).first().click();
  await rh.page.waitForURL(/\/formation\/\d+/, { timeout: 10000 }).catch(() => {});
  check('Formation créée et fiche affichée', /\/formation\/\d+/.test(rh.page.url()) && (await rh.page.content()).includes('Gestes et postures'));

  // Fiche d'une formation de démonstration
  await rh.page.goto(BASE + '/formation/1');
  check('Fiche formation : sessions listées', (await rh.page.locator('h1').count()) >= 1 && /session/i.test(await rh.page.innerText('main')));

  // Collaborateur : accès limité
  const c = await connecter(browser, 'c.fontaine@entreprise.fr');
  await c.page.goto(BASE + '/formation');
  check('Collaborateur : catalogue consultable', (await c.page.locator('h1').count()) >= 1 && !c.page.url().includes('acces=refuse'));
  check('Collaborateur : pas d\'onglet Bilan', (await c.page.getByRole('link', { name: /Bilan annuel/ }).count()) === 0);
  await c.page.goto(BASE + '/formation/bilan'); check('Collaborateur : /formation/bilan interdit', c.page.url().includes('acces=refuse'));
  await c.page.goto(BASE + '/formation/nouvelle'); check('Collaborateur : création de formation interdite', c.page.url().includes('acces=refuse'));
  const r1 = await c.ctx.request.get(BASE + '/api/formation/bilan?annee=2026'); check('Collaborateur : API bilan refusée', r1.status() >= 400 || !(await r1.body()).slice(0, 4).toString().startsWith('%PDF'));
  await c.page.goto(BASE + '/formation/habilitations'); check('Collaborateur : ses habilitations visibles', (await c.page.locator('h1').count()) >= 1);

  // Manager : écran des inscriptions à valider
  const m = await connecter(browser, 'a.francois@entreprise.fr');
  await m.page.goto(BASE + '/formation/inscriptions'); check('Manager : inscriptions accessibles', (await m.page.locator('h1').count()) >= 1 && !m.page.url().includes('acces=refuse'));
  await m.page.goto(BASE + '/formation/bilan'); check('Manager : bilan annuel interdit', m.page.url().includes('acces=refuse'));

  // Fiche collaborateur : section formation
  await rh.page.goto(BASE + '/collaborateurs/1001?onglet=competences');
  check('Fiche collaborateur : section Formation', /Formation/.test(await rh.page.innerText('main')));

  const ok = res.filter(Boolean).length;
  console.log(`\n${ok}/${res.length} vérifications réussies`);
  await browser.close(); process.exit(ok === res.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
