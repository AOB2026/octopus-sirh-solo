// Test de bout en bout (navigateur). Prérequis : application lancée sur le port 3100 avec SESSION_SECRET défini,
// base chargée par « npm run db:seed », et « npx playwright install chromium ». Lancer : node tests/e2e/parcours-roles.js
const { chromium } = require('playwright');
const fs = require('fs');
const BASE = 'http://localhost:3100';
const MDP = 'Octopus!2026';
const res = [];
const check = (nom, ok, detail = '') => { res.push({ nom, ok }); console.log((ok ? 'OK  ' : 'ÉCHEC ') + nom + (detail ? ' — ' + detail : '')); };

async function connecter(browser, email, mdp = MDP) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(BASE + '/login');
  await page.fill('input[name=email]', email);
  await page.fill('input[name=motDePasse]', mdp);
  await page.click('button[type=submit]');
  return { ctx, page };
}
const nbLignes = async (page) => page.locator('tbody tr').count();

(async () => {
  const browser = await chromium.launch();

  // 1. Non connecté
  { const ctx = await browser.newContext(); const p = await ctx.newPage();
    await p.goto(BASE + '/collaborateurs'); check('Visiteur non connecté renvoyé vers la connexion', p.url().endsWith('/login'));
    await p.goto(BASE + '/import'); check('Visiteur non connecté ne voit pas /import', p.url().endsWith('/login'));
    await ctx.close(); }

  // 2. Mauvais mot de passe
  { const { ctx, page } = await connecter(browser, 'm.durand@entreprise.fr', 'mauvais');
    await page.waitForSelector('main .erreur');
    const t = await page.locator('main .erreur').innerText();
    check('Mauvais mot de passe refusé avec message générique', /incorrect/.test(t) && page.url().endsWith('/login'), t);
    await ctx.close(); }

  // 3. Cookie falsifié
  { const ctx = await browser.newContext(); await ctx.addCookies([{ name: 'octopus_session', value: 'abc.def', url: BASE }]);
    const p = await ctx.newPage(); await p.goto(BASE + '/accueil');
    check('Cookie de session falsifié refusé', p.url().endsWith('/login')); await ctx.close(); }

  // 4. RH_ADMIN
  { const { ctx, page } = await connecter(browser, 'm.durand@entreprise.fr');
    await page.waitForURL('**/accueil');
    check('RH_ADMIN connecté', /Bonjour Maxime/.test(await page.locator('h1').innerText()));
    await page.goto(BASE + '/collaborateurs');
    check('RH_ADMIN voit 100 collaborateurs', /100 résultats/.test(await page.locator('.sous-titre').innerText()));
    await page.goto(BASE + '/collaborateurs/1001?onglet=remuneration');
    const f = await page.locator('main').innerText();
    check('RH_ADMIN voit le salaire (2 151,01 €) et les accents', /2\s151,01/.test(f) && /Employé N3/.test(f));
    // Import du vrai fichier
    await page.goto(BASE + '/import');
    await page.setInputFiles('input[type=file]', 'data/collaborateurs.csv');
    await page.click('main form button[type=submit]');
    await page.waitForSelector('h2:has-text("Résultat")');
    const r = await page.locator('section[aria-live]').innerText();
    check('Réimport : 100 inchangées, aucun doublon, 0 compte créé', /100\s+importées \(0 créées, 0 modifiées, 100 inchangées\)/.test(r.replace(/\n/g, ' ')) && /0\s+comptes/.test(r.replace(/\n/g, ' ')), r.replace(/\n+/g, ' | ').slice(0, 160));
    check('Format détecté : windows-1252 et point-virgule', /windows-1252/.test(r) && /«\s*;\s*»/.test(r));
    await page.screenshot({ path: '/tmp/import-ok.png', fullPage: true });
    // Import d'un fichier défectueux
    fs.writeFileSync('/tmp/mauvais.csv', 'id_collaborateur;nom;prenom;email;date_naissance;date_embauche;type_contrat;code_service;intitule_poste;niveau_classification;salaire_brut_mensuel;taux_temps_travail;solde_cp;solde_rtt;id_manager;profil_acces\n' +
      '9001;TEST;Alice;alice@x.fr;31/02/1980;01/01/2020;CDI;RH;Assistante;Employé N1;2000;1.0;5;1;;COLLABORATEUR\n' +
      '9002;TEST;Bob;bob@x.fr;01/01/1985;01/01/2020;Intérim;RH;Assistant;Employé N1;2000;1.0;5;1;;COLLABORATEUR\n' +
      '9003;TEST;Carla;carla@x.fr;01/01/1985;01/01/2020;CDD;RH;Assistante;Employé N1;2000;1.0;5;1;;COLLABORATEUR\n', 'latin1');
    await page.setInputFiles('input[type=file]', '/tmp/mauvais.csv');
    await page.click('main form button[type=submit]');
    await page.waitForFunction(() => /3\s*lignes lues/.test(document.body.innerText.replace(/\n/g, ' ')) || document.body.innerText.includes('rejetées'), null, { timeout: 15000 });
    await page.waitForTimeout(800);
    const m = (await page.locator('main').innerText());
    check('Fichier défectueux : 2 rejetées avec messages clairs', /31\/02\/1980/.test(m) && /Intérim/.test(m) && /2\s+rejetées/.test(m.replace(/\n/g, ' ')), '');
    check('Avertissement CDD sans date de fin affiché', /devrait avoir une date de fin/.test(m));
    await page.screenshot({ path: '/tmp/import-erreurs.png', fullPage: true });
    await page.goto(BASE + '/collaborateurs');
    check('Les lignes rejetées n\'ont pas été importées (toujours 101 avec Carla)', /101 résultats/.test(await page.locator('.sous-titre').innerText()));
    await ctx.close(); }

  // 5. MANAGER
  { const { ctx, page } = await connecter(browser, 'a.francois@entreprise.fr');
    await page.waitForURL('**/accueil');
    await page.goto(BASE + '/import');
    check('MANAGER renvoyé hors de /import', page.url().includes('/accueil?acces=refuse'));
    check('Message « pas d\'accès » affiché', /pas accès/.test(await page.locator('main p.erreur').innerText()));
    check('MANAGER ne voit pas le lien Import', (await page.locator('nav >> text=Import CSV').count()) === 0);
    await page.goto(BASE + '/collaborateurs');
    const n = await nbLignes(page);
    check('MANAGER voit son équipe + lui-même (6 fiches)', n === 6, `${n} lignes`);
    const r1 = await page.goto(BASE + '/collaborateurs/1001');
    check('Fiche hors équipe : introuvable (404)', r1.status() === 404);
    await page.goto(BASE + '/collaborateurs/1004');
    const eq = await page.locator('main').innerText();
    check('Fiche d\'un membre de l\'équipe : ouverte, sans salaire', !/Salaire brut/.test(eq) && /Chargé de recrutement|Christophe/.test(eq));
    await page.goto(BASE + '/collaborateurs/1002?onglet=remuneration');
    check('Sa propre fiche : salaire visible', /Salaire brut mensuel/.test(await page.locator('main').innerText()));
    await ctx.close(); }

  // 6. COLLABORATEUR
  { const { ctx, page } = await connecter(browser, 's.meyer@entreprise.fr');
    await page.waitForURL('**/accueil');
    await page.goto(BASE + '/collaborateurs');
    check('COLLABORATEUR ne voit que lui (1 fiche)', (await nbLignes(page)) === 1);
    const r2 = await page.goto(BASE + '/collaborateurs/1002'); check('Fiche d\'un autre : introuvable (404)', r2.status() === 404);
    await page.goto(BASE + '/import'); check('COLLABORATEUR renvoyé hors de /import', page.url().includes('acces=refuse'));
    await page.goto(BASE + '/collaborateurs/1001');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: '/tmp/mobile-fiche.png', fullPage: true });
    // déconnexion
    await page.click('[aria-label="Déconnexion"]'); await page.waitForURL('**/login');
    await page.goto(BASE + '/accueil'); check('Après déconnexion, accès refusé', page.url().endsWith('/login'));
    await ctx.close(); }

  await browser.close();
  const ko = res.filter(r => !r.ok).length;
  console.log(`\n${res.length - ko}/${res.length} contrôles réussis`);
  process.exit(ko ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
