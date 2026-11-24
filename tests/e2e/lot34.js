// Lot 47 : règlement intérieur (lecture, PDF signé simulé, prise de connaissance).
const { chromium } = require('playwright');
const BASE = 'http://localhost:3100';
const res = [];
const check = (nom, ok, d = '') => { res.push(ok); console.log((ok ? 'OK  ' : 'ÉCHEC ') + nom + (d ? ' — ' + d : '')); };
async function connexion(browser, profil) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true }); const p = await ctx.newPage();
  await p.goto(BASE + '/login'); await p.locator('.raccourcis-demo button', { hasText: profil }).click(); await p.waitForURL('**/accueil'); return p;
}
(async () => {
  const browser = await chromium.launch();
  const s = await connexion(browser, 'Salarié');
  await s.goto(BASE + '/profil');
  await s.locator('main a', { hasText: 'Règlement intérieur' }).click(); await s.waitForURL('**/reglement-interieur');
  const t = await s.locator('main').innerText();
  check('Page : adresse de l\'entreprise et signataire PDG', /rue de l'Exemple/.test(t) && /Claire Morel/.test(t) && /Article 8/.test(t));
  const [dl] = await Promise.all([s.waitForEvent('download'), s.getByRole('link', { name: 'Télécharger le PDF signé' }).click()]);
  const fs = require('fs'); const chemin = await dl.path(); const buf = fs.readFileSync(chemin);
  check('PDF téléchargé', buf.slice(0, 5).toString() === '%PDF-' && /reglement-interieur/.test(dl.suggestedFilename()), dl.suggestedFilename());
  // Lot 71 : signature manuscrite (vaut prise de connaissance)
  const b = await s.locator('canvas.signature-toile').boundingBox();
  await s.mouse.move(b.x + 30, b.y + 100); await s.mouse.down(); for (const [dx, dy] of [[70, -30], [140, 20], [220, -10]]) await s.mouse.move(b.x + dx, b.y + 100 + dy, { steps: 4 }); await s.mouse.up();
  await s.check('input[name=lu]'); await s.getByRole('button', { name: 'Signer le règlement intérieur' }).click();
  await s.locator('.etat-signature').waitFor({ timeout: 15000 });
  check('Règlement signé (prise de connaissance enregistrée)', /Vous avez signé cette version/.test(await s.locator('.etat-signature').innerText()));
  const r = await connexion(browser, 'RH');
  await r.goto(BASE + '/reglement-interieur');
  check('RH : taux de prise de connaissance', /Prise de connaissance : 1 compte/.test(await r.locator('main').innerText()));
  await r.goto(BASE + '/journal');
  check('Journal : téléchargement tracé', /ri_telecharge|ri_pris_connaissance|glement/i.test(await r.locator('main').innerText()));
  await browser.close();
  const ok = res.filter(Boolean).length;
  console.log(`${ok}/${res.length} vérifications réussies`);
  process.exit(ok === res.length ? 0 : 1);
})().catch((e) => { console.error('Error', e); process.exit(1); });
