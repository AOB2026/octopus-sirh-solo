// Test de bout en bout du lot 6 : filtres d'alertes, compte (changement de mot de passe), verrouillage, en-têtes de sécurité.
// Prérequis : base neuve, application construite et démarrée sur le port 3100 (SESSION_SECRET défini), après les autres suites.
const { chromium } = require('playwright');
const BASE = 'http://localhost:3100', MDP = 'Octopus!2026';
const res = [];
const check = (nom, ok, d = '') => { res.push(ok); console.log((ok ? 'OK  ' : 'ÉCHEC ') + nom + (d ? ' — ' + d : '')); };
async function connecter(browser, email, mdp = MDP) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } }); const page = await ctx.newPage();
  await page.goto(BASE + '/login'); await page.fill('input[name=email]', email); await page.fill('input[name=motDePasse]', mdp);
  await page.click('button[type=submit]'); return { ctx, page };
}

(async () => {
  const browser = await chromium.launch();
  const rh = await connecter(browser, 'm.durand@entreprise.fr'); await rh.page.waitForURL('**/accueil');

  // --- Filtres des alertes (date de référence fixée pour produire des alertes)
  await rh.page.goto(BASE + '/reglages');
  await rh.page.fill('input[name=date]', '2025-11-10'); await rh.page.click('button[value=enregistrer]'); await rh.page.waitForSelector('.succes');
  await rh.page.goto(BASE + '/alertes');
  const total = await rh.page.locator('tbody tr').count();
  check('Alertes : liste non vide à la date de référence', total >= 3, `${total} alertes`);
  await rh.page.selectOption('select[name=urgence]', 'rouge'); await rh.page.getByRole('button', { name: 'Filtrer' }).click(); await rh.page.waitForURL(/urgence=rouge/);
  const badges = await rh.page.locator('tbody .badge').allInnerTexts();
  const nRouge = await rh.page.locator('tbody tr').count();
  check('Filtre urgence : uniquement « Urgent »', nRouge < total && badges.every((b) => /Urgent|Traitée|Ignorée/.test(b) === true || b === 'Urgent'), `${nRouge}/${total}`);
  await rh.page.goto(BASE + '/alertes'); await rh.page.selectOption('select[name=type]', 'anciennete'); await rh.page.getByRole('button', { name: 'Filtrer' }).click(); await rh.page.waitForURL(/type=anciennete/);
  const typesAff = await rh.page.locator('tbody tr td:nth-child(2)').allInnerTexts();
  check('Filtre type : uniquement les anniversaires d\'ancienneté', typesAff.length > 0 && typesAff.every((x) => /ancienneté/i.test(x)), typesAff.slice(0, 2).join('|'));
  await rh.page.goto(BASE + '/alertes?type=nimportequoi&urgence=zzz');
  check('Filtre invalide ignoré sans erreur', (await rh.page.locator('tbody tr').count()) === total);

  // --- En-têtes de sécurité
  const r = await rh.ctx.request.get(BASE + '/login'); const h = r.headers();
  check('En-têtes de sécurité présents', h['x-content-type-options'] === 'nosniff' && h['x-frame-options'] === 'DENY' && !!h['referrer-policy'] && !!h['permissions-policy'] && !h['x-powered-by'] && !!h['strict-transport-security'], Object.keys(h).filter((k) => /x-|policy|strict/.test(k)).join(','));

  // --- Compte : changement de mot de passe
  const co = await connecter(browser, 'p.dubois@entreprise.fr'); await co.page.waitForURL('**/accueil');
  await co.page.getByRole('link', { name: 'Paramètres', exact: true }).click(); await co.page.waitForURL('**/compte');
  const NOUVEAU = 'Nouveau-Passe-2026';
  const voir = (sel, re) => co.page.waitForFunction(([s, r]) => new RegExp(r).test(document.querySelector(s)?.textContent ?? ''), [sel, re.source], { timeout: 10000 }).then(() => true, () => false);
  const remplir = async (a, n, c) => { await co.page.fill('input[name=actuel]', a); await co.page.fill('input[name=nouveau]', n); await co.page.fill('input[name=confirmation]', c); await co.page.getByRole('button', { name: 'Changer le mot de passe' }).click(); };
  await remplir('mauvais-mdp', NOUVEAU, NOUVEAU);
  check('Mot de passe actuel erroné refusé', await voir('main .erreur', /actuel est incorrect/));
  await remplir(MDP, NOUVEAU, 'autre-chose-123');
  check('Confirmation différente refusée', await voir('main .erreur', /confirmation/));
  await co.page.fill('input[name=nouveau]', 'Octopus!2026'); await co.page.fill('input[name=confirmation]', 'Octopus!2026'); await co.page.fill('input[name=actuel]', MDP);
  await co.page.evaluate(() => document.querySelector('input[name=nouveau]').removeAttribute('minlength'));
  await co.page.getByRole('button', { name: 'Changer le mot de passe' }).click();
  check('Nouveau = actuel refusé', await voir('main .erreur', /différent/));
  await remplir(MDP, NOUVEAU, NOUVEAU);
  check('Changement accepté', await voir('main .succes', /modifié/));
  const ancien = await connecter(browser, 'p.dubois@entreprise.fr', MDP); await ancien.page.waitForSelector('.erreur');
  check('Ancien mot de passe refusé', ancien.page.url().includes('/login'));
  const neuf = await connecter(browser, 'p.dubois@entreprise.fr', NOUVEAU); await neuf.page.waitForURL('**/accueil');
  check('Nouveau mot de passe accepté', true);

  // --- Verrouillage après 5 échecs
  const v = await browser.newContext(); const p = await v.newPage();
  let dernier = '';
  for (let i = 0; i < 6; i++) {
    await p.goto(BASE + '/login'); await p.fill('input[name=email]', 't.baron@entreprise.fr'); await p.fill('input[name=motDePasse]', 'faux-' + i);
    await p.click('button[type=submit]'); await p.waitForSelector('.erreur'); await p.waitForTimeout(150); dernier = await p.locator('.erreur').innerText();
  }
  check('Verrouillage temporaire après 5 échecs', /Trop de tentatives/.test(dernier), dernier);
  await p.goto(BASE + '/login'); await p.fill('input[name=email]', 't.baron@entreprise.fr'); await p.fill('input[name=motDePasse]', MDP); await p.click('button[type=submit]'); await p.waitForSelector('.erreur');
  check('Même le bon mot de passe est refusé pendant le verrouillage', /Trop de tentatives/.test(await p.locator('.erreur').innerText()));

  await rh.page.goto(BASE + '/reglages'); await rh.page.click('button[value=reinitialiser]'); await rh.page.waitForSelector('.succes');
  const ok = res.filter(Boolean).length;
  console.log(`\n${ok}/${res.length} vérifications réussies`);
  await browser.close(); process.exit(ok === res.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
