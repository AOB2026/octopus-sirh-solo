// Correctifs : mode de déplacement dans le dossier, cloche rafraîchie après action, traduction des écrans, échéances futures.
const { chromium } = require('playwright');
const BASE = 'http://localhost:3100';
const res = [];
const check = (nom, ok, d = '') => { res.push(ok); console.log((ok ? 'OK  ' : 'ÉCHEC ') + nom + (d ? ' — ' + d : '')); };
async function connexion(browser, profil) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } }); const p = await ctx.newPage();
  await p.goto(BASE + '/login'); await p.locator('.raccourcis-demo button', { hasText: profil }).click(); await p.waitForURL('**/accueil'); return p;
}
const compteur = async (p) => { const c = p.locator('a[href="/notifications"] .compteur'); return (await c.count()) ? Number(await c.innerText()) : 0; };
(async () => {
  const browser = await chromium.launch();
  const s = await connexion(browser, 'Salarié');
  await s.goto(BASE + '/mobilite'); await s.fill('input[name=distanceKm]', '5'); await s.locator('.mode-mobilite').nth(3).click();
  await s.getByRole('button', { name: 'Envoyer mon choix au manager' }).click(); await s.locator('p.succes').waitFor();
  const m = await connexion(browser, 'Manager');
  const avant = await compteur(m);
  check('Manager : alerte dans la cloche', avant >= 1, String(avant));
  await m.goto(BASE + '/notifications');
  await m.getByRole('button', { name: 'Choix de mobilité à valider' }).first().click(); await m.waitForURL('**/mobilite');
  const apresOuverture = await compteur(m);
  check('Ouvrir la notification la marque comme lue (cloche à jour)', apresOuverture === avant - 1, `${avant} → ${apresOuverture}`);
  await m.locator('li.choix-a-valider').first().getByRole('button', { name: 'Valider' }).click();
  await m.waitForFunction(() => document.querySelectorAll('li.choix-a-valider').length === 0, null, { timeout: 15000 });
  check('Après validation, la cloche ne compte plus cette alerte', (await compteur(m)) <= apresOuverture);
  // Dossier : mode de déplacement
  await s.goto(BASE + '/collaborateurs/1008');
  const syn = await s.locator('dl.fiche').innerText();
  check('Mon dossier : mode de déplacement affiché', /Mode de déplacement/.test(syn) && /Vélo/.test(syn) && /prime/.test(syn), syn.match(/Mode de déplacement[^\n]*\n?[^\n]*/)?.[0]);
  await s.goto(BASE + '/profil');
  check('Mon profil : mode de déplacement', /Vélo/.test(await s.locator('#t-perso').locator('..').innerText()));
  await m.goto(BASE + '/collaborateurs/1008');
  check('Manager : mode visible dans la fiche', /Vélo/.test(await m.locator('dl.fiche').innerText()));
  // Langue
  await s.goto(BASE + '/compte'); await s.selectOption('select[name=langue]', 'en'); await s.getByRole('button', { name: /Enregistrer mes paramètres|Save my settings/ }).click(); await s.locator('p.succes').waitFor();
  await s.goto(BASE + '/absences');
  await s.waitForFunction(() => document.documentElement.lang === 'en');
  check('Anglais : page Absences traduite', /My absences/.test(await s.locator('main h1').innerText()) && /New request/.test(await s.locator('main').innerText()));
  await s.locator('.lateral a[href="/mobilite"]').click(); await s.waitForURL('**/mobilite'); await s.waitForTimeout(500);
  check('Anglais : navigation vers Prime mobilité traduite', /Mobility allowance/.test(await s.locator('main h1').innerText()) && /Simulate and choose/.test(await s.locator('main').innerText()));
  await s.goto(BASE + '/accueil'); await s.waitForTimeout(300);
  check('Anglais : volet droit traduit', /My schedule/.test(await s.locator('aside.volet-droit').innerText()));
  await s.goto(BASE + '/compte'); await s.selectOption('select[name=langue]', 'fr'); await s.getByRole('button', { name: /Save my settings|Enregistrer mes paramètres/ }).click(); await s.locator('p.succes').waitFor();
  await s.goto(BASE + '/absences');
  check('Retour au français', /Mes absences/.test(await s.locator('main h1').innerText()));
  // Échéances : séminaire à venir dans les actualités
  await s.goto(BASE + '/actualites');
  check('Événements de démonstration à venir', /événement le/.test(await s.locator('.liste-actus').innerText()));
  await browser.close();
  const ok = res.filter(Boolean).length;
  console.log(`${ok}/${res.length} vérifications réussies`);
  process.exit(ok === res.length ? 0 : 1);
})().catch((e) => { console.error('Error', e); process.exit(1); });
