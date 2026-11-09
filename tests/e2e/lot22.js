// Test de bout en bout du lot 22 : application installable (PWA) et widgets d'accueil.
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
  const anon = await (await browser.newContext()).newPage();
  const m = await anon.request.get(BASE + '/manifest.webmanifest');
  const mj = m.ok() ? await m.json() : {};
  check('Manifeste public avec nom, mode autonome et icônes', m.ok() && mj.name === 'Octopus SIRH' && mj.display === 'standalone' && mj.icons.length >= 3);
  let icones = true; for (const i of mj.icons || []) icones = icones && (await anon.request.get(BASE + i.src)).ok();
  check('Icônes accessibles', icones);
  const sw = await anon.request.get(BASE + '/sw.js');
  check('Service worker servi sans cache de pages', sw.ok() && /navigate/.test(await sw.text()) && !/addAll\(\[.*accueil/.test(await sw.text()));
  check('Page hors connexion', (await anon.request.get(BASE + '/hors-ligne.html')).ok());

  const rh = await connecter(browser, 'm.durand@entreprise.fr');
  await rh.page.waitForSelector('link[rel=manifest]', { state: 'attached', timeout: 10000 }).catch(() => {});
  check('Lien vers le manifeste dans la page', (await rh.page.locator('link[rel=manifest]').count()) === 1);
  check('Icône tactile', (await rh.page.locator('link[rel=apple-touch-icon]').count()) >= 1);
  check('RH : indicateurs RH sur l\'accueil', (await rh.page.getByRole('heading', { name: /Indicateurs RH sur 12 mois/ }).count()) === 1 && (await rh.page.getByText('turnover', { exact: true }).count()) === 1);
  check('RH : widget À venir', (await rh.page.getByRole('heading', { name: /À venir dans les 14 jours/ }).count()) === 1);
  const mg = await connecter(browser, 'a.francois@entreprise.fr');
  check('Manager : pas d\'indicateurs RH', (await mg.page.getByRole('heading', { name: /Indicateurs RH/ }).count()) === 0);
  const co = await connecter(browser, 'j.noel@entreprise.fr');
  check('Collaborateur : pas d\'indicateurs RH (données salariales)', (await co.page.getByRole('heading', { name: /Indicateurs RH/ }).count()) === 0 && (await co.page.getByText(/masse salariale/).count()) === 0);
  await browser.close();
  const ko = res.filter((x) => !x).length;
  console.log(ko === 0 ? `Lot 22 réussi : ${res.length} contrôles` : `ÉCHEC : ${ko} contrôle(s) en échec`);
  process.exit(ko ? 1 : 0);
})();
