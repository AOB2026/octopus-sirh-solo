// Test de bout en bout du lot 16 : accessibilité (axe-core WCAG 2.1 A/AA), lien d'évitement, clavier, mobile sans débordement.
const { chromium } = require('playwright');
const fs = require('fs');
const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const BASE = 'http://localhost:3100', MDP = 'Octopus!2026';
const res = [];
const check = (nom, ok, d = '') => { res.push(ok); console.log((ok ? 'OK  ' : 'ÉCHEC ') + nom + (d ? ' — ' + d : '')); };
const PAGES = ['/accueil', '/collaborateurs', '/pilotage', '/calendrier', '/organigramme', '/documents/generer', '/journal', '/performance', '/demandes', '/sorties', '/competences', '/paie', '/paie/dossiers', '/paie/dossiers/1004', '/paie/retenues', '/paie/reglementaire', '/paie/simulateur', '/paie/solde/1004', '/cycles', '/cycles/definitions', '/cycles/robot', '/paie/regles', '/paie/minima', '/paie/anomalies', '/paie/datalab', '/gta', '/gta/journee', '/gta/saisie-masse', '/gta/periodes', '/gta/compteurs', '/assistant', '/profil', '/compte', '/actualites', '/ce', '/bien-etre', '/bien-etre/signalements', '/reglement-interieur', '/demandes/declarations', '/collaborateurs/1004?onglet=carriere', '/collaborateurs/1004?onglet=perso', '/organigramme?q=dur', '/mobilite', '/entree', '/entree?vue=contrats', '/coffre-fort', '/application', '/rgpd', '/rendez-vous', '/reporting', '/reporting/nouveau?apercu=1&c=nom&c=service&population=a_date'];
(async () => {
  const browser = await chromium.launch();
  for (const [nom, vp] of [['bureau', { width: 1280, height: 900 }], ['mobile', { width: 375, height: 740 }]]) {
    const ctx = await browser.newContext({ viewport: vp, hasTouch: nom === 'mobile', isMobile: nom === 'mobile' }); const page = await ctx.newPage();
    await page.goto(BASE + '/login'); await page.fill('input[name=email]', 'm.durand@entreprise.fr'); await page.fill('input[name=motDePasse]', MDP);
    await page.click('button[type=submit]'); await page.waitForURL('**/accueil');
    const violations = []; const debord = [];
    for (const u of PAGES) {
      await page.goto(BASE + u, { waitUntil: 'networkidle' });
      await page.evaluate(AXE);
      const v = await page.evaluate(async () => (await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] })).violations.map((x) => x.id));
      if (v.length) violations.push(`${u}: ${v.join(',')}`);
      if (nom === 'mobile' && (await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1))) debord.push(u);
    }
    check(`Axe (${nom}) : aucune violation WCAG A/AA sur ${PAGES.length} pages`, violations.length === 0, violations.join(' | '));
    if (nom === 'mobile') check('Mobile : aucun débordement horizontal de la page', debord.length === 0, debord.join(', '));
    if (nom === 'bureau') {
      await page.goto(BASE + '/accueil');
      await page.keyboard.press('Tab');
      check('Clavier : premier arrêt = lien « Aller au contenu »', (await page.evaluate(() => document.activeElement && document.activeElement.textContent)) === 'Aller au contenu');
      await page.keyboard.press('Enter');
      check('Lien d\'évitement : déplace vers le contenu', (await page.evaluate(() => location.hash)) === '#contenu');
      await page.goto(BASE + '/collaborateurs');
      check('Tableaux défilants accessibles au clavier', (await page.locator('.tableau-defilant[tabindex="0"]').count()) > 0);
      await page.goto(BASE + '/organigramme');
      const sommaire = page.locator('.arbre summary').first();
      const avant = await page.locator('.arbre details[open]').count();
      await sommaire.focus(); await page.keyboard.press('Enter');
      check('Organigramme : repli/dépli au clavier', (await page.locator('.arbre details[open]').count()) < avant);
    } else {
      await page.goto(BASE + '/accueil');
      check('Mobile : bouton de menu nommé', /Ouvrir le menu/.test(await page.locator('.menu-burger').innerText()));
      const tailles = await page.evaluate(() => [...document.querySelectorAll('main button, main .btn')].map((b) => b.getBoundingClientRect().height).filter((h) => h > 0));
      check('Mobile : boutons d\'au moins 40 px de haut', tailles.every((h) => h >= 40), `min ${Math.min(...tailles, 999)} px`);
    }
    await ctx.close();
  }
  await browser.close();
  const ko = res.filter((x) => !x).length;
  console.log(ko === 0 ? `Lot 16 réussi : ${res.length} contrôles` : `ÉCHEC : ${ko} contrôle(s) en échec`);
  process.exit(ko ? 1 : 0);
})();
