// Lot 49 : dossier en onglets, calendrier (filtres localisation/CSP, clic → onglet), organigramme (recherche), tableau de bord (filtres), arborescence Absences.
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
  await r.goto(BASE + '/collaborateurs/1004');
  const onglets = await r.locator('nav.onglets a').allInnerTexts();
  check('RH : 8 onglets du dossier', onglets.length === 8 && /Synthèse/.test(onglets[0]) && onglets.some((o) => /Performance/.test(o)), onglets.join('|'));
  check('Synthèse : établissement, société, CSP', /Établissement/.test(await r.locator('main').innerText()) && /Octopus/.test(await r.locator('main').innerText()));
  await r.locator('nav.onglets a', { hasText: 'Historique carrière' }).click(); await r.waitForURL(/onglet=carriere/);
  check('Onglet carrière : frise avec l\'embauche', /Embauche/.test(await r.locator('ol.frise').innerText()) && (await r.locator('nav.onglets a[aria-current=page]').innerText()) === 'Historique carrière');
  await r.goto(BASE + '/collaborateurs/1004?onglet=remuneration');
  check('Onglet rémunération : salaire de base', /Salaire brut mensuel de base/.test(await r.locator('main').innerText()));
  await r.goto(BASE + '/collaborateurs/1004?onglet=perso');
  check('Onglet infos personnelles (RH)', /Personne à prévenir/.test(await r.locator('main').innerText()));
  // Calendrier
  await r.goto(BASE + '/calendrier');
  check('Calendrier : filtres localisation et CSP', (await r.locator('select[name=etab] option').count()) === 5 && (await r.locator('select[name=csp] option').count()) === 4);
  const avant = await r.locator('.sous-titre').first().innerText();
  await r.selectOption('select[name=csp]', 'Cadre'); await r.getByRole('button', { name: 'Filtrer' }).click(); await r.waitForURL(/csp=Cadre/);
  const apres = await r.locator('.sous-titre').first().innerText();
  check('Filtre CSP : moins de personnes', parseInt(apres) < parseInt(avant), `${parseInt(avant)} → ${parseInt(apres)}`);
  await r.goto(BASE + '/calendrier');
  const lienEvt = r.locator('table.calendrier a.evt').first();
  if (await lienEvt.count()) { const h = await lienEvt.getAttribute('href'); await lienEvt.click(); await r.waitForURL(/\/collaborateurs\/\d+\?onglet=/); check('Clic sur un nom : dossier ouvert sur le bon onglet', /onglet=/.test(r.url()), h); }
  else { const a = r.locator('.agenda a').first(); await a.click(); await r.waitForURL(/\/collaborateurs\/\d+\?onglet=/); check('Clic sur un nom (agenda) : dossier ouvert sur le bon onglet', true); }
  // Organigramme
  await r.goto(BASE + '/organigramme?q=1004');
  check('Organigramme : recherche par matricule', /1 résultat/.test(await r.locator('#t-resultats').innerText()) && (await r.locator('.noeud.trouve').count()) === 1);
  await r.goto(BASE + '/organigramme?q=Logistique');
  check('Organigramme : recherche par société', parseInt(await r.locator('#t-resultats').innerText()) >= 10);
  // Tableau de bord
  await r.goto(BASE + '/pilotage');
  const effTotal = parseInt((await r.locator('.kpi .chiffre').first().innerText()).replace(/\s/g, ''));
  await r.selectOption('select[name=etab]', 'Entrepôt de Gonesse'); await r.getByRole('button', { name: 'Filtrer' }).click(); await r.waitForURL(/etab=/);
  const effF = parseInt((await r.locator('.kpi .chiffre').first().innerText()).replace(/\s/g, ''));
  check('Tableau de bord : filtre établissement', effF > 0 && effF < effTotal && /Vue filtrée/.test(await r.locator('main').innerText()), `${effTotal} → ${effF}`);
  // Absences : arborescence
  const m = await connexion(browser, 'Manager');
  check('Menu : sous-entrées Mes absences / Absences de mon équipe', (await m.locator('.lateral .sous-menu a').allInnerTexts()).join('|').includes('Absences de mon équipe'));
  await m.goto(BASE + '/absences');
  await m.locator('main nav.onglets a', { hasText: 'Absences de mon équipe' }).click(); await m.waitForURL('**/equipe');
  check('Absences : navigation vers l\'équipe', /Mon équipe/.test(await m.locator('main h1').innerText()));
  await m.goto(BASE + '/collaborateurs/1004');
  const om = await m.locator('nav.onglets a').allInnerTexts();
  check('Manager : pas d\'onglet rémunération ni infos perso', !om.some((o) => /rémunération|personnelles/i.test(o)), om.join('|'));
  await m.goto(BASE + '/collaborateurs/1004?onglet=remuneration');
  check('Manager : onglet interdit → synthèse', (await m.locator('nav.onglets a[aria-current=page]').innerText()) === 'Synthèse');
  await browser.close();
  const ok = res.filter(Boolean).length;
  console.log(`${ok}/${res.length} vérifications réussies`);
  process.exit(ok === res.length ? 0 : 1);
})().catch((e) => { console.error('Error', e); process.exit(1); });
