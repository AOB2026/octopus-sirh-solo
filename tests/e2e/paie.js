// Test de bout en bout de la paie. Prérequis : base neuve (migrate, seed), application construite et démarrée sur le port 3100.
const { chromium } = require('playwright');
const fs = require('fs');
const BASE = 'http://localhost:3100', MDP = 'Octopus!2026';
const res = [];
const check = (nom, ok, d = '') => { res.push(ok); console.log((ok ? 'OK  ' : 'ÉCHEC ') + nom + (d ? ' — ' + d : '')); };
async function connecter(browser, email, vp = { width: 1280, height: 900 }) {
  const ctx = await browser.newContext({ viewport: vp }); const page = await ctx.newPage();
  await page.goto(BASE + '/login'); await page.fill('input[name=email]', email); await page.fill('input[name=motDePasse]', MDP);
  await page.click('button[type=submit]'); await page.waitForURL('**/accueil'); return { ctx, page };
}
const texte = async (p) => (await p.locator('main').innerText()).replace(/\s+/g, ' ');

(async () => {
  const browser = await chromium.launch();
  const rh = await connecter(browser, 'm.durand@entreprise.fr');

  // --- Paramètres
  await rh.page.goto(BASE + '/paie/parametres');
  await rh.page.fill('input[name=tauxSalarial]', '150'); await rh.page.getByRole('button', { name: 'Enregistrer' }).click(); await rh.page.waitForSelector('main .erreur');
  check('Paramètres : taux invalide refusé', /pourcentage/.test(await rh.page.locator('main .erreur').innerText()));
  await rh.page.fill('input[name=tauxSalarial]', '22,5'); await rh.page.getByRole('button', { name: 'Enregistrer' }).click(); await rh.page.waitForSelector('.succes');
  check('Paramètres : virgule décimale acceptée et enregistrée', /enregistrés/.test(await rh.page.locator('.succes').innerText()));
  await rh.page.goto(BASE + '/paie/parametres');
  check('Paramètres : valeur relue après rechargement', (await rh.page.inputValue('input[name=tauxSalarial]')) === '22,5');
  await rh.page.fill('input[name=tauxSalarial]', '22'); await rh.page.getByRole('button', { name: 'Enregistrer' }).click(); await rh.page.waitForSelector('.succes');

  // --- Ouverture de période (septembre puis octobre 2026)
  await rh.page.goto(BASE + '/paie');
  await rh.page.selectOption('select[name=mois]', '9'); await rh.page.selectOption('select[name=moteur]', 'simplifie'); await rh.page.fill('input[name=annee]', '2026');
  await rh.page.getByRole('button', { name: 'Ouvrir la période' }).click(); await rh.page.waitForURL(/\/paie\/\d+$/);
  const urlSept = rh.page.url();
  check('Période de septembre 2026 ouverte', /Paie de septembre 2026/.test(await rh.page.locator('h1').innerText()));
  const nb = await rh.page.locator('tbody tr').count();
  check('Tableau de préparation : une ligne par collaborateur payé', nb > 50 && nb < 100, `${nb} lignes`);

  // variables : refus sans libellé, puis OK
  const l1 = rh.page.locator('tbody tr').first();
  await l1.locator('input[name=primeMontant]').fill('200');
  await l1.getByRole('button', { name: 'Enregistrer' }).click(); await l1.locator('.erreur').waitFor();
  check('Prime sans libellé refusée', /libellé/.test(await l1.locator('.erreur').innerText()));
  await l1.locator('input[name=primeLibelle]').fill('Prime objectifs'); await l1.locator('input[name=hsNombre]').fill('10');
  await l1.getByRole('button', { name: 'Enregistrer' }).click(); await l1.locator('.succes').waitFor();
  check('Variables enregistrées, saisie toujours visible à l\'écran', (await l1.locator('input[name=primeLibelle]').inputValue()) === 'Prime objectifs' && (await l1.locator('input[name=hsNombre]').inputValue()) === '10');
  await l1.locator('input[name=absNonRemJours]').fill('99'); await l1.getByRole('button', { name: 'Enregistrer' }).click();
  await rh.page.waitForTimeout(700);
  check('Jours d\'absence au-delà du mois refusés', /entre 0 et/.test(await l1.innerText()));
  await l1.locator('input[name=absNonRemJours]').fill('');
  await l1.getByRole('button', { name: 'Enregistrer' }).click(); await rh.page.waitForTimeout(700);
  await rh.page.getByRole('button', { name: 'Importer depuis la GTA' }).click(); await rh.page.getByText(/Aucune absence non rémunérée|jours? importés?/).waitFor();
  check('Import GTA : message affiché', true);
  await rh.page.screenshot({ path: '/tmp/paie-preparation.png', fullPage: false });

  // rechargement : les variables survivent
  await rh.page.goto(urlSept);
  check('Variables conservées après rechargement', (await rh.page.locator('tbody tr').first().locator('input[name=primeLibelle]').inputValue()) === 'Prime objectifs');

  // validation avec confirmation
  await rh.page.getByRole('button', { name: 'Valider la période…' }).click();
  check('Validation : confirmation demandée', (await rh.page.getByRole('button', { name: 'Confirmer la validation' }).count()) === 1);
  await rh.page.getByRole('button', { name: 'Confirmer la validation' }).click(); await rh.page.getByText(/bulletins générés et archivés/).waitFor();
  check('Période validée : bulletins générés', /bulletins générés et archivés/.test(await rh.page.locator('main .succes').first().innerText()));
  await rh.page.goto(urlSept);
  let t = await texte(rh.page);
  check('Période validée : lecture seule avec brut / net / coût', /Validée/.test(t) && /Net à payer/.test(t) && (await rh.page.locator('tbody input').count()) === 0);
  check('Plus de bouton de validation', (await rh.page.getByRole('button', { name: /Valider la période/ }).count()) === 0);

  // octobre : validation directe (pour la comparaison N / N-1)
  await rh.page.goto(BASE + '/paie');
  await rh.page.selectOption('select[name=mois]', '10'); await rh.page.selectOption('select[name=moteur]', 'simplifie'); await rh.page.fill('input[name=annee]', '2026');
  await rh.page.getByRole('button', { name: 'Ouvrir la période' }).click(); await rh.page.waitForURL(/\/paie\/\d+$/);
  await rh.page.getByRole('button', { name: 'Valider la période…' }).click(); await rh.page.getByRole('button', { name: 'Confirmer la validation' }).click();
  await rh.page.getByText(/bulletins générés et archivés/).waitFor();
  await rh.page.goto(BASE + '/paie'); await rh.page.selectOption('select[name=mois]', '10'); await rh.page.selectOption('select[name=moteur]', 'simplifie');
  await rh.page.getByRole('button', { name: 'Ouvrir la période' }).click(); await rh.page.waitForSelector('main .erreur');
  check('Période en double refusée', /existe déjà/.test(await rh.page.locator('main .erreur').innerText()));

  // --- Masse salariale
  await rh.page.goto(BASE + '/paie/masse');
  t = await texte(rh.page);
  check('Masse salariale : brut, coût employeur et comparaison N-1', /Masse salariale brute/.test(t) && /Coût total employeur/.test(t) && /septembre 2026/.test(t));
  check('Histogramme 12 mois affiché', (await rh.page.locator('svg[role=img] rect').count()) >= 4);
  check('Répartition par service et par classification', /Répartition par service/.test(t) && /classification/.test(t));
  await rh.page.screenshot({ path: '/tmp/paie-masse.png', fullPage: true });
  const csv = await rh.ctx.request.get(BASE + '/api/paie/export?annee=2026&mois=10');
  const corps = (await csv.body()).toString('utf8');
  check('Export CSV : fichier exploitable (BOM, « ; », virgule décimale)', csv.status() === 200 && corps.startsWith('﻿periode;matricule;nom') && /;\d+,\d{2};/.test(corps) && /text\/csv/.test(csv.headers()['content-type']), `${corps.trim().split('\r\n').length - 1} lignes`);
  check('Export CSV d\'un mois non validé : 404', (await rh.ctx.request.get(BASE + '/api/paie/export?annee=2026&mois=3')).status() === 404);

  // --- Collaborateur 1004 : ses bulletins uniquement
  const c = await connecter(browser, 'c.fontaine@entreprise.fr');
  await c.page.goto(BASE + '/collaborateurs/1004?onglet=remuneration'); await c.page.waitForTimeout(300);
  t = await texte(c.page);
  check('Collaborateur : voit ses 2 bulletins avec brut et net', /Bulletins de paie/.test(t) && /octobre 2026/.test(t) && /septembre 2026/.test(t));
  check('Collaborateur : courbe du net affichée', (await c.page.locator('svg[role=img] path').count()) === 1);
  const lien = await c.page.locator('a:has-text("Télécharger le PDF")').first().getAttribute('href');
  const pdf = await c.ctx.request.get(BASE + lien); const buf = await pdf.body();
  check('Collaborateur : télécharge son bulletin PDF', pdf.status() === 200 && buf.subarray(0, 5).toString() === '%PDF-');
  fs.writeFileSync('/tmp/bulletin-test.pdf', buf);
  await c.page.goto(BASE + '/paie'); check('Collaborateur : /paie interdit', c.page.url().includes('acces=refuse'));
  check('Collaborateur : export CSV refusé', (await c.ctx.request.get(BASE + '/api/paie/export?annee=2026&mois=10')).status() === 404);
  check('Collaborateur : pas de lien Paie', (await c.page.locator('nav a[href="/paie"]').count()) === 0);

  // --- Manager : ni bulletins ni masse salariale
  const m = await connecter(browser, 'a.francois@entreprise.fr');
  await m.page.goto(BASE + '/collaborateurs/1004?onglet=remuneration'); await m.page.waitForTimeout(300);
  check('Manager : pas de bulletins de son équipe', (await m.page.getByText('Bulletins de paie').count()) === 0);
  check('Manager : bulletin d\'un collaborateur refusé', (await m.ctx.request.get(BASE + lien)).status() === 404);
  await m.page.goto(BASE + '/paie/masse'); check('Manager : masse salariale interdite', m.page.url().includes('acces=refuse'));
  const anon = await browser.newContext(); check('Non connecté : export CSV 401', (await anon.request.get(BASE + '/api/paie/export?annee=2026&mois=10')).status() === 401);

  // --- RH : fiche avec bulletins
  await rh.page.goto(BASE + '/collaborateurs/1004?onglet=remuneration'); await rh.page.waitForTimeout(300);
  check('RH : bulletins visibles sur la fiche', /Bulletins de paie/.test(await texte(rh.page)));

  // --- Mobile
  const mob = await connecter(browser, 'm.durand@entreprise.fr', { width: 390, height: 800 });
  for (const u of ['/paie', '/paie/masse', '/paie/parametres']) {
    await mob.page.goto(BASE + u); await mob.page.waitForTimeout(300);
    check(`Mobile ${u} : pas de débordement de la page`, !(await mob.page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2)));
  }
  await mob.page.goto(BASE + '/paie/masse'); await mob.page.screenshot({ path: '/tmp/paie-mobile.png', fullPage: true });

  await browser.close();
  const ko = res.filter((x) => !x).length;
  console.log(`\n${res.length - ko}/${res.length} vérifications réussies`); process.exit(ko ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
