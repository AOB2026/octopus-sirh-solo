// Lot 59 : module Reporting (créer, prévisualiser, exporter en Excel, enregistrer, partager, régénérer, dupliquer).
const { chromium } = require('playwright');
const BASE = 'http://localhost:3100';
const res = [];
const check = (nom, ok, d = '') => { res.push(ok); console.log((ok ? 'OK  ' : 'ÉCHEC ') + nom + (d ? ' — ' + d : '')); };
async function connexion(browser, profil) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true }); const p = await ctx.newPage();
  await p.goto(BASE + '/login'); await p.locator('.raccourcis-demo button', { hasText: profil }).click(); await p.waitForURL('**/accueil'); return p;
}
async function cocher(p, legende, recherche, libelle) {
  const fs = p.locator('fieldset.liste-filtrable', { hasText: legende }).first();
  await fs.locator('input[type=search]').fill(recherche);
  await fs.locator('label.case', { hasText: libelle }).first().locator('input').check();
  await fs.locator('input[type=search]').fill('');
}
(async () => {
  const browser = await chromium.launch();
  const rh = await connexion(browser, 'RH');
  check('Menu Pilotage : Reporting', (await rh.locator('.lateral a[href="/reporting"]').count()) === 1);
  await rh.goto(BASE + '/reporting');
  check('Onglets Mes rapports / Créer un nouveau rapport', (await rh.locator('nav.onglets a').allInnerTexts()).join('|').includes('Créer un nouveau rapport'));
  await rh.getByRole('link', { name: 'Créer un nouveau rapport' }).first().click(); await rh.waitForURL('**/reporting/nouveau');
  check('Liste exhaustive de colonnes groupées', (await rh.locator('fieldset.liste-filtrable').first().locator('input[name=c]').count()) >= 50);
  await cocher(rh, 'Informations à afficher', 'annuel', 'Salaire annuel brut');
  await cocher(rh, 'Informations à afficher', 'congés payés pris', 'Jours de congés payés pris');
  await rh.selectOption('select[name=f_service]', 'LOG');
  await rh.getByRole('button', { name: 'Prévisualiser' }).click(); await rh.locator('#t-apercu').waitFor();
  const lignes = await rh.locator('table.apercu-rapport tbody tr').count();
  const entetes = await rh.locator('table.apercu-rapport thead').innerText();
  check('Prévisualisation : quelques lignes, colonnes choisies', lignes > 0 && lignes <= 10 && /Salaire annuel brut/.test(entetes) && /congés payés pris/.test(entetes), `${lignes} lignes`);
  check('Filtre service conservé et appliqué', (await rh.locator('select[name=f_service]').inputValue()) === 'LOG' && /\bLOG\b/.test(await rh.locator('table.apercu-rapport tbody').innerText()));
  check('Période demandée (colonne sur la période)', /période/.test(await rh.locator('#t-apercu').locator('..').innerText()));
  const [dl] = await Promise.all([rh.waitForEvent('download'), rh.getByRole('button', { name: 'Exporter en Excel' }).click()]);
  check('Export Excel', /\.xlsx$/.test(dl.suggestedFilename()));
  await rh.fill('input[name=titre]', 'Logistique e2e');
  await rh.locator('details.partage > summary').click();
  await cocher(rh, 'Personnes', 'FRANCOIS', 'FRANCOIS');
  await rh.getByRole('button', { name: 'Enregistrer le rapport' }).click(); await rh.waitForURL(/\/reporting\/\d+\?/);
  check('Enregistré : titre et confirmation', /Logistique e2e/.test(await rh.locator('h1').innerText()) && (await rh.locator('p.succes').count()) === 1);
  const url = rh.url().split('?')[0];
  await rh.goto(BASE + '/reporting');
  check('Mes rapports : rapport listé, partagé avec 1 personne', /Logistique e2e/.test(await rh.locator('main').innerText()) && /1 personne/.test(await rh.locator('main').innerText()));
  await rh.getByRole('link', { name: 'Régénérer' }).first().click(); await rh.waitForURL(/\/reporting\/\d+$/);
  check('Régénération : filtres repris', (await rh.locator('select[name=f_service]').inputValue()) === 'LOG');
  await rh.fill('input[name=debut]', '2026-07-01'); await rh.getByRole('button', { name: 'Prévisualiser' }).click(); await rh.locator('#t-apercu').waitFor();
  check('Régénération sur une autre période', /01\/07\/2026/.test(await rh.locator('#t-apercu').locator('..').innerText()));
  await rh.goto(BASE + '/reporting'); await rh.getByRole('link', { name: 'Dupliquer' }).first().click(); await rh.waitForURL(/depuis=/);
  check('Duplication : copie préremplie', (await rh.locator('input[name=titre]').inputValue()) === 'Copie de Logistique e2e' && (await rh.locator('select[name=f_service]').inputValue()) === 'LOG');
  await rh.selectOption('select[name=f_service]', ''); await rh.fill('input[name=titre]', 'Tous services e2e');
  await rh.getByRole('button', { name: 'Enregistrer le rapport' }).click(); await rh.waitForURL(/\/reporting\/\d+\?/);
  await rh.goto(BASE + '/reporting');
  check('Deux rapports dans Mes rapports', (await rh.locator('#t-miens + div tbody tr').count()) === 2);
  const m = await connexion(browser, 'Manager');
  await m.goto(BASE + '/notifications'); check('Manager notifié du partage', /Rapport partagé avec vous/.test(await m.locator('main').innerText()));
  await m.goto(BASE + '/reporting');
  check('Manager : rapport partagé visible', /Logistique e2e/.test(await m.locator('#t-part').locator('..').innerText()));
  await m.goto(url + '?apercu=1&' + 'c=nom&c=salaire_annuel&population=a_date');
  check('Manager : salaire réservé aux RH masqué', /réservées aux RH/.test(await m.locator('#t-apercu').locator('..').innerText()) && !/Salaire annuel brut/.test(await m.locator('table.apercu-rapport thead').innerText()));
  check('Manager : pas de modification du rapport d\'un autre', (await m.getByRole('button', { name: 'Enregistrer les modifications' }).count()) === 0);
  const s = await connexion(browser, 'Salarié');
  const r = await s.goto(BASE + '/reporting');
  check('Salarié : pas d\'accès au reporting', !/Mes rapports/.test(await s.locator('main').innerText()) || r.status() >= 400);
  await browser.close();
  const ok = res.filter(Boolean).length;
  console.log(`${ok}/${res.length} vérifications réussies`);
  process.exit(ok === res.length ? 0 : 1);
})().catch((e) => { console.error('Error', e); process.exit(1); });
