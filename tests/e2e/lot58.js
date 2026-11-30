// Lot 75 : paie simplifiée en 4 onglets, saisie des variables (un salarié ou en masse), écarts M / M-1 surlignés et commentés,
// DataLab en tableur (colonnes par rubrique, filtres, tri, total, export). À lancer après lot23 (août 2026 validé).
const { chromium } = require('playwright');
const BASE = 'http://localhost:3100';
const res = [];
const check = (nom, ok, d = '') => { res.push(ok); console.log((ok ? 'OK  ' : 'ÉCHEC ') + nom + (d ? ' — ' + d : '')); };
async function connexion(browser, profil) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } }); const p = await ctx.newPage();
  await p.goto(BASE + '/login'); await p.locator('.raccourcis-demo button', { hasText: profil }).click(); await p.waitForURL('**/accueil'); return p;
}
const main = (p) => p.locator('main').innerText();

(async () => {
  const browser = await chromium.launch();
  const p = await connexion(browser, 'RH');
  await p.goto(BASE + '/paie');
  // Lot 81 : 3 onglets (cycle de paie, analyses, paramétrage) ; les écarts M / M-1 sont dans « Analyses »
  check('Paie : 3 onglets (cycle de paie, analyses, paramétrage)', (await p.locator('nav[aria-label="Rubriques de la paie"] a').count()) === 3);
  await p.locator('nav[aria-label="Rubriques de la paie"] a', { hasText: 'Analyses' }).click(); await p.waitForURL('**/paie/ecarts');
  check('Onglet Analyses : écarts M / M-1, anomalies, minima, DataLab, masse salariale, simulateur', (await p.locator('nav[aria-label^="Pages"] a').count()) === 6);
  // Période de travail : septembre 2026 (après lot23, août validé). Si septembre existe déjà (campagne complète),
  // le test prépare mai 2028 validé puis juin 2028, pour toujours disposer d'un mois précédent validé.
  const ouvrir = async (mois, annee) => {
    await p.goto(BASE + '/paie');
    await p.selectOption('select[name=mois]', String(mois)); await p.fill('input[name=annee]', String(annee)); await p.selectOption('select[name=moteur]', 'complet');
    await p.getByRole('button', { name: 'Ouvrir la période' }).click();
    await Promise.race([p.waitForURL(/\/paie\/\d+$/), p.locator('main p.erreur').waitFor()]);
    return /\/paie\/\d+$/.test(p.url()) ? p.url().split('/').pop() : null;
  };
  let sep = await ouvrir(9, 2026), moisLibelle = 'septembre 2026', avantLibelle = 'août 2026';
  if (!sep) {
    const jan = await ouvrir(5, 2028);
    await p.goto(`${BASE}/paie/${jan}`);
    await p.getByRole('button', { name: 'Je veux valider…' }).click(); await p.getByRole('button', { name: 'Confirmer la validation' }).click();
    await p.waitForURL(/valide=\d+/, { timeout: 180000 });
    sep = await ouvrir(6, 2028); moisLibelle = 'juin 2028'; avantLibelle = 'mai 2028';
  }
  // Saisie unitaire
  await p.goto(`${BASE}/paie/variables?periode=${sep}`);
  await p.selectOption('select[name=type]', 'prime'); await p.fill('input[name=libelle]', 'Prime e2e'); await p.fill('input[name=valeur]', '250');
  await p.selectOption('select[name=ids]', '1002');
  await p.getByRole('button', { name: 'Enregistrer la saisie' }).click(); await p.locator('p.succes').waitFor();
  check('Saisie pour un salarié', /pour 1 salarié/.test(await p.locator('p.succes').innerText()));
  // Saisie en masse : tout un service
  await p.reload();
  await p.check('input[name=mode][value=plusieurs]');
  await p.locator('fieldset select').first().selectOption('RH');
  await p.getByRole('button', { name: /Cocher les \d+ affichés/ }).click();
  const n = Number((await p.locator('[role=status].discret').innerText()).match(/\d+/)[0]);
  await p.selectOption('select[name=type]', 'hs25'); await p.fill('input[name=valeur]', '3');
  await p.getByRole('button', { name: 'Enregistrer la saisie' }).click(); await p.locator('p.succes').waitFor();
  check('Saisie en masse (service RH)', n > 1 && new RegExp(`pour ${n} salarié`).test(await p.locator('p.succes').innerText()), `${n} salariés`);
  await p.goto(`${BASE}/paie/variables?periode=${sep}`);
  const t = await main(p);
  check('Récapitulatif des variables du mois', /Prime e2e : 250,00 €/.test(t) && (await p.locator('tbody tr').count()) >= n);
  await p.selectOption('select[name=type]', 'prime'); await p.fill('input[name=valeur]', '0'); await p.selectOption('select[name=ids]', '1002');
  await p.getByRole('button', { name: 'Enregistrer la saisie' }).click(); await p.locator('p.erreur').waitFor();
  check('Montant nul refusé', /montant positif/.test(await p.locator('p.erreur').innerText()));

  // Écarts M / M-1
  await p.goto(`${BASE}/paie/ecarts?periode=${sep}&voir=tous`);
  const ligne = p.locator('tbody tr', { hasText: 'Adrien FRANCOIS' });
  check('Écarts : salarié surligné avec explication par rubrique', /ecart-(fort|a_verifier)/.test(await ligne.getAttribute('class')) && /Prime e2e/.test(await ligne.innerText()));
  check('Écarts : indicateurs du mois et du mois précédent', new RegExp(`vs ${avantLibelle}`).test(await main(p)));
  await ligne.locator('input[name=texte]').fill('Prime e2e accordée par la direction'); await ligne.getByRole('button', { name: 'OK' }).click();
  await ligne.locator('p.succes').waitFor();
  await p.reload();
  check('Commentaire enregistré et relu', (await p.locator('tbody tr', { hasText: 'Adrien FRANCOIS' }).locator('input[name=texte]').inputValue()) === 'Prime e2e accordée par la direction');
  await p.goto(`${BASE}/paie/ecarts?periode=${sep}`);
  check('Filtre par défaut : seulement les écarts à examiner', (await p.locator('tbody tr.ecart-stable').count()) === 0 && (await p.locator('tbody tr').count()) >= 1);

  // DataLab tableur
  await p.goto(`${BASE}/paie/datalab?periode=${sep}`);
  check('DataLab : tableur par défaut avec ligne de total', (await p.locator('table.tableur tfoot', { hasText: 'Total' }).count()) === 1 && (await p.locator('table.tableur tbody tr').count()) > 50);
  await p.locator('details summary', { hasText: 'Filtrer par rubrique' }).click();
  for (const c of await p.locator('input[name=fam]').all()) await c.uncheck();
  await p.check('input[name=r][value="R:Prime e2e"]');
  await p.getByRole('button', { name: 'Afficher' }).click(); await p.waitForURL(/r=R/);
  const entetes = await p.locator('table.tableur thead th').allInnerTexts();
  check('Filtre par rubrique : une seule colonne de rubrique', entetes.length === 3 && /Prime e2e/.test(entetes[2]), entetes.join(' | '));
  check('Total de la rubrique', /250,00/.test(await p.locator('table.tableur tfoot').innerText()));
  await p.locator('table.tableur thead th a', { hasText: 'Prime e2e' }).click(); await p.waitForURL(/tri=R/);
  check('Tri par colonne', /Adrien FRANCOIS|FRANCOIS Adrien/.test(await p.locator('table.tableur tbody tr').first().innerText()) || /▲|▼/.test(await p.locator('table.tableur thead').innerText()));
  const ex = await p.getByRole('link', { name: 'Exporter en Excel' }).getAttribute('href');
  const r = await p.request.get(BASE + ex);
  check('Export Excel du tableur', r.status() === 200 && /spreadsheetml/.test(r.headers()['content-type']));
  await p.goto(BASE + '/paie/datalab?mode=avance');
  check('Mode avancé conservé (constructeur de requête)', /Constructeur de requête/.test(await main(p)));

  // Droits
  const c = await connexion(browser, 'Salarié');
  await c.goto(BASE + '/paie/variables');
  check('Salarié : saisie des variables inaccessible', !/Saisie des variables ·/.test(await c.locator('body').innerText()));
  check('Salarié : export du tableur refusé', (await c.request.get(`${BASE}/api/paie/datalab/tableur?periode=${sep}`)).status() === 403);

  await browser.close();
  const ok = res.filter(Boolean).length; console.log(`${ok}/${res.length} vérifications réussies`); process.exit(ok === res.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
