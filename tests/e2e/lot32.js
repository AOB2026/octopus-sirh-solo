// Lot 45 : volet droit rétractable (planning sur deux jours, actualités selon abonnements, offres du CSE), pages Actualités et CSE.
const { chromium } = require('playwright');
const BASE = 'http://localhost:3100';
const res = [];
const check = (nom, ok, d = '') => { res.push(ok); console.log((ok ? 'OK  ' : 'ÉCHEC ') + nom + (d ? ' — ' + d : '')); };

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' }); const p = await ctx.newPage();
  await p.goto(BASE + '/login');
  await p.locator('.raccourcis-demo button', { hasText: 'Salarié' }).click(); await p.waitForURL('**/accueil');
  const volet = p.locator('aside.volet-droit');
  check('Volet droit affiché avec quatre bulles (aide, planning, actualités, CSE)', await volet.isVisible() && (await volet.locator('.bulle-volet').count()) === 4);
  const plan = (await volet.locator('#titre-planning').locator('..').innerText()).replace(/\s+/g, ' ');
  check('Micro-planning : aujourd\'hui et demain', /Aujourd'hui/i.test(plan) && /Demain/i.test(plan), plan.slice(0, 120));
  const ce = volet.locator('#bulle-ce');
  const t1 = await ce.locator('.vignette-titre').innerText();
  await ce.getByRole('button', { name: /suivant/ }).click();
  const t2 = await ce.locator('.vignette-titre').innerText();
  check('Bulle CSE : défilement par bouton suivant', t1 !== t2 && /€ au lieu de/.test(await ce.locator('.vignette').innerText()));
  await ce.locator('.vignette-titre').click(); await p.waitForURL('**/ce**');
  check('Clic sur une offre : page des offres du CSE', /Offres du CSE/i.test(await p.locator('main h1').innerText()) && (await p.locator('main article').count()) >= 10);
  const actus = p.locator('#bulle-actus');
  check('Bulle actualités alimentée', (await actus.locator('.vignette-titre').count()) === 1);
  // Repli mémorisé
  await p.getByRole('button', { name: 'Replier le volet' }).click();
  check('Volet replié', await p.locator('#volet-contenu').isHidden());
  await p.waitForTimeout(800); await p.reload();
  check('Repli mémorisé après rechargement', await p.locator('#volet-contenu').isHidden() && (await p.locator('.volet-bascule').getAttribute('aria-expanded')) === 'false');
  await p.getByRole('button', { name: 'Déplier le volet' }).click(); await p.waitForTimeout(800);
  check('Volet redéployé', await p.locator('#volet-contenu').isVisible());
  // Abonnements : ne garder que la sécurité
  await p.goto(BASE + '/compte');
  for (const cb of await p.locator('input[name=abonnements]').all()) { const v = await cb.getAttribute('value'); if ((v === 'securite') !== (await cb.isChecked())) await cb.click(); }
  await p.getByRole('button', { name: /Enregistrer/ }).click(); await p.locator('p.succes').waitFor();
  await p.goto(BASE + '/accueil');
  const et = await p.locator('#bulle-actus .etiquette').innerText();
  check('Actualités filtrées par abonnement (sécurité)', /Sécurité/i.test(et), et);
  // RH publie
  const ctx2 = await browser.newContext({ viewport: { width: 1440, height: 900 } }); const r = await ctx2.newPage();
  await r.goto(BASE + '/login'); await r.locator('.raccourcis-demo button', { hasText: 'RH' }).click(); await r.waitForURL('**/accueil');
  await r.goto(BASE + '/actualites');
  await r.selectOption('select[name=theme]', 'securite');
  await r.fill('input[name=titre]', 'Formation extincteurs e2e');
  await r.fill('input[name=resume]', 'Session de manipulation des extincteurs');
  await r.getByRole('button', { name: 'Publier' }).click(); await r.locator('p.succes').waitFor();
  check('RH : actualité publiée et listée', /Formation extincteurs e2e/.test(await r.locator('.liste-actus').innerText()));
  await r.locator('.liste-actus a', { hasText: 'Formation extincteurs e2e' }).click(); await r.waitForURL(/\/actualites\/\d+/);
  check('Page détail de l\'actualité', /Formation extincteurs e2e/.test(await r.locator('main h1').innerText()));
  await p.goto(BASE + '/actualites');
  check('Salarié : pas de formulaire de publication', (await p.locator('select[name=theme]').count()) === 0);
  // Mobile : volet sous le contenu
  await p.setViewportSize({ width: 390, height: 800 }); await p.goto(BASE + '/accueil');
  check('Mobile : volet sous le contenu, sans débordement', await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  await browser.close();
  const ok = res.filter(Boolean).length;
  console.log(`${ok}/${res.length} vérifications réussies`);
  process.exit(ok === res.length ? 0 : 1);
})().catch((e) => { console.error('Error', e); process.exit(1); });
