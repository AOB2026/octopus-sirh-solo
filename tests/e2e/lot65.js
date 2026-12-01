// Correctif du 01/12 : GTA > Saisie en masse > mode « Variables » — champ « Valeur à saisir », contrôles, récapitulatif,
// enregistrement réel pour chaque salarié coché, valeur décimale, absence de doublon, autres modes intacts.
const { chromium } = require('playwright');
const BASE = 'http://localhost:3100';
const res = [];
const check = (nom, ok, d = '') => { res.push(ok); console.log((ok ? 'OK  ' : 'ÉCHEC ') + nom + (d ? ' — ' + d : '')); };
(async () => {
  const browser = await chromium.launch();
  const p = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await p.goto(BASE + '/login'); await p.locator('.raccourcis-demo button', { hasText: 'RH' }).click(); await p.waitForURL('**/accueil');
  const URL_VAR = BASE + '/gta/saisie-masse?mode=variables&code=PANIER&periode=semaine_prec&service=VENTES';
  await p.goto(URL_VAR);
  const carte = p.locator('section.saisie-variable');
  // TEST 1
  check('TEST 1 : mode Variables, champ « Valeur à saisir » affiché', (await carte.getByLabel(/Valeur à saisir/).count()) === 1 && (await carte.getByRole('button', { name: 'Valider la saisie' }).count()) === 1);
  // TEST 3
  await carte.getByRole('button', { name: 'Valider la saisie' }).click();
  check('TEST 3 : validation sans valeur refusée avec un message', /Renseignez la valeur à saisir/.test(await carte.innerText()) && (await p.getByText('Confirmation de la saisie en masse').count()) === 0);
  await carte.getByLabel(/Valeur à saisir/).fill('abc');
  await carte.getByRole('button', { name: 'Valider la saisie' }).click();
  check('Valeur non numérique refusée', /pas une valeur valide/.test(await carte.innerText()));
  // Aucun salarié coché
  await p.getByLabel('Tout sélectionner').uncheck();
  await carte.getByLabel(/Valeur à saisir/).fill('1,5');
  await carte.getByRole('button', { name: 'Valider la saisie' }).click();
  check('Aucun salarié coché : refus', /Cochez au moins un salarié/.test(await carte.innerText()));
  // TEST 2 et 4 : deux salariés, valeur décimale
  const lignes = p.locator('table.matrice-gta tbody tr');
  const noms = [];
  for (const i of [0, 1]) { const l = lignes.nth(i); await l.locator('th input[type=checkbox]').check(); noms.push((await l.locator('th a').innerText()).trim()); }
  await carte.getByLabel('Jours travaillés (planifiés) seulement').uncheck();
  for (const j of ['Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche']) await carte.getByLabel(j, { exact: true }).uncheck();
  await carte.getByRole('button', { name: 'Valider la saisie' }).click();
  await p.getByText('Confirmation de la saisie en masse').waitFor({ timeout: 60000 });
  const recap = await p.locator('section.previsu-masse').innerText();
  check('Récapitulatif avant confirmation (2 salariés, valeur 1,5)', /Salariés concernés/.test(recap) && /1,5/.test(recap) && noms.every((n) => recap.includes(n.split(' ')[0])), noms.join(', '));
  check('Confirmation impossible sans commentaire', await p.getByRole('button', { name: 'Confirmer et enregistrer' }).isDisabled());
  await p.getByLabel(/Commentaire collectif/).fill('Paniers semaine précédente');
  await p.getByRole('button', { name: 'Confirmer et enregistrer' }).click();
  await p.getByText(/Variable enregistrée avec succès pour les salariés sélectionnés/).waitFor({ timeout: 60000 });
  check('Message de confirmation après réussite', true);
  // TEST 6 : relecture
  await p.goto(URL_VAR);
  const valeurs = async (i) => (await lignes.nth(i).locator('input.cel').evaluateAll((x) => x.map((e) => e.value))).filter(Boolean);
  const v0 = await valeurs(0), v1 = await valeurs(1), v2 = await valeurs(2);
  check('TEST 2/4/6 : la valeur décimale est enregistrée pour chaque salarié coché, et seulement pour eux', v0.includes('1,5') || v0.includes('1.5') ? (v1.includes('1,5') || v1.includes('1.5')) && !v2.some((x) => /^1[,.]5$/.test(x)) : false, JSON.stringify({ v0, v1, v2 }));
  const trace = await p.locator('main').innerText();
  check('Traçabilité : traitement listé avec auteur et commentaire', /Derniers traitements/.test(trace) && /m\.durand@/.test(trace) && /Paniers semaine précédente/.test(trace));
  // Pas de doublon : même saisie rejouée
  await p.getByLabel('Tout sélectionner').uncheck();
  for (const i of [0, 1]) await lignes.nth(i).locator('th input[type=checkbox]').check();
  await carte.getByLabel('Jours travaillés (planifiés) seulement').uncheck();
  for (const j of ['Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche']) await carte.getByLabel(j, { exact: true }).uncheck();
  await carte.getByLabel(/Valeur à saisir/).fill('2');
  await carte.getByRole('button', { name: 'Valider la saisie' }).click();
  await p.getByText('Confirmation de la saisie en masse').waitFor({ timeout: 60000 });
  check('Nouvelle valeur : annoncée comme remplacement', /Remplacements/.test(await p.locator('section.previsu-masse').innerText()));
  await p.getByLabel(/Commentaire collectif/).fill('Correction des paniers');
  await p.getByRole('button', { name: 'Confirmer et enregistrer' }).click();
  await p.getByText(/Variable enregistrée avec succès/).waitFor({ timeout: 60000 });
  await p.goto(URL_VAR);
  const w0 = await valeurs(0);
  check('Pas de doublon : la valeur remplace l\'ancienne (2, pas 3,5)', w0.includes('2') && !w0.some((x) => /^3[,.]5$/.test(x)) && !w0.some((x) => /^1[,.]5$/.test(x)), JSON.stringify(w0));
  // TEST 5 : les autres modes ne changent pas
  await p.goto(BASE + '/gta/saisie-masse?mode=horaires&periode=semaine_prec');
  check('TEST 5 : mode Horaires inchangé (pas d\'encadré Variables, remplissage par période conservé)', (await p.locator('section.saisie-variable').count()) === 0 && (await p.getByText('Remplir les lignes cochées sur la période').count()) === 1 && (await p.locator('table.matrice-gta tbody tr').count()) >= 3);
  // Mobile
  const m = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await m.goto(BASE + '/login'); await m.locator('.raccourcis-demo button', { hasText: 'RH' }).click(); await m.waitForURL('**/accueil');
  await m.goto(URL_VAR);
  check('Mobile : encadré visible, page sans débordement', (await m.locator('section.saisie-variable').isVisible()) && await m.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  await browser.close();
  const ko = res.filter((x) => !x).length;
  console.log(ko ? `Lot 65 : ${ko} échec(s) sur ${res.length}` : `Lot 65 réussi : ${res.length} contrôles`);
  process.exit(ko ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
