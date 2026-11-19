// Lots 33 à 36 : calendrier du bulletin, référentiel des règles et minima, centre d'anomalies, DataLab Paie.
// Base neuve (ou après les autres suites) + application sur le port 3100.
const { chromium } = require('playwright');
const BASE = 'http://localhost:3100', MDP = 'Octopus!2026';
const res = [];
const check = (nom, ok, d = '') => { res.push(ok); console.log((ok ? 'OK  ' : 'ÉCHEC ') + nom + (d ? ' — ' + d : '')); };
async function connecter(browser, email) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } }); const page = await ctx.newPage();
  await page.goto(BASE + '/login'); await page.fill('input[name=email]', email); await page.fill('input[name=motDePasse]', MDP);
  await page.click('button[type=submit]'); await page.waitForURL('**/accueil'); return { ctx, page };
}
const main = async (p) => (await p.locator('main').innerText()).replace(/\s+/g, ' ');

(async () => {
  const browser = await chromium.launch();
  const rh = await connecter(browser, 'm.durand@entreprise.fr'); const p = rh.page;

  // --- Ouverture d'une période de paie complète dédiée (janvier 2027)
  await p.goto(BASE + '/paie');
  const form = p.locator('form', { has: p.locator('select[name=moteur]') });
  await form.locator('select[name=mois]').selectOption('1'); await form.locator('input[name=annee]').fill('2027'); await form.locator('select[name=moteur]').selectOption('complet');
  await form.getByRole('button', { name: 'Ouvrir la période' }).click();
  await p.waitForURL(/\/paie\/\d+$/);
  const idP = Number(p.url().match(/\/paie\/(\d+)$/)[1]);
  check('Période de janvier 2027 ouverte', idP > 0);
  await p.goto(BASE + '/paie');
  check('Paie : accès au centre d\'anomalies, au DataLab, aux règles et aux minima', ['Centre d\'anomalies', 'DataLab Paie', 'Référentiel des règles', 'Comparaison des minima'].every((x) => p.getByRole('link', { name: x }).first()));

  // --- Lot 33 : calendrier du bulletin
  await p.goto(`${BASE}/paie/${idP}/agent/1009`);
  let t = await main(p);
  check('Bulletin : calendrier de janvier 2027 (31 jours, 1er janvier férié, légende)', /Calendrier de janvier 2027/.test(t) && (await p.locator('.cal-bulletin tbody td').count()) === 31 && /Jour férié/.test(t) && (await p.locator('.cal-bulletin tbody td').first().innerText()).trim().startsWith('FER'));
  check('Calendrier : infobulle et texte accessible sur chaque jour', /Jour férié/.test(await p.locator('.cal-bulletin tbody td').first().getAttribute('title')) && (await p.locator('.cal-bulletin tbody td .sr-only').count()) === 31);
  let r = await p.request.get(`${BASE}/api/paie/calendrier?periode=${idP}&collaborateur=1009`);
  let j = await r.json();
  check('API calendrier : calcul provisoire pour les RH', r.status() === 200 && j.statut === 'provisoire' && j.calendrier.jours.length === 31);
  check('API calendrier : paramètres invalides refusés', (await p.request.get(`${BASE}/api/paie/calendrier?periode=x&collaborateur=1009`)).status() === 400);

  // --- Variables : prime saisie deux fois (doublon bloquant) et prime élevée (alerte)
  await p.fill('input[name=ligneLibelle0]', 'Prime d\'inventaire'); await p.fill('input[name=ligneMontant0]', '3000');
  await p.fill('input[name=ligneLibelle1]', 'Prime d\'inventaire'); await p.fill('input[name=ligneMontant1]', '3000');
  await p.getByRole('button', { name: 'Enregistrer et recalculer' }).click(); await p.locator('p.succes, p.erreur').first().waitFor();
  await p.reload();
  t = await main(p);
  check('Contrôles du bulletin : doublon bloquant et prime élevée', /Ligne saisie deux fois/.test(t) && /supérieur à 2 000,00 €/.test(t));

  // --- Lot 35 : centre d'anomalies
  await p.goto(`${BASE}/paie/anomalies?periode=${idP}`);
  await p.getByRole('button', { name: 'Exécuter les contrôles', exact: true }).click(); await p.locator('p.succes, p.erreur').first().waitFor({ timeout: 90000 });
  await p.goto(`${BASE}/paie/anomalies?periode=${idP}&q=1009`);
  t = await main(p);
  check('Anomalies : doublon (bloquant) et prime élevée (alerte) enregistrés', /DOUBLON_LIGNE/.test(t) && /PRIME_ELEVEE/.test(t) && /Bloquant/.test(t));
  const ligneDoublon = p.locator('table.table-anomalies tr', { hasText: 'DOUBLON_LIGNE' });
  await ligneDoublon.locator('summary').click();
  await ligneDoublon.locator('select[name=action]').selectOption('commenter');
  await ligneDoublon.locator('input[name=commentaire]').fill('Vu avec le manager');
  await ligneDoublon.getByRole('button', { name: 'Enregistrer' }).click(); await ligneDoublon.getByText('Anomalie mise à jour').waitFor();
  const lignePrime = p.locator('table.table-anomalies tr', { hasText: 'PRIME_ELEVEE' });
  await lignePrime.locator('summary').click();
  check('Une anomalie bloquante ne peut pas être justifiée (option absente)', (await ligneDoublon.locator('option[value=justifier]').count()) === 0);
  await lignePrime.locator('select[name=action]').selectOption('justifier');
  await lignePrime.getByRole('button', { name: 'Enregistrer' }).click(); await lignePrime.getByText(/Indiquez la décision/).waitFor();
  check('Justification sans décision refusée', true);
  await lignePrime.locator('input[name=decision]').fill('Prime d\'inventaire validée par la direction');
  await lignePrime.locator('input[name=justificatif]').fill('Note DRH 2027-01');
  await lignePrime.getByRole('button', { name: 'Enregistrer' }).click(); await p.locator('table.table-anomalies tr', { hasText: 'PRIME_ELEVEE' }).waitFor({ state: 'detached' });
  await p.goto(`${BASE}/paie/anomalies?periode=${idP}&q=1009&tout=1`);
  t = await main(p);
  check('Anomalie justifiée avec décision et justificatif (preuve)', /Justifiée/.test(t) && /validée par la direction/.test(t) && /Note DRH 2027-01/.test(t));
  r = await p.request.get(`${BASE}/api/paie/anomalies?periode=${idP}`);
  const csv = await r.text();
  check('Export CSV des anomalies', r.status() === 200 && /DOUBLON_LIGNE/.test(csv) && csv.startsWith('﻿matricule;'));
  // seuils : prime maximale relevée à 10 000 € → l'alerte disparaît au contrôle suivant
  await p.goto(`${BASE}/paie/anomalies?periode=${idP}`);
  await p.fill('input[name=primeMax]', '10000'); await p.getByRole('button', { name: 'Enregistrer les seuils' }).click(); await p.getByText(/Seuils enregistrés/).waitFor();
  await p.getByRole('button', { name: 'Exécuter les contrôles', exact: true }).click(); await p.locator('p.succes, p.erreur').first().waitFor({ timeout: 90000 });
  await p.goto(`${BASE}/paie/${idP}/agent/1009`);
  check('Seuil paramétré : plus d\'alerte de prime à 3 000 €', !/supérieur à 10 000/.test(await main(p)) && !/PRIME/.test(await main(p)) && /Ligne saisie deux fois/.test(await main(p)));
  await p.goto(`${BASE}/paie/anomalies?periode=${idP}`); await p.fill('input[name=primeMax]', '2000'); await p.getByRole('button', { name: 'Enregistrer les seuils' }).click(); await p.getByText(/Seuils enregistrés/).waitFor();
  // --- Lot 55 : contrôles DataLab dans le centre d'anomalies, synthèse par contrôle, action groupée
  await p.goto(`${BASE}/paie/anomalies?periode=${idP}`);
  await p.getByRole('button', { name: 'Exécuter les contrôles DataLab' }).click(); await p.locator('p.succes, p.erreur').first().waitFor({ timeout: 90000 });
  check('Contrôles DataLab exécutés', /Contrôles DataLab/.test(await p.locator('p.succes').first().innerText()));
  await p.reload();
  check('Synthèse par contrôle affichée', (await p.locator('details', { hasText: 'Synthèse par contrôle' }).count()) === 1);
  const nCoches = await p.locator('input[name=ids]:checked').count();
  await p.selectOption('select[name=actionGroupe]', 'prendre'); await p.getByRole('button', { name: 'Appliquer' }).click();
  await p.locator('.action-groupee p.succes, .action-groupee p.erreur').first().waitFor({ timeout: 30000 });
  check('Action groupée : prise en charge', /traitée/.test(await p.locator('.action-groupee').innerText()), `${nCoches} cochées`);

  // --- Lot 34 : référentiel des règles et minima
  await p.goto(BASE + '/paie/regles');
  t = await main(p);
  check('Référentiel : grille de démonstration marquée fictive', (await p.locator('tbody tr', { hasText: 'Fictive' }).count()) >= 8 && /ne sont pas les valeurs officielles/.test(t));
  await p.fill('input[name=code]', 'MIN_ENT'); await p.fill('input[name=nom]', 'Minimum d\'entreprise TAM N1'); await p.selectOption('select[name=origine]', 'accord');
  await p.fill('input[name=reference]', ''); await p.fill('input[name=dateEffet]', '2027-01-01'); await p.fill('input[name=population]', 'TAM N1'); await p.fill('input[name=valeur]', '2600');
  await p.getByRole('button', { name: 'Créer le brouillon' }).click();
  check('Règle sans source refusée', await p.getByText(/Référence \(article, accord, décision\) obligatoire/).isVisible().catch(() => false) || /required/.test(await p.locator('input[name=reference]').evaluate((e) => e.validity.valueMissing ? 'required' : '')));
  await p.fill('input[name=reference]', 'Accord d\'entreprise du 15 décembre 2026, article 4');
  await p.getByRole('button', { name: 'Créer le brouillon' }).click(); await p.waitForURL(/\/paie\/regles\/\d+$/);
  const idR = p.url().match(/(\d+)$/)[1];
  await p.getByRole('button', { name: 'Soumettre à validation' }).click(); await p.getByText(/un autre membre des RH doit la valider/).waitFor();
  await p.reload();
  check('Séparation des fonctions : l\'auteur ne peut pas valider', /un autre membre des RH doit la valider/.test(await main(p)) && (await p.getByRole('button', { name: 'Valider' }).count()) === 0);
  const rh2 = await connecter(browser, 'm.vincent@entreprise.fr'); const q = rh2.page;
  await q.goto(`${BASE}/paie/regles/${idR}`);
  await q.locator('form', { has: q.locator('input[value=valider]') }).locator('input[name=commentaire]').fill('Conforme à l\'accord signé');
  await q.getByRole('button', { name: 'Valider' }).click(); await q.getByText('Créer une nouvelle version').waitFor();
  await q.reload();
  t = await main(q);
  check('Règle validée par un second RH (validateur tracé)', /Validée/.test(t) && /m\.vincent@entreprise\.fr/.test(t) && /Créer une nouvelle version/.test(t));
  await p.goto(BASE + '/paie/minima?mois=2027-01&classification=TAM+N1');
  t = await main(p);
  check('Comparaison des minima : légal, conventionnel fictif, entreprise', /Légal/.test(t) && /fictif/.test(t) && /2 600,00/.test(t));
  const lienSous = await p.locator('tbody tr', { has: p.locator('td.ecart-negatif') }).first().locator('a').getAttribute('href');
  const idSous = Number(lienSous.match(/(\d+)$/)[1]);
  await p.goto(`${BASE}/paie/${idP}/agent/${idSous}`);
  check('Bulletin : salaire sous le minimum d\'entreprise signalé avec sa source', /Salaire inférieur au minimum applicable \(Minimum d'entreprise : Accord d'entreprise du 15 décembre 2026/.test(await main(p)));

  // --- Lot 36 : DataLab Paie
  await p.goto(`${BASE}/paie/datalab?type=doublon_prime&p=${idP}`);
  t = await main(p);
  check('DataLab : requête type « doublon de prime » trouve le matricule 1009', /Résultat/.test(t) && (await p.locator('main table').filter({ hasText: 'Lignes en double' }).locator('tbody tr', { hasText: '1009' }).count()) === 1);
  await p.goto(`${BASE}/paie/datalab?type=masse_service&p=${idP}`);
  check('DataLab : regroupement par service avec graphique', (await p.locator('.graphe-barres .barre').count()) >= 3);
  await p.goto(`${BASE}/paie/datalab?run=1&vue=vw_payroll_result&p=${idP}&g=service&g=categorie&a0f=SUM&a0c=brut`);
  check('DataLab : tableau croisé service × catégorie', /Tableau croisé/.test(await main(p)));
  await p.goto(`${BASE}/paie/datalab?run=1&vue=vw_payroll_result&p=${idP}&fn=x&fe=process.exit(1)`);
  check('DataLab : formule non autorisée refusée', /Formule/.test(await p.locator('.erreur').first().innerText()));
  await p.goto(`${BASE}/paie/datalab?run=1&vue=collaborateurs&p=${idP}`);
  check('DataLab : vue hors liste blanche refusée', /Vue inconnue/.test(await main(p)));
  await p.goto(`${BASE}/paie/datalab?run=1&vue=vw_payroll_result&p=${idP}&ch=matricule&ch=nom&ch=brut&ch=ecart&fn=ecart&fe=DIFFERENCE(brut%2C+CONTRACT_VALUE())&tri=ecart&sens=desc&lim=5`);
  t = await main(p);
  check('DataLab : colonne calculée, tri et limite', /5 affichées/.test(t) && /ecart/.test(t));
  const lienExport = await p.getByRole('link', { name: 'Exporter en Excel' }).getAttribute('href');
  r = await p.request.get(BASE + lienExport);
  check('DataLab : export Excel', r.status() === 200 && /spreadsheetml/.test(r.headers()['content-type']) && (await r.body()).length > 1000);
  await p.fill('input[name=nom]', 'Écart au contrat (top 5)'); await p.check('input[name=partagee]');
  await p.getByRole('button', { name: 'Enregistrer' }).last().click(); await p.waitForURL(/requete=\d+/);
  t = await main(p);
  check('DataLab : requête enregistrée, partagée et réexécutée', /Écart au contrat \(top 5\)/.test(t) && /Partagée/.test(t) && /5 affichées/.test(t));
  check('DataLab : journal des exécutions avec l\'export', (await p.locator('tr', { hasText: 'Export' }).count()) >= 1);
  await q.goto(BASE + '/paie/datalab');
  check('DataLab : requête partagée visible par un autre RH', /Écart au contrat \(top 5\)/.test(await main(q)));
  r = await p.request.post(BASE + '/api/paie/datalab', { data: { definition: { vue: 'vw_payroll_comparison', periodes: [idP], champs: ['matricule', 'ecart'], filtres: [{ champ: 'conforme', op: '=', valeur: 'non' }], groupe: [], agregations: [], limite: 50 } } });
  j = await r.json();
  check('API DataLab (JSON) : minima non conformes', r.status() === 200 && j.lignes.some((x) => x.matricule === idSous));

  // --- Droits : manager et collaborateur
  const col = await connecter(browser, 'j.noel@entreprise.fr'); const c = col.page;
  await c.goto(BASE + '/paie/datalab');
  check('Collaborateur : DataLab inaccessible', !/DataLab Paie/.test(await main(c)));
  check('Collaborateur : API DataLab refusée', (await c.request.post(BASE + '/api/paie/datalab', { data: { definition: { vue: 'vw_payroll_result', periodes: [idP], champs: [], filtres: [], groupe: [], agregations: [], limite: 10 } } })).status() === 403);
  check('Collaborateur : calendrier d\'un autre salarié refusé', (await c.request.get(`${BASE}/api/paie/calendrier?periode=${idP}&collaborateur=1009`)).status() === 403);
  check('Collaborateur : export des anomalies refusé', (await c.request.get(`${BASE}/api/paie/anomalies?periode=${idP}`)).status() === 403);
  const man = await connecter(browser, 'a.francois@entreprise.fr'); const m = man.page;
  await m.goto(BASE + '/paie/regles');
  check('Manager : référentiel des règles inaccessible', !/Référentiel des règles de paie/.test(await main(m)));

  await browser.close();
  const ok = res.filter(Boolean).length;
  console.log(`${ok}/${res.length} vérifications réussies`);
  process.exit(ok === res.length ? 0 : 1);
})().catch((e) => { console.error('Error', e); process.exit(1); });
