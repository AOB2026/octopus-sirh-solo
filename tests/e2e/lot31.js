// Lots 43-44 : connexion (raccourcis de démonstration), Octo en mini-fenêtre, profil, paramètres (langue, photo), favoris, catégories repliables.
const path = require('path');
const { chromium } = require('playwright');
const BASE = 'http://localhost:3100';
const res = [];
const check = (nom, ok, d = '') => { res.push(ok); console.log((ok ? 'OK  ' : 'ÉCHEC ') + nom + (d ? ' — ' + d : '')); };

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } }); const p = await ctx.newPage();
  await p.goto(BASE + '/');
  check('Page d\'accueil publique = page de connexion', /\/login$/.test(p.url()));
  check('Raccourcis de démonstration : RH, Manager, Salarié', (await p.locator('.raccourcis-demo button').count()) === 3);
  await p.locator('.raccourcis-demo button', { hasText: 'Salarié' }).click(); await p.waitForURL('**/accueil');
  check('Connexion en un clic (salarié)', /Jean/.test(await p.locator('.lien-profil').innerText()));
  // Octo en mini-fenêtre
  await p.getByRole('button', { name: /Une question \? Octo/ }).click();
  await p.locator('.octo-fenetre #question-assistant').fill('Combien de RTT ai-je ?');
  await p.locator('.octo-fenetre').getByRole('button', { name: 'Envoyer' }).click();
  await p.locator('.octo-fenetre .assistant-bulle').nth(1).waitFor();
  check('Octo s\'ouvre en mini-fenêtre et répond sur la page en cours', /de RTT/.test(await p.locator('.octo-fenetre .assistant-bulle').nth(1).innerText()) && /\/accueil$/.test(p.url()));
  await p.keyboard.press('Escape');
  check('Octo se ferme avec Échap', await p.locator('.octo-fenetre').isHidden());
  // Profil
  await p.locator('.lien-profil').click(); await p.waitForURL('**/profil');
  const t = (await p.locator('main').innerText()).replace(/\s+/g, ' ');
  check('Profil : données personnelles, contacts RH, manager, équipe', ['Mes données personnelles', 'Mes contacts RH', 'Mon manager', 'Mon équipe'].every((x) => t.includes(x)) && /Adrien|FRANCOIS|François/i.test(t));
  // Favoris et catégories
  await p.getByRole('button', { name: 'Ajouter aux favoris : Calendrier' }).click();
  await p.waitForTimeout(800); await p.reload();
  check('Favori : catégorie « Favoris » en tête du menu', /^favoris/i.test(await p.locator('.lateral nav .menu-bloc').first().innerText()) && /Calendrier/.test(await p.locator('.lateral nav .menu-bloc').first().innerText()));
  const bt = p.locator('.lateral nav button.bascule-groupe', { hasText: 'Talents' });
  await p.waitForLoadState('networkidle'); const avantBt = await bt.getAttribute('aria-expanded'); await bt.click();
  await p.waitForFunction(() => document.querySelector('#groupe-talents')?.hidden === true, null, { timeout: 5000 }).catch(() => {});
  check('Catégorie repliée (bouton aria-expanded)', (await bt.getAttribute('aria-expanded')) === 'false' && await p.locator('#groupe-talents').isHidden(), 'avant=' + avantBt + ' apres=' + (await bt.getAttribute('aria-expanded')) + ' n=' + (await bt.count()));
  await p.waitForTimeout(800); await p.reload();
  check('Repli mémorisé', (await p.locator('.lateral nav button.bascule-groupe', { hasText: 'Talents' }).getAttribute('aria-expanded')) === 'false');
  await p.locator('.lateral nav button.bascule-groupe', { hasText: 'Talents' }).click(); await p.waitForTimeout(500);
  // Paramètres : photo et langue
  await p.goto(BASE + '/compte');
  await p.locator('input[type=file]').setInputFiles(path.join(__dirname, 'photo-test.png'));
  await p.locator('img.photo-apercu').waitFor();
  await p.selectOption('select[name=langue]', 'en');
  await p.getByRole('button', { name: /Enregistrer mes paramètres|Save my settings/ }).click(); await p.getByText('Paramètres enregistrés.').waitFor();
  await p.goto(BASE + '/accueil');
  check('Photo affichée dans la barre supérieure', (await p.locator('.lien-profil img.avatar-photo').count()) === 1);
  check('Langue anglaise : menu traduit', /Home/.test(await p.locator('.lateral nav').innerText()) && /HR portal/i.test(await p.locator('.lateral nav').innerText()));
  await p.goto(BASE + '/compte'); await p.selectOption('select[name=langue]', 'fr'); await p.getByRole('button', { name: /Enregistrer mes paramètres|Save my settings/ }).click(); await p.getByText('Paramètres enregistrés.').waitFor();
  await browser.close();
  const ok = res.filter(Boolean).length;
  console.log(`${ok}/${res.length} vérifications réussies`);
  process.exit(ok === res.length ? 0 : 1);
})().catch((e) => { console.error('Error', e); process.exit(1); });
