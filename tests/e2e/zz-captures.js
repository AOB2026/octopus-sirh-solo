// Outil (hors campagne) : captures d'écran des pages principales pour vérifier la mise en page.
const { chromium } = require('playwright');
const BASE = 'http://localhost:3100';
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }); const p = await ctx.newPage();
  await p.goto(BASE + '/login'); await p.screenshot({ path: '/tmp/cap-login.png' });
  await p.locator('.raccourcis-demo button', { hasText: 'RH' }).click(); await p.waitForURL('**/accueil');
  for (const [n, u] of [['accueil', '/accueil'], ['cycles', '/cycles'], ['orga', '/organigramme'], ['entree', '/entree'], ['paie', '/paie/dossiers']]) {
    await p.goto(BASE + u); await p.waitForTimeout(400); await p.screenshot({ path: `/tmp/cap-${n}.png` });
  }
  const m = await b.newContext({ viewport: { width: 390, height: 844 } }); const q = await m.newPage(); await q.goto(BASE + '/login'); await q.screenshot({ path: '/tmp/cap-login-mobile.png' });
  await b.close();
})();
