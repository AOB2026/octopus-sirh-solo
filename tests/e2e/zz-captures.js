// Outil (hors campagne) : captures d'écran des pages principales pour vérifier la mise en page.
const { chromium } = require('playwright');
const BASE = 'http://localhost:3100';
const PAGES = (process.env.CAPTURES || '/accueil,/entree?vue=creer,/entree?vue=pourvoir').split(',');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }); const p = await ctx.newPage();
  await p.goto(BASE + '/login'); await p.locator('.raccourcis-demo button', { hasText: 'RH' }).click(); await p.waitForURL('**/accueil');
  let k = 0;
  for (const u of PAGES) { await p.goto(BASE + u); await p.waitForTimeout(700); await p.screenshot({ path: `/tmp/cap-${k++}.png`, fullPage: !!process.env.PLEINE }); }
  // Lien du futur salarié (premier contrat en création)
  await p.goto(BASE + '/entree?vue=contrats'); const lien = await p.locator('table a[href^="/entree/contrats/"]').first().getAttribute('href').catch(() => null);
  if (lien) { await p.goto(BASE + lien + '?onglet=salarie'); await p.screenshot({ path: '/tmp/cap-contrat.png' });
    if (await p.getByRole('button', { name: 'Générer le lien seulement' }).count()) { await p.getByRole('button', { name: 'Générer le lien seulement' }).click(); await p.locator('#lien-a-copier').waitFor().catch(() => {}); }
    const l = await p.locator('#lien-a-copier').inputValue().catch(() => null);
    if (l) { const m = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage(); await m.goto(l); await m.screenshot({ path: '/tmp/cap-embauche-mobile.png', fullPage: true }); } }
  await b.close();
})();
