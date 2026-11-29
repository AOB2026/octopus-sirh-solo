// Lot 80 : correctifs (menu rabattable, Mon dossier, démarches RH en deux colonnes, calendrier, alertes de début de contrat,
// coffre-fort avec retour au SIRH et bulletins de démonstration, visionneuse PDF mobile, module Entrée, code poste avec motif, statistiques).
const { chromium } = require('playwright');
const BASE = 'http://localhost:3100';
const res = [];
const check = (nom, ok, d = '') => { res.push(ok); console.log((ok ? 'OK  ' : 'ÉCHEC ') + nom + (d ? ' — ' + d : '')); };
const connexion = async (browser, profil, viewport = { width: 1440, height: 900 }) => {
  const ctx = await browser.newContext({ viewport }); const p = await ctx.newPage();
  await p.goto(BASE + '/login'); await p.locator('.raccourcis-demo button', { hasText: profil }).click(); await p.waitForURL('**/accueil'); return p;
};
(async () => {
  const browser = await chromium.launch();
  const rh = await connexion(browser, 'RH');
  // Menu de gauche rabattable
  await rh.getByRole('button', { name: 'Rabattre le menu de navigation' }).click();
  check('Menu rabattu', !(await rh.locator('aside.lateral').isVisible()));
  await rh.reload();
  check('Choix mémorisé après rechargement', !(await rh.locator('aside.lateral').isVisible()));
  await rh.getByRole('button', { name: 'Afficher le menu de navigation' }).click();
  check('Menu à nouveau affiché', await rh.locator('aside.lateral').isVisible());
  // Mon dossier pour la RH
  await rh.goto(BASE + '/mon-dossier'); await rh.waitForURL(/\/collaborateurs\/\d+/);
  check('RH : « Mon dossier » ouvre son propre dossier', /Code poste/.test(await rh.locator('main').innerText()) && (await rh.locator('.lateral a[href="/mon-dossier"]').count()) > 0);
  // Démarches RH : statut au-dessus, deux colonnes
  await rh.goto(BASE + '/demandes');
  const ordre = await rh.locator('main h2').allInnerTexts();
  check('Démarches RH : statut au-dessus des deux composantes', ordre.indexOf('Statut de mes demandes') >= 0 && ordre.indexOf('Statut de mes demandes') < ordre.indexOf('Nouvelle demande RH') && ordre.indexOf('Nouvelle demande RH') < ordre.indexOf('Déclarer un changement de situation'));
  const cols = await rh.locator('.demarches-colonnes > section').evaluateAll((l) => l.map((e) => Math.round(e.getBoundingClientRect().top)));
  check('Deux colonnes côte à côte', cols.length === 2 && Math.abs(cols[0] - cols[1]) < 5, JSON.stringify(cols));
  // Calendrier : pas de couleur sur la catégorie Absences
  await rh.goto(BASE + '/calendrier');
  check('Calendrier : catégorie « Absences » sans pastille de couleur', (await rh.locator('label.cat-legende:has(input[value=absence]) .pastille-cat').count()) === 0 && (await rh.locator('label.cat-legende .pastille-cat').count()) > 0);
  // Alertes : type « Début de contrat » proposé
  await rh.goto(BASE + '/alertes');
  check('Alertes : type « Début de contrat »', (await rh.locator('select[name=type] option', { hasText: 'Début de contrat' }).count()) === 1);
  // Statistiques de recrutement : filtres et tri
  await rh.goto(BASE + '/recrutement/statistiques');
  check('Statistiques : filtres période, service, contrat, source, offre', (await rh.locator('form.filtres-stats select').count()) === 5 && (await rh.locator('table.tableau-trie tbody tr').count()) > 0);
  await rh.locator('table.tableau-trie th a', { hasText: 'Offre' }).click(); await rh.waitForURL(/tri=intitule/);
  const noms = await rh.locator('table.tableau-trie tbody tr td:first-child a').allInnerTexts();
  check('Statistiques : tri par colonne', noms.length > 1 && noms.join('|') === [...noms].sort((a, b) => b.localeCompare(a, 'fr')).join('|'));
  await rh.selectOption('select[name=periode]', '30j'); await rh.getByRole('button', { name: 'Appliquer' }).click(); await rh.waitForURL(/periode=30j/);
  check('Statistiques : filtre de période appliqué', /Candidatures reçues du/.test(await rh.locator('.filtres-resume').innerText()));
  // Module Entrée : créer une offre depuis une position vide
  await rh.goto(BASE + '/entree?vue=pourvoir');
  const lien = rh.locator('table tbody tr').first().locator('a').first();
  const href = await lien.getAttribute('href'); await rh.goto(BASE + href);
  const codePos = (await rh.locator('h1').innerText()).split(' · ')[0];
  await rh.getByRole('button', { name: 'Créer une offre de recrutement' }).click(); await rh.waitForURL(/\/recrutement\/offres\/\d+/);
  const offre = await rh.locator('main').innerText();
  check('Offre créée depuis la position, préremplie et modifiable', /Offre créée à partir de la position/.test(offre) && /Brouillon/.test(offre) && /recrute un\(e\)/.test(await rh.locator('textarea[name=description]').inputValue()) && (await rh.locator('input[name=salaireMin]').inputValue()) !== '' && new RegExp(`Position ${codePos}`).test(offre));
  await rh.goto(BASE + href);
  check('Position : l\'offre est reliée (pas de doublon)', /Une offre la pourvoit déjà/.test(await rh.locator('main').innerText()) && (await rh.getByRole('button', { name: 'Créer une offre de recrutement' }).count()) === 0);
  // Rattacher un salarié (changement de position avec motif)
  await rh.selectOption('select[name=idCollaborateur]', { index: 5 });
  await rh.getByRole('button', { name: 'Rattacher le salarié' }).click(); await rh.locator('form p.erreur, form p.succes').first().waitFor();
  check('Rattachement : motif exigé pour un salarié qui a déjà une position', /motif/.test(await rh.locator('form p.erreur').first().innerText().catch(() => '')));
  await rh.selectOption('select[name=motif]', 'Mobilité interne');
  await rh.getByRole('button', { name: 'Rattacher le salarié' }).click(); await rh.waitForTimeout(2500);
  await rh.reload();
  check('Rattachement avec motif enregistré : position pourvue', /Salariés rattachés \(1\)/.test(await rh.locator('main').innerText()) && (await rh.getByRole('button', { name: 'Rattacher le salarié' }).count()) === 0);
  // Modifier une position et un emploi
  await rh.locator('#modifier-position summary').click(); await rh.fill('#modifier-position input[name=intitule]', 'Position renommée e2e');
  await rh.getByRole('button', { name: 'Enregistrer les modifications' }).click(); await rh.locator('#modifier-position p.succes').waitFor();
  await rh.reload();
  check('Position : éléments clés modifiables', /Position renommée e2e/.test(await rh.locator('h1').innerText()));
  await rh.goto(BASE + '/entree'); await rh.locator('table tbody tr').first().locator('a').first().click(); await rh.waitForURL(/\/entree\/emplois\/\d+/);
  await rh.locator('#modifier-emploi summary').click(); await rh.fill('#modifier-emploi input[name=intitule]', 'Emploi renommé e2e');
  await rh.getByRole('button', { name: 'Enregistrer les modifications' }).click(); await rh.locator('#modifier-emploi p.succes').waitFor(); await rh.reload();
  check('Code emploi : éléments clés modifiables', /Emploi renommé e2e/.test(await rh.locator('h1').innerText()));
  // Dossier : code poste et historique du changement
  await rh.goto(BASE + '/collaborateurs');
  check('Liste des collaborateurs : colonne « Code poste »', (await rh.locator('table th', { hasText: 'Code poste' }).count()) === 1);
  // Salarié : Mon dossier, coffre-fort avec retour et bulletins
  const sal = await connexion(browser, 'Salarié');
  await sal.locator('.lateral a[href="/mon-dossier"]').first().click({ force: true }); await sal.waitForURL(/\/collaborateurs\/\d+/);
  check('Salarié : « Mon dossier » ouvre directement son dossier', (await sal.locator('a', { hasText: 'Retour à la liste' }).count()) === 0);
  await sal.goto(BASE + '/coffre/acces-direct'); await sal.waitForURL('**/coffre');
  const coffre = await sal.locator('body').innerText();
  check('Coffre-fort : bulletins de paie de démonstration', (coffre.match(/Bulletin de paie /g) || []).length >= 3, (coffre.match(/Bulletin de paie [a-zéû]+ \d{4}/g) || []).join(', '));
  const bl = await sal.request.get(BASE + await sal.locator('a', { hasText: /^Bulletin de paie / }).first().getAttribute('href'));
  check('Bulletin du coffre : PDF au nouveau modèle', bl.status() === 200 && (await bl.body()).subarray(0, 4).toString() === '%PDF');
  await sal.getByRole('link', { name: '← Retour au SIRH Octopus' }).click(); await sal.waitForURL('**/accueil');
  check('Coffre-fort : retour au SIRH sans fermer l\'application', sal.url().endsWith('/accueil'));
  // Visionneuse PDF (mobile) : fermer revient au module d'origine
  const mob = await connexion(browser, 'Salarié', { width: 390, height: 800 });
  await mob.goto(BASE + '/reglement-interieur');
  const lienPdf = mob.locator('main a[href^="/api/"]').first();
  if (await lienPdf.count()) {
    await lienPdf.click(); await mob.locator('.visionneuse').waitFor({ timeout: 15000 });
    check('Mobile : le PDF s\'ouvre dans une visionneuse', await mob.locator('.visionneuse iframe').isVisible());
    await mob.getByRole('button', { name: '✕ Fermer' }).click();
    check('Mobile : « Fermer » ramène au module d\'origine', (await mob.locator('.visionneuse').count()) === 0 && mob.url().endsWith('/reglement-interieur'));
  } else check('Mobile : lien PDF présent sur le règlement intérieur', false);
  await browser.close();
  const ok = res.filter(Boolean).length; console.log(`${ok}/${res.length} vérifications réussies`); process.exit(ok === res.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
