// Lot 83 : gestion des badgeuses (GTA) — indicateurs, filtre par établissement, siège sans badgeuse, fiche, contrôles et droits.
const { chromium } = require('playwright');
const BASE = 'http://localhost:3100';
const res = [];
const check = (nom, ok, d = '') => { res.push(ok); console.log((ok ? 'OK  ' : 'ÉCHEC ') + nom + (d ? ' — ' + d : '')); };
const connexion = async (browser, profil, viewport = { width: 1440, height: 900 }) => {
  const p = await (await browser.newContext({ viewport })).newPage();
  await p.goto(BASE + '/login'); await p.locator('.raccourcis-demo button', { hasText: profil }).click(); await p.waitForURL('**/accueil');
  return p;
};
(async () => {
  const browser = await chromium.launch();
  const p = await connexion(browser, 'RH');
  await p.goto(BASE + '/gta');
  check('Onglet « Gestion des badgeuses » dans la GTA', (await p.locator('nav.onglets a', { hasText: 'Gestion des badgeuses' }).count()) === 1);
  check('Entrée « Gestion des badgeuses » dans le menu', (await p.locator('aside a[href="/gta/badgeuses"], nav a[href="/gta/badgeuses"]').count()) >= 1);
  await p.goto(BASE + '/gta/badgeuses');
  const kpi = async () => Object.fromEntries(await p.locator('.kpi').evaluateAll((k) => k.map((x) => [x.querySelector('.kpi-libelle').textContent, x.querySelector('.kpi-valeur').textContent])));
  const k = await kpi();
  check('Indicateurs 6 / 6 / 0 / 3 / 1', k['Nombre total de badgeuses'] === '6' && k['Badgeuses actives'] === '6' && k['Badgeuses inactives'] === '0' && k['Sites équipés'] === '3' && k['Sites sans badgeuse'] === '1', JSON.stringify(k));
  const lignes = () => p.locator('table.tableau-badgeuses tbody tr[data-etablissement]');
  check('Filtre « Tous » : 6 badgeuses', (await lignes().count()) === 6);
  check('Les 6 badgeuses sont « Active » (badge vert)', (await p.locator('table.tableau-badgeuses .badge.vert', { hasText: 'Active' }).count()) === 6);
  check('Rattachement visible dans la liste', (await p.locator('table.tableau-badgeuses tbody tr', { hasText: 'GON-BAD-01' }).innerText()).includes('Entrepôt de Gonesse'));
  const options = await p.locator('select[name=etablissement] option').allInnerTexts();
  check('Filtre Établissement : Tous + 4 établissements', JSON.stringify(options) === JSON.stringify(['Tous', 'Siège (Paris 8e)', 'Entrepôt de Gonesse', 'Magasin de Montreuil', 'Magasin de Vélizy']), JSON.stringify(options));
  const filtrer = async (label) => { await p.selectOption('select[name=etablissement]', { label }); await p.getByRole('button', { name: 'Filtrer' }).click(); await p.waitForLoadState('networkidle'); };
  for (const [site, pre] of [['Entrepôt de Gonesse', 'GON'], ['Magasin de Montreuil', 'MON'], ['Magasin de Vélizy', 'VEL']]) {
    await filtrer(site);
    const noms = (await lignes().locator('td:first-child').allInnerTexts()).map((x) => x.trim());
    check(`Filtre ${site} : 2 badgeuses`, JSON.stringify(noms) === JSON.stringify([`${pre}-BAD-01`, `${pre}-BAD-02`]), JSON.stringify(noms));
  }
  await filtrer('Siège (Paris 8e)');
  const txt = await p.locator('main').innerText();
  check('Siège : aucune badgeuse et message explicatif', (await lignes().count()) === 0 && txt.includes('Aucune badgeuse requise : population exclusivement cadre') && txt.includes("La population du siège est exclusivement cadre et n'est pas soumise au badgeage."));
  check('Indicateurs inchangés par le filtre', (await kpi())['Nombre total de badgeuses'] === '6');
  await filtrer('Tous');
  // Fiche
  await p.locator('table.tableau-badgeuses tbody tr', { hasText: 'VEL-BAD-01' }).getByRole('link', { name: /Voir/ }).click();
  await p.waitForURL(/\/gta\/badgeuses\/\d+$/);
  const fiche = await p.locator('main').innerText();
  check('Fiche : nom, établissement, statut, synchronisation, mention démo', /VEL-BAD-01/.test(fiche) && /Magasin de Vélizy/.test(fiche) && /Active/.test(fiche) && /Dernière synchronisation\s*\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}/.test(fiche) && /Données de démonstration/.test(fiche), fiche.slice(0, 300));
  // Contrôles de création
  await p.goto(BASE + '/gta/badgeuses');
  const ajouter = async (nom, site) => {
    await p.goto(BASE + '/gta/badgeuses');
    const d = p.locator('details', { hasText: 'Ajouter une badgeuse' });
    if (!(await d.evaluate((x) => x.open))) await d.locator('summary').click();
    await d.locator('input[name=nom]').fill(nom); await d.locator('select[name=etablissementId]').selectOption({ label: site });
    await d.getByRole('button', { name: 'Ajouter la badgeuse' }).click();
    await d.locator('p.erreur, p.succes').first().waitFor({ timeout: 20000 });
    return d.locator('p.erreur, p.succes').first().innerText();
  };
  check('Troisième badgeuse refusée', /2 au plus par site/.test(await ajouter('GON-BAD-03', 'Entrepôt de Gonesse')));
  check('Badgeuse au siège refusée', /exclusivement cadre/.test(await ajouter('SIE-BAD-01', 'Siège (Paris 8e)')));
  check('Nom en double refusé', /unique/.test(await ajouter('MON-BAD-01', 'Magasin de Vélizy')));
  await p.goto(BASE + '/gta/badgeuses');
  check('Toujours 6 badgeuses après les refus', (await lignes().count()) === 6);
  // Mobile : pas de débordement horizontal de la page
  const pm = await connexion(browser, 'RH', { width: 390, height: 844 });
  await pm.goto(BASE + '/gta/badgeuses');
  check('Mobile : page sans débordement', await pm.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  // Droits : manager et salarié refusés
  for (const profil of ['Manager', 'Salarié']) {
    const q = await connexion(browser, profil);
    await q.goto(BASE + '/gta/badgeuses');
    check(`${profil} : accès refusé`, /acces=refuse/.test(q.url()) && (await q.locator('table.tableau-badgeuses').count()) === 0, q.url());
    await q.goto(BASE + '/gta');
    check(`${profil} : pas d'onglet badgeuses`, (await q.locator('a[href="/gta/badgeuses"]').count()) === 0);
  }
  await browser.close();
  const ko = res.filter((x) => !x).length;
  console.log(ko ? `Lot 64 : ${ko} échec(s) sur ${res.length}` : `Lot 64 réussi : ${res.length} contrôles`);
  process.exit(ko ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
