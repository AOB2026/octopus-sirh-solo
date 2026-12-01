// Audit d'accessibilité (axe-core, WCAG 2 A/AA) et de l'affichage mobile (débordement horizontal) sur les écrans principaux.
// Usage : node tests/e2e/audit-a11y.js [--strict]   (application démarrée sur le port 3100)
const { chromium } = require('playwright');
const fs = require('fs');
const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const BASE = 'http://localhost:3100', MDP = 'Octopus!2026';
const PAGES = {
  'm.durand@entreprise.fr': ['/accueil', '/gta/badgeuses', '/collaborateurs', '/absences', '/equipe', '/alertes', '/effectifs', '/pilotage', '/calendrier', '/organigramme', '/formation', '/recrutement', '/performance', '/paie', '/documents', '/documents/generer', '/documents/modeles', '/journal', '/comptes', '/reglages', '/visites', '/notifications'],
  'a.francois@entreprise.fr': ['/accueil', '/equipe', '/calendrier', '/performance'],
  'j.noel@entreprise.fr': ['/accueil', '/absences', '/calendrier'],
};
(async () => {
  const browser = await chromium.launch();
  const problemes = []; let pages = 0;
  for (const [email, urls] of Object.entries(PAGES)) {
    for (const [nom, vp] of [['bureau', { width: 1280, height: 900 }], ['mobile', { width: 375, height: 740 }]]) {
      const ctx = await browser.newContext({ viewport: vp }); const page = await ctx.newPage();
      await page.goto(BASE + '/login'); await page.fill('input[name=email]', email); await page.fill('input[name=motDePasse]', MDP);
      await page.click('button[type=submit]'); await page.waitForURL('**/accueil');
      for (const u of urls) {
        await page.goto(BASE + u, { waitUntil: 'networkidle' }); pages++;
        await page.evaluate(AXE);
        const r = await page.evaluate(async () => (await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] })).violations.map((v) => ({ id: v.id, impact: v.impact, n: v.nodes.length, ex: v.nodes[0].html.slice(0, 110) })));
        for (const v of r) problemes.push({ type: 'axe', email, nom, u, ...v });
        const ov = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
        if (nom === 'mobile' && ov.sw > ov.iw + 1) problemes.push({ type: 'debordement', email, nom, u, id: 'scroll-horizontal', n: 1, ex: `${ov.sw}px > ${ov.iw}px` });
      }
      await ctx.close();
    }
  }
  await browser.close();
  const groupes = {};
  for (const p of problemes) { const k = `${p.type}:${p.id}`; (groupes[k] ??= { n: 0, pages: new Set(), ex: p.ex, impact: p.impact }).n += p.n; groupes[k].pages.add(`${p.u}[${p.nom}]`); }
  for (const [k, g] of Object.entries(groupes)) console.log(`${k} (${g.impact ?? ''}) ×${g.n} sur ${g.pages.size} pages — ex. ${g.ex} — ${[...g.pages].slice(0, 4).join(', ')}`);
  console.log(problemes.length === 0 ? `Audit propre : ${pages} pages` : `${Object.keys(groupes).length} type(s) de problèmes sur ${pages} pages`);
  if (process.argv.includes('--strict') && problemes.length) process.exit(1);
})();
