// Lot 65 : codes emploi (manager = emploi du manager, export Excel), grille de rémunération, codes positions (filtres, export),
// ajout d'une position avec un salarié (mobilité), page d'un code emploi et fiche en 4 rubriques.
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
  await r.goto(BASE + '/entree');
  const lignes = await r.locator('tbody tr').count();
  check('Codes Emploi : liste regroupée (moins de lignes que de positions)', lignes > 5 && lignes < 100, String(lignes));
  const avecManager = r.locator('tbody tr').filter({ has: r.locator('td:nth-child(7) a') }).first();
  const lienMgr = avecManager.locator('td:nth-child(7) a');
  const codeMgr = (await lienMgr.innerText()).split('\n')[0];
  await lienMgr.click(); await r.waitForURL(/\/entree\/emplois\/\d+/);
  check('Manager : lien vers la page de l\'emploi du manager', (await r.locator('h1').innerText()).startsWith(codeMgr), codeMgr);
  check('Page emploi : fiche en 4 rubriques', (await r.locator('form textarea').count()) === 4 && /Conditions d'exercice/.test(await r.locator('main').innerText()));
  await r.fill('textarea[name=conditions]', 'Travail en horaires de journée, déplacements ponctuels.');
  await r.getByRole('button', { name: 'Enregistrer la fiche' }).click(); await r.locator('p.succes').waitFor();
  check('Fiche de l\'emploi enregistrée', /enregistrée/.test(await r.locator('p.succes').innerText()));
  // Exports Excel
  const x1 = await r.request.get(BASE + '/api/entree/emplois');
  check('Export Excel des codes emploi', x1.status() === 200 && /spreadsheetml/.test(x1.headers()['content-type'] || '') && (await x1.body()).length > 3000);
  // Grille
  await r.goto(BASE + '/entree?vue=grille');
  check('Grille : 10 niveaux, code 10 = direction', (await r.locator('section.grille-niveau').count()) === 10 && /Management \/ Direction/.test(await r.locator('#grille-10').innerText()));
  check('Grille : codes emploi rattachés sous chaque niveau', (await r.locator('section.grille-niveau li').count()) >= lignes);
  // Codes positions
  await r.goto(BASE + '/entree?vue=positions');
  const total = await r.locator('tbody tr').count();
  await r.selectOption('select[name=societe]', 'Octopus Logistique'); await r.getByRole('button', { name: 'Filtrer' }).click(); await r.waitForURL(/societe=/);
  const log = await r.locator('tbody tr').count();
  check('Codes Positions : filtre par entreprise', log > 0 && log < total, `${log}/${total}`);
  const premierEmploi = await r.locator('tbody tr').first().locator('td:nth-child(2)').innerText();
  await r.goto(BASE + '/entree?vue=positions&emploi=' + encodeURIComponent(premierEmploi));
  check('Codes Positions : filtre par code emploi', (await r.locator('tbody tr').count()) > 0 && (await r.locator('tbody tr td:nth-child(2)').allInnerTexts()).every((t) => t === premierEmploi));
  const codes = await r.locator('tbody tr td:first-child').allInnerTexts();
  check('Codes positions uniques', new Set(codes).size === codes.length);
  const href = await r.getByRole('link', { name: 'Exporter en Excel' }).getAttribute('href');
  const x2 = await r.request.get(BASE + href);
  check('Export Excel des positions (avec filtres)', /emploi=/.test(href) && x2.status() === 200 && /spreadsheetml/.test(x2.headers()['content-type'] || ''));
  // Mobilité : position créée avec un salarié, l'ancienne redevient à pourvoir
  await r.goto(BASE + '/entree?vue=pourvoir'); const avant = await r.locator('tbody tr').count();
  await r.goto(BASE + '/entree');
  await r.locator('tbody tr').nth(2).getByRole('button', { name: /Ajouter une position/ }).click();
  const dlg = r.locator('dialog[open]');
  check('Pop-up : informations clés de l\'emploi', (await dlg.locator('dl.reprise-poste').innerText()).includes('Classification'));
  await dlg.locator('.select-recherche input').nth(1).fill('noel');
  await dlg.getByRole('button', { name: 'Créer la position' }).click(); await dlg.locator('p.succes').waitFor();
  const msg = await dlg.locator('p.succes').innerText();
  check('Position pourvue, ancienne position libérée', /créée et pourvue/.test(msg) && /redevient à pourvoir/.test(msg), msg);
  await dlg.getByRole('button', { name: 'Fermer' }).click();
  await r.goto(BASE + '/entree?vue=pourvoir');
  check('Positions à pourvoir : +1 (position libérée)', (await r.locator('tbody tr').count()) === avant + 1);
  const codesPos = await r.locator('tbody tr td:first-child').allInnerTexts();
  check('Codes position distincts des codes emploi (POS-00000)', codesPos.length > 0 && codesPos.every((c) => /^POS-\d{5}$/.test(c.trim())), codesPos.slice(0, 3).join(', '));
  const cible = msg.match(/ancienne position (POS-\d{5})/)[1];
  await r.getByRole('button', { name: `Supprimer la position ${cible}` }).click();
  await r.waitForFunction((c) => ![...document.querySelectorAll('tbody tr td:first-child')].some((td) => td.textContent.trim() === c), cible);
  check('Corbeille : position à pourvoir supprimée', (await r.locator('tbody tr').count()) === avant);
  await r.goto(BASE + '/entree?vue=grille');
  check('Grille : description courte', (await r.locator('main p.sous-titre').innerText()).trim() === 'Grille interne de rémunération (salaire annuel brut, base temps plein)');
  check('Référentiel appliqué : EMP-DIR-001 = PDG, code 10', /EMP-DIR-001\s*PDG/.test(await r.locator('#grille-10').innerText()));
  // Collaborateur : pas d'accès à l'export
  const c = await connexion(browser, 'Salarié');
  check('Export réservé à la RH', (await c.request.get(BASE + '/api/entree/positions')).status() === 403);
  await browser.close();
  const ok = res.filter(Boolean).length;
  console.log(`${ok}/${res.length} vérifications réussies`);
  process.exit(ok === res.length ? 0 : 1);
})().catch((e) => { console.error('Error', e); process.exit(1); });
