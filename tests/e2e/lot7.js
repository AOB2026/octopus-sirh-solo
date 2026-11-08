// Test de bout en bout du lot 7 : comptes (mot de passe oublié), notifications, recherche globale, calendrier, thème, menu.
// Prérequis : base neuve, application construite et démarrée sur le port 3100 (SESSION_SECRET défini), après les autres suites.
const { chromium } = require('playwright');
const BASE = 'http://localhost:3100', MDP = 'Octopus!2026';
const res = [];
const check = (nom, ok, d = '') => { res.push(ok); console.log((ok ? 'OK  ' : 'ÉCHEC ') + nom + (d ? ' — ' + d : '')); };
async function connecter(browser, email, mdp = MDP, taille = { width: 1280, height: 900 }) {
  const ctx = await browser.newContext({ viewport: taille }); const page = await ctx.newPage();
  await page.goto(BASE + '/login'); await page.fill('input[name=email]', email); await page.fill('input[name=motDePasse]', mdp);
  await page.click('button[type=submit]'); return { ctx, page };
}
const tentative = async (browser, email, mdp) => { const x = await connecter(browser, email, mdp); await x.page.waitForTimeout(1500); const url = x.page.url(); await x.ctx.close(); return url.includes('/accueil'); };

(async () => {
  const browser = await chromium.launch();
  const rh = await connecter(browser, 'm.durand@entreprise.fr'); await rh.page.waitForURL('**/accueil');

  // --- Menu et barre du haut
  const nav = await rh.page.locator('nav[aria-label="Navigation principale"] a').allInnerTexts();
  check('RH : menu complet (Comptes, Calendrier, Paie)', ['Comptes', 'Calendrier', 'Paie', 'Import CSV', 'Réglages'].every((t) => nav.some((n) => n.includes(t))), nav.length + ' liens');
  check('Accueil : titre et indicateurs RH', /Bonjour Maxime/.test(await rh.page.locator('h1').innerText()) && (await rh.page.locator('.kpi').count()) >= 4);

  // --- Mot de passe oublié : réinitialisation par le RH
  await rh.page.goto(BASE + '/comptes?q=s.meyer');
  check('Comptes : filtre par e-mail', (await rh.page.locator('tbody tr').count()) === 1);
  await rh.page.getByRole('button', { name: /Réinitialiser le mot de passe/ }).click();
  await rh.page.waitForSelector('output');
  const provisoire = (await rh.page.locator('output').innerText()).trim();
  check('Mot de passe provisoire affiché une seule fois', /^[A-Za-z2-9]{4}-[A-Za-z2-9]{4}-[A-Za-z2-9]{3}$/.test(provisoire), provisoire.replace(/./g, '•'));
  await rh.page.reload();
  check('Après rechargement : le mot de passe n\'est plus affiché', (await rh.page.locator('output').count()) === 0);
  check('Ancien mot de passe refusé', !(await tentative(browser, 's.meyer@entreprise.fr', MDP)));
  check('Mot de passe provisoire accepté', await tentative(browser, 's.meyer@entreprise.fr', provisoire));

  // --- Désactivation / réactivation
  await rh.page.getByRole('button', { name: 'Désactiver' }).click(); await rh.page.waitForSelector('.succes');
  check('Compte désactivé : connexion refusée', !(await tentative(browser, 's.meyer@entreprise.fr', provisoire)));
  await rh.page.reload(); await rh.page.getByRole('button', { name: 'Réactiver' }).click(); await rh.page.waitForSelector('.succes');
  check('Compte réactivé : connexion possible', await tentative(browser, 's.meyer@entreprise.fr', provisoire));

  // --- Droits
  const c = await connecter(browser, 'c.fontaine@entreprise.fr'); await c.page.waitForURL('**/accueil');
  await c.page.goto(BASE + '/comptes'); check('Collaborateur : /comptes interdit', c.page.url().includes('acces=refuse'));
  check('Collaborateur : pas de lien Comptes ni Import', (await c.page.locator('nav a[href="/comptes"], nav a[href="/import"]').count()) === 0);
  const m = await connecter(browser, 'a.francois@entreprise.fr'); await m.page.waitForURL('**/accueil');
  await m.page.goto(BASE + '/comptes'); check('Manager : /comptes interdit', m.page.url().includes('acces=refuse'));

  // --- Notifications : saisie par substitution -> le collaborateur est prévenu
  await rh.page.goto(BASE + '/substitution');
  await rh.page.selectOption('select[name=idCollaborateur]', '1004'); await rh.page.selectOption('select[name=type]', 'Autre');
  await rh.page.fill('input[name=dateDebut]', '2027-09-13'); await rh.page.fill('input[name=dateFin]', '2027-09-14');
  await rh.page.getByRole('button', { name: 'Enregistrer la demande' }).click(); await rh.page.waitForSelector('main .succes');
  const idCol = await rh.page.evaluate(async () => (await (await fetch('/collaborateurs/1004')).text()).match(/<h1[^>]*>([^<]*)/)?.[1] ?? '');
  check('Fiche 1004 accessible (cible de la substitution)', idCol.length > 0, idCol);
  const nb = await rh.page.locator('a[href="/notifications"] .compteur').count();
  check('Cloche : pas de compteur pour le RH sans notification', nb === 0);

  // --- Recherche globale
  await rh.page.goto(BASE + '/accueil'); await rh.page.fill('input[aria-label="Recherche globale"]', 'Meyer'); await rh.page.press('input[aria-label="Recherche globale"]', 'Enter'); await rh.page.waitForURL(/recherche\?q=Meyer/);
  check('Recherche : résultats pour « Meyer »', (await rh.page.locator('tbody tr').count()) >= 1);
  await c.page.goto(BASE + '/recherche?q=a'); check('Recherche : 1 caractère = invite à préciser', /au moins 2 caractères/.test(await c.page.locator('main').innerText()));
  await c.page.goto(BASE + '/recherche?q=Fontaine'); const lignesC = await c.page.locator('tbody tr').count();
  check('Collaborateur : la recherche ne renvoie que sa propre fiche', lignesC <= 1, lignesC + ' ligne(s)');
  await c.page.goto(BASE + '/recherche?q=' + encodeURIComponent('%')); check('Recherche : caractère joker neutralisé', (await c.page.locator('tbody tr').count()) === 0);

  // --- Calendrier
  await rh.page.goto(BASE + '/calendrier?mois=2027-09');
  check('Calendrier : septembre 2027, 7 colonnes', /septembre 2027/i.test(await rh.page.locator('h1 + p, .page-entete').first().innerText()) && (await rh.page.locator('table.calendrier thead th').count()) === 7);
  check('Calendrier : absence saisie visible (13 et 14 septembre)', (await rh.page.locator('table.calendrier .evt').count()) >= 2);
  await rh.page.goto(BASE + '/calendrier?mois=2027-99'); check('Calendrier : mois invalide ramené au mois courant', (await rh.page.locator('table.calendrier').count()) === 1);
  await m.page.goto(BASE + '/calendrier'); check('Manager : calendrier de son équipe', /équipe/i.test(await m.page.locator('h1').innerText()));

  // --- Thème sombre mémorisé
  await rh.page.goto(BASE + '/accueil'); await rh.page.click('button[aria-label="Passer au thème sombre"]');
  check('Thème sombre appliqué', (await rh.page.evaluate(() => document.documentElement.dataset.theme)) === 'dark');
  await rh.page.reload(); check('Thème sombre mémorisé après rechargement', (await rh.page.evaluate(() => document.documentElement.dataset.theme)) === 'dark');
  await rh.page.screenshot({ path: '/tmp/lot7-accueil-sombre.png', fullPage: true });
  await rh.page.click('button[aria-label="Passer au thème clair"]'); await rh.page.screenshot({ path: '/tmp/lot7-accueil.png', fullPage: true });

  // --- Mobile : menu repliable, pas de débordement
  const mob = await connecter(browser, 'm.durand@entreprise.fr', MDP, { width: 390, height: 800 }); await mob.page.waitForURL('**/accueil');
  for (const u of ['/accueil', '/comptes', '/calendrier', '/collaborateurs', '/notifications']) {
    await mob.page.goto(BASE + u); await mob.page.waitForTimeout(250);
    check(`Mobile ${u} : pas de débordement horizontal`, !(await mob.page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2)));
  }
  await mob.page.goto(BASE + '/accueil');
  check('Mobile : menu replié au départ', !(await mob.page.locator('.lateral a[href="/paie"]').isVisible()));
  await mob.page.click('label.menu-burger'); await mob.page.waitForTimeout(350);
  check('Mobile : menu ouvert par le bouton', await mob.page.locator('.lateral a[href="/paie"]').isVisible());
  await mob.page.screenshot({ path: '/tmp/lot7-mobile-menu.png' });

  const ok = res.filter(Boolean).length;
  console.log(`\n${ok}/${res.length} vérifications réussies`);
  await browser.close(); process.exit(ok === res.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
