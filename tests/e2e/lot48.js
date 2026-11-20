// Lot 62 : exports PowerPoint (tableau de bord direction, effectifs) et Excel (liste complète des effectifs).
const { chromium } = require('playwright');
const BASE = 'http://localhost:3100';
const res = [];
const check = (nom, ok, d = '') => { res.push(ok); console.log((ok ? 'OK  ' : 'ÉCHEC ') + nom + (d ? ' — ' + d : '')); };
async function connexion(browser, profil) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true }); const p = await ctx.newPage();
  await p.goto(BASE + '/login'); await p.locator('.raccourcis-demo button', { hasText: profil }).click(); await p.waitForURL('**/accueil'); return p;
}
const zip = (b) => b.subarray(0, 2).toString() === 'PK';
(async () => {
  const browser = await chromium.launch();
  const rh = await connexion(browser, 'RH');
  await rh.goto(BASE + '/pilotage?service=LOG');
  const lien = rh.getByRole('link', { name: 'Exporter en PowerPoint' });
  check('Tableau de bord direction : bouton PowerPoint (filtres repris)', /service=LOG/.test(await lien.getAttribute('href')));
  const [d1] = await Promise.all([rh.waitForEvent('download'), lien.click()]);
  check('Direction : fichier .pptx', /\.pptx$/.test(d1.suggestedFilename()));
  const r1 = await rh.request.get(BASE + '/api/pilotage/pptx');
  const b1 = await r1.body();
  check('Direction : PowerPoint avec graphiques natifs', r1.ok() && zip(b1) && /ppt\/charts\/chart/.test(b1.toString('latin1')));
  await rh.goto(BASE + '/effectifs');
  const [d2] = await Promise.all([rh.waitForEvent('download'), rh.getByRole('link', { name: 'Exporter en PowerPoint' }).click()]);
  check('Effectifs : fichier .pptx', /\.pptx$/.test(d2.suggestedFilename()));
  const [d3] = await Promise.all([rh.waitForEvent('download'), rh.getByRole('link', { name: /Exporter en Excel/ }).click()]);
  check('Effectifs : fichier Excel', /\.xlsx$/.test(d3.suggestedFilename()));
  const r3 = await rh.request.get(BASE + '/api/effectifs/xlsx');
  check('Effectifs : Excel valide', r3.ok() && zip(await r3.body()));
  const m = await connexion(browser, 'Manager');
  const [x1, x2, x3] = await Promise.all(['/api/pilotage/pptx', '/api/effectifs/pptx', '/api/effectifs/xlsx'].map((u) => m.request.get(BASE + u)));
  check('Manager : exports refusés', [x1, x2, x3].every((r) => r.status() >= 400));
  await browser.close();
  const ok = res.filter(Boolean).length;
  console.log(`${ok}/${res.length} vérifications réussies`);
  process.exit(ok === res.length ? 0 : 1);
})().catch((e) => { console.error('Error', e); process.exit(1); });
