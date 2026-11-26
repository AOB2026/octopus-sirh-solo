// Lot 68 : menu en arbre par domaine, largeur de page homogène, visuel Octopus (connexion, icônes), organigramme en cartes.
const { chromium } = require('playwright');
const BASE = 'http://localhost:3100';
const res = [];
const check = (nom, ok, d = '') => { res.push(ok); console.log((ok ? 'OK  ' : 'ÉCHEC ') + nom + (d ? ' — ' + d : '')); };
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } }); const p = await ctx.newPage();
  await p.goto(BASE + '/login');
  const fond = await p.locator('img.connexion-image').getAttribute('src');
  check('Connexion : visuel Octopus', /octopus-connexion\.jpg/.test(fond) && (await p.locator('img.connexion-logo').count()) === 1);
  const ic = await ctx.request.get(BASE + '/icons/icon-512.png'), man = await (await ctx.request.get(BASE + '/manifest.webmanifest')).json();
  check('Icône d\'application (512 px) et manifeste', ic.status() === 200 && (await ic.body()).length > 50000 && man.icons.length === 3 && man.background_color === '#03122b');
  await p.locator('.raccourcis-demo button', { hasText: 'RH' }).click(); await p.waitForURL('**/accueil');
  const domaines = (await p.locator('.lateral nav button.bascule-groupe').allInnerTexts()).map((x) => x.trim());
  check('Menu : domaines du SIRH', ['Portail RH', 'Administration du personnel', 'Temps et activités (GTA)', 'Paie', 'Talents', 'Services et avantages', 'Pilotage', 'Administration'].every((d) => domaines.includes(d)), domaines.join(' | '));
  const paie = p.locator('#groupe-paie .menu-ligne', { has: p.locator('a[href="/paie"]') }).first();
  const bt = paie.locator('button.deplier-sous');
  check('Arbre : sous-fonctionnalités de la Paie repliées par défaut', (await bt.getAttribute('aria-expanded')) === 'false' && await paie.locator('.sous-menu').isHidden());
  await bt.click();
  check('Arbre : déploiement (variables, écarts, DataLab, dossiers…)', await paie.locator('.sous-menu a[href="/paie/dossiers"]').isVisible() && (await paie.locator(".sous-menu a").count()) >= 5);
  await paie.locator('.sous-menu a[href="/paie/dossiers"]').click(); await p.waitForURL('**/paie/dossiers');
  check('Arbre : sous-page active mise en évidence', (await p.locator('.sous-menu a[href="/paie/dossiers"]').getAttribute('aria-current')) === 'page' && await p.locator('.sous-menu a[href="/paie/dossiers"]').isVisible());
  // Largeur identique sur toutes les pages
  const larg = {};
  for (const u of ['/accueil', '/cycles', '/entree', '/reporting', '/collaborateurs']) { await p.goto(BASE + u); const b = await p.locator('main').boundingBox(); larg[u] = `${Math.round(b.x)}:${Math.round(b.width)}`; }
  check('Même largeur et mêmes marges sur toutes les pages', new Set(Object.values(larg)).size === 1, JSON.stringify(larg));
  // Organigramme
  await p.goto(BASE + '/organigramme');
  check('Organigramme : direction en haut, colonnes reliées, équipes empilées', (await p.locator('.organi-racine .noeud').count()) >= 1 && (await p.locator('.organi-niveau1 > .organi-colonne').count()) >= 3 && (await p.locator('.organi-pile .noeud').count()) > 50);
  const r = await p.locator('.organi-racine .noeud').first().boundingBox(), z = await p.locator('.arbre-centre').boundingBox();
  check('Organigramme : la direction est visible à l\'ouverture', r.x >= z.x && r.x + r.width <= z.x + z.width + 1, `${Math.round(r.x)} dans ${Math.round(z.x)}–${Math.round(z.x + z.width)}`);
  check('Carte : photo ou initiales, nom, fonction entre parenthèses', /^\(.+\)$/.test((await p.locator('.organi .noeud-poste').first().innerText()).trim()) && (await p.locator('.organi .avatar-orga').count()) >= 100);
  await browser.close();
  const ok = res.filter(Boolean).length;
  console.log(`${ok}/${res.length} vérifications réussies`);
  process.exit(ok === res.length ? 0 : 1);
})().catch((e) => { console.error('Error', e); process.exit(1); });
