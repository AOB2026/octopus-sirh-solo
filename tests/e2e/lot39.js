// Lot 52 : coffre-fort numérique (activation depuis le portail, identifiants personnels, documents, service séparé).
const { chromium } = require('playwright');
const BASE = 'http://localhost:3100';
const res = [];
const check = (nom, ok, d = '') => { res.push(ok); console.log((ok ? 'OK  ' : 'ÉCHEC ') + nom + (d ? ' — ' + d : '')); };
async function connexion(browser, profil) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } }); const p = await ctx.newPage();
  await p.goto(BASE + '/login'); await p.locator('.raccourcis-demo button', { hasText: profil }).click(); await p.waitForURL('**/accueil'); return p;
}
(async () => {
  const browser = await chromium.launch();
  const r = await connexion(browser, 'RH');
  // la RH génère une attestation pour 1008 afin d'avoir un document à déposer
  await r.goto(BASE + '/collaborateurs/1008?onglet=documents');
  await r.selectOption('select[name=type]', 'attestation_travail'); await r.getByRole('button', { name: 'Générer' }).click(); await r.waitForTimeout(1200);
  const s = await connexion(browser, 'Salarié');
  await s.locator('.lateral a[href="/coffre-fort"]').click(); await s.waitForURL('**/coffre-fort');
  await s.fill('input[name=email]', 'j.noel@entreprise.fr'); await s.getByRole('button', { name: /lien d'activation/ }).click(); await s.locator('p.erreur').waitFor();
  check('Adresse professionnelle refusée', /personnelle/.test(await s.locator('p.erreur').innerText()));
  await s.fill('input[name=email]', 'jean.noel.perso@exemple.fr'); await s.getByRole('button', { name: /lien d'activation/ }).click(); await s.locator('a.lien-activation').waitFor();
  check('E-mail d\'invitation simulé', /jean.noel.perso@exemple.fr/.test(await s.locator('.courriel-simule').innerText()));
  const lien = await s.locator('a.lien-activation').getAttribute('href');
  // Nouveau navigateur, sans session SIRH : activation
  const v = await (await browser.newContext()).newPage();
  await v.goto(BASE + lien);
  check('Page d\'activation hors SIRH (sans menu)', (await v.locator('.lateral').count()) === 0 && /Coffre-fort numérique/.test(await v.locator('.coffre-entete').innerText()));
  await v.fill('input[name=motDePasse]', 'Coffre-Perso-2026'); await v.fill('input[name=confirmation]', 'Coffre-Perso-2026');
  await v.getByRole('button', { name: 'Activer mon coffre-fort' }).click(); await v.waitForURL('**/coffre');
  await v.locator('h1', { hasText: 'Mes documents' }).waitFor();
  check('Coffre ouvert : attestation déposée', /Attestations/.test(await v.locator('main').innerText()));
  const href = await v.locator('main a[href^="/coffre/document/"]').first().getAttribute('href');
  const rep = await v.context().request.get(BASE + href);
  check('Téléchargement depuis le coffre', rep.status() === 200 && (await rep.body()).subarray(0, 4).toString() === '%PDF');
  const anon = await browser.newContext();
  check('Document inaccessible sans connexion au coffre', (await anon.request.get(BASE + href)).status() === 401);
  check('La session SIRH ne donne pas accès au coffre', (await s.context().request.get(BASE + href)).status() === 401);
  await v.getByRole('button', { name: 'Se déconnecter' }).click(); await v.locator('h1', { hasText: 'Connexion' }).waitFor();
  await v.fill('input[name=email]', 'jean.noel.perso@exemple.fr'); await v.fill('input[name=motDePasse]', 'Coffre-Perso-2026'); await v.getByRole('button', { name: 'Se connecter' }).click();
  await v.locator('h1', { hasText: 'Mes documents' }).waitFor();
  check('Reconnexion avec les identifiants personnels', true);
  await s.reload();
  check('Portail : coffre activé avec lien d\'accès', /Mon coffre-fort est activé/.test(await s.locator('main').innerText()));
  await r.goto(BASE + '/coffre-fort');
  await r.getByRole('button', { name: /tous les coffres/ }).click(); await r.locator('p.succes').waitFor();
  check('RH : dépôt groupé', /coffre/.test(await r.locator('p.succes').innerText()));
  await browser.close();
  const ok = res.filter(Boolean).length;
  console.log(`${ok}/${res.length} vérifications réussies`);
  process.exit(ok === res.length ? 0 : 1);
})().catch((e) => { console.error('Error', e); process.exit(1); });
