// Test de bout en bout du lot 5 (organigramme, effectifs, visites médicales, substitution, documents CDC 8.3).
// Prérequis : base neuve, application construite et démarrée sur le port 3100. À lancer après gta.js (utilise le compte 1004).
const { chromium } = require('playwright');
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
  const mg = await connecter(browser, 'a.francois@entreprise.fr');
  const co = await connecter(browser, 'c.fontaine@entreprise.fr');

  // --- Organigramme
  // L'effectif attendu est lu sur le tableau de bord (le test du lot 1 peut avoir importé une personne de plus).
  await rh.page.goto(BASE + '/effectifs');
  const TOTAL = Number((await rh.page.locator('.carte', { hasText: 'Effectif' }).first().locator('.chiffre').innerText()).trim());
  await rh.page.goto(BASE + '/organigramme');
  const noeuds = await rh.page.locator('.noeud').count();
  check('Organigramme : toute l\'entreprise affichée', noeuds === TOTAL && TOTAL >= 100, `${noeuds} nœuds pour ${TOTAL} personnes`);
  check('RH : toutes les fiches cliquables', (await rh.page.locator('.noeud a[href^="/collaborateurs"]').count()) === TOTAL);
  await rh.page.screenshot({ path: '/tmp/lot5-orga.png', fullPage: false });
  await rh.page.selectOption('select[name=service]', 'IT'); await rh.page.getByRole('button', { name: 'Filtrer' }).click(); await rh.page.waitForURL(/service=IT/);
  const nIT = await rh.page.locator('.noeud').count();
  check('Filtre par service : uniquement le département', nIT > 0 && nIT < 30 && /service IT/.test(await texte(rh.page)), `${nIT} personnes`);
  await mg.page.goto(BASE + '/organigramme');
  check('Manager : voit toute la structure mais ne clique que sur son périmètre', (await mg.page.locator('.noeud').count()) === TOTAL && (await mg.page.locator('.noeud a[href^="/collaborateurs"]').count()) <= 6 && (await mg.page.locator('.noeud a[href^="/collaborateurs"]').count()) >= 1);
  await co.page.goto(BASE + '/organigramme');
  check('Collaborateur : voit la structure, une seule fiche cliquable (la sienne)', (await co.page.locator('.noeud').count()) === TOTAL && (await co.page.locator('.noeud a[href^="/collaborateurs"]').count()) === 1);

  // --- Effectifs
  await rh.page.goto(BASE + '/effectifs');
  let t = await texte(rh.page);
  check('Effectifs : effectif, taux de précarité et âge moyen', new RegExp('Effectif\\s*' + TOTAL).test(t) && /\d+(,\d)? %/.test(t) && /Âge moyen/.test(t));
  check('Effectifs : camembert, pyramide des âges et barres par service', (await rh.page.locator('svg[role=img]').count()) >= 2 && (await rh.page.locator('ul.barres li').count()) >= 5);
  await rh.page.screenshot({ path: '/tmp/lot5-effectifs.png', fullPage: true });
  const pdf = await rh.ctx.request.get(BASE + '/api/effectifs/pdf'); const b = await pdf.body();
  check('Effectifs : export PDF valide', pdf.status() === 200 && b.subarray(0, 5).toString() === '%PDF-' && b.length > 2000, `${b.length} octets`);
  await mg.page.goto(BASE + '/effectifs'); check('Manager : /effectifs interdit', mg.page.url().includes('acces=refuse'));
  check('Manager : export PDF effectifs refusé', (await mg.ctx.request.get(BASE + '/api/effectifs/pdf')).status() === 404);
  check('Non connecté : export PDF 401', (await (await browser.newContext()).request.get(BASE + '/api/effectifs/pdf')).status() === 401);

  // --- Visites médicales
  await rh.page.goto(BASE + '/visites');
  t = await texte(rh.page);
  check('Visites : compteurs et liste à traiter (visites réalisées complétées au lot 77)', /sans visite enregistrée/.test(t) && (await rh.page.locator('tbody tr').count()) >= 5, String(await rh.page.locator('tbody tr').count()));
  const l1 = rh.page.locator('tbody tr').first();
  const nom1 = (await l1.locator('td a').first().innerText());
  await l1.locator('input[name=date]').fill('1991-05-01'); await l1.getByRole('button', { name: 'Enregistrer' }).click();
  const ligneNom = rh.page.locator('tbody tr', { hasText: nom1 });
  await ligneNom.locator('.succes').waitFor();
  check('Visite enregistrée : message affiché et saisie conservée', (await ligneNom.locator('input[name=date]').inputValue()) === '1991-05-01');
  await rh.page.goto(BASE + '/visites?vue=toutes');
  check('Visite enregistrée : la personne apparaît avec sa date', new RegExp(nom1.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '.*01/05/1991').test((await rh.page.locator('tbody').innerText()).replace(/\s+/g, ' ')));
  check('Visite ancienne : « En retard » (échéance 2026 dépassée)', /En retard/.test(await rh.page.locator('tbody').innerText()));
  // refus : date trop ancienne
  const l2 = rh.page.locator('tbody tr').first(); const nom2 = await l2.locator('td a').first().innerText();
  await l2.locator('input[name=date]').fill('1980-01-01'); await l2.getByRole('button', { name: 'Enregistrer' }).click();
  const l2b = rh.page.locator('tbody tr', { hasText: nom2 }); await l2b.locator('.erreur').waitFor();
  check('Visite trop ancienne refusée', /trop ancienne/.test(await l2b.locator('.erreur').innerText()));
  const csv = await rh.ctx.request.get(BASE + '/api/visites/export'); const corps = (await csv.body()).toString('utf8');
  check('Export CSV médecine du travail', csv.status() === 200 && corps.startsWith('﻿matricule;nom;prenom;date_naissance') && /aucune visite enregistrée/.test(corps) && /en retard/.test(corps), `${corps.trim().split('\r\n').length - 1} lignes`);
  await mg.page.goto(BASE + '/visites'); check('Manager : /visites interdit', mg.page.url().includes('acces=refuse'));
  check('Manager : export visites refusé (404)', (await mg.ctx.request.get(BASE + '/api/visites/export')).status() === 404);
  await rh.page.goto(BASE + '/collaborateurs/1004'); await rh.page.waitForTimeout(300);
  check('RH : visite médicale sur la fiche', /Visite médicale/.test(await texte(rh.page)));
  await co.page.goto(BASE + '/collaborateurs/1004'); await co.page.waitForTimeout(300);
  check('Collaborateur : pas de section visite médicale sur sa fiche', (await co.page.getByText('Visite médicale').count()) === 0);

  // --- Substitution
  await rh.page.goto(BASE + '/substitution');
  await rh.page.selectOption('select[name=idCollaborateur]', '1004'); await rh.page.selectOption('select[name=type]', 'Autre');
  await rh.page.fill('input[name=dateDebut]', '2027-06-14'); await rh.page.fill('input[name=dateFin]', '2027-06-15'); await rh.page.fill('textarea[name=commentaire]', 'Saisie pour rendez-vous administratif');
  await rh.page.getByRole('button', { name: 'Enregistrer la demande' }).click(); await rh.page.waitForSelector('main .succes');
  check('Substitution : demande saisie par le RH', /saisie par substitution/.test(await rh.page.locator('.succes').innerText()));
  // le formulaire de création se vide après un succès : on le remplit de nouveau (même période) pour tester le chevauchement
  await rh.page.selectOption('select[name=idCollaborateur]', '1004'); await rh.page.selectOption('select[name=type]', 'Autre');
  await rh.page.fill('input[name=dateDebut]', '2027-06-15'); await rh.page.fill('input[name=dateFin]', '2027-06-16');
  await rh.page.getByRole('button', { name: 'Enregistrer la demande' }).click(); await rh.page.waitForSelector('main .erreur');
  check('Substitution : mêmes règles (chevauchement refusé)', /chevauche/.test(await rh.page.locator('main .erreur').innerText()));
  await mg.page.goto(BASE + '/equipe'); await mg.page.waitForTimeout(300);
  check('Manager : voit la mention « saisie par substitution » et peut décider', /saisie par substitution/.test(await texte(mg.page)));
  await co.page.goto(BASE + '/absences'); await co.page.waitForTimeout(300);
  check('Collaborateur : voit « saisie par les RH » sur sa demande', /saisie par les RH/.test(await texte(co.page)));
  await co.page.goto(BASE + '/substitution'); check('Collaborateur : /substitution interdit', co.page.url().includes('acces=refuse'));
  await mg.page.goto(BASE + '/substitution'); check('Manager : /substitution interdit', mg.page.url().includes('acces=refuse'));

  // --- Documents CDC 8.3 : avenant et convocation
  await rh.page.goto(BASE + '/collaborateurs/1004?onglet=documents'); await rh.page.waitForTimeout(300);
  const opts = await rh.page.locator('select[name=type] option').allInnerTexts();
  check('Modèles : avenant et convocation proposés', opts.some((o) => /Avenant/.test(o)) && opts.some((o) => /Convocation/.test(o)), opts.length + ' modèles');
  for (const type of ['avenant', 'convocation']) {
    await rh.page.selectOption('select[name=type]', type); await rh.page.getByRole('button', { name: 'Générer' }).click(); await rh.page.waitForTimeout(900);
  }
  const liste = await rh.page.locator('table a[href^="/api/documents/"]').allInnerTexts();
  check('Avenant et convocation générés et archivés', liste.some((x) => /Avenant/.test(x)) && liste.some((x) => /Convocation/.test(x)));

  // --- Mobile
  const mob = await connecter(browser, 'm.durand@entreprise.fr', { width: 390, height: 800 });
  for (const u of ['/organigramme', '/effectifs', '/visites', '/substitution']) {
    await mob.page.goto(BASE + u); await mob.page.waitForTimeout(300);
    check(`Mobile ${u} : pas de débordement de la page`, !(await mob.page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2)));
  }
  await mob.page.goto(BASE + '/effectifs'); await mob.page.screenshot({ path: '/tmp/lot5-mobile.png', fullPage: true });

  await browser.close();
  const ko = res.filter((x) => !x).length;
  console.log(`\n${res.length - ko}/${res.length} vérifications réussies`); process.exit(ko ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
