// Lot 61 : ajustements d'écrans (cycles, GTA, calendrier, organigramme, santé, alertes, sorties).
const { chromium } = require('playwright');
const fs = require('fs'); const os = require('os'); const path = require('path');
const BASE = 'http://localhost:3100';
const res = [];
const check = (nom, ok, d = '') => { res.push(ok); console.log((ok ? 'OK  ' : 'ÉCHEC ') + nom + (d ? ' — ' + d : '')); };
const PDF = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'e2e47-')), 'capture.pdf'); fs.writeFileSync(PDF, '%PDF-1.4\n%e2e\n');
async function connexion(browser, profil) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } }); const p = await ctx.newPage();
  await p.goto(BASE + '/login'); await p.locator('.raccourcis-demo button', { hasText: profil }).click(); await p.waitForURL('**/accueil'); return p;
}
const pleineLargeur = (p, sel) => p.locator(sel).first().evaluate((el) => { const mn = el.closest('main'); const cs = getComputedStyle(mn); return [Math.round(el.getBoundingClientRect().width), Math.round(mn.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight))]; });
(async () => {
  const browser = await chromium.launch();
  const rh = await connexion(browser, 'RH');
  // Cycles
  await rh.goto(BASE + '/cycles');
  let [l, d] = await pleineLargeur(rh, 'table.tableau-cycles');
  check('Cycles : tableau sur toute la largeur', l >= d - 4, `${l}/${d}`);
  const yCarte = await rh.locator('h3', { hasText: 'Changer le cycle des personnes cochées' }).boundingBox(), yTab = await rh.locator('table.tableau-cycles').boundingBox();
  check('Cycles : « Changer le cycle » au-dessus du tableau', yCarte.y < yTab.y);
  // GTA saisie en masse
  await rh.goto(BASE + '/gta/saisie-masse');
  [l, d] = await pleineLargeur(rh, 'form.carte.formulaire');
  check('Saisie en masse : requête sur toute la largeur', l >= d - 4, `${l}/${d}`);
  check('Saisie en masse : filtres établissement, entreprise, manager, salarié et tri', (await rh.locator('main form.carte').first().locator('select[name=etablissement], select[name=societe], select[name=manager], input[name=q], select[name=tri]').count()) === 5);
  await rh.selectOption('select[name=etablissement]', 'Entrepôt de Gonesse'); await rh.selectOption('select[name=tri]', 'manager');
  await rh.getByRole('button', { name: 'Afficher la matrice' }).click(); await rh.waitForURL(/etablissement=/);
  const lignes = await rh.locator('.matrice-gta tbody th.nom, table tbody th.nom').allInnerTexts();
  check('Saisie en masse : filtre établissement appliqué', lignes.length > 0 && lignes.every((x) => /Gonesse/.test(x)), `${lignes.length} lignes`);
  await rh.goto(BASE + '/gta/periodes');
  [l, d] = await pleineLargeur(rh, 'main table.large');
  check('Anomalies, validation et clôture : tableau des salariés pleine largeur', l >= d - 4, `${l}/${d}`);
  // Calendrier
  await rh.goto(BASE + '/calendrier');
  check('Calendrier : codes couleur dans « Afficher »', (await rh.locator('fieldset.cases .pastille-cat').count()) >= 6);
  check('Calendrier : recherche salarié', (await rh.locator('main form.filtres input[name=q][type=search]').count()) === 1);
  const nb0 = await rh.locator('table.calendrier .evt').count();
  await rh.fill('main form.filtres input[name=q]', 'zzzz-personne'); await rh.locator('main form.filtres').getByRole('button', { name: 'Filtrer' }).click(); await rh.waitForURL(/q=zzzz/);
  check('Calendrier : recherche filtre les événements', (await rh.locator('table.calendrier .evt').count()) === 0 && nb0 > 0, `${nb0} → 0`);
  // Organigramme
  await rh.goto(BASE + '/organigramme');
  const box = await rh.locator('.arbre-centre > .arbre').boundingBox(), cont = await rh.locator('.arbre-centre').boundingBox();
  check('Organigramme centré', Math.abs((box.x - cont.x) - (cont.x + cont.width - box.x - box.width)) < 30 || box.width >= cont.width - 2);
  check('Organigramme : photo ou initiales, e-mail et téléphone', (await rh.locator('.arbre .avatar-orga').count()) > 50 && (await rh.locator('.arbre a[href^="mailto:"]').count()) > 50 && (await rh.locator('.arbre a[href^="tel:"]').count()) > 50);
  // Alertes
  await rh.goto(BASE + '/alertes');
  const types = await rh.locator('table tbody tr td:nth-child(2)').allInnerTexts();
  check('Alertes : exemples variés', new Set(types).size >= 4 && types.length >= 10, `${types.length} alertes : ${[...new Set(types)].join(', ')}`);
  // Sorties
  await rh.goto(BASE + '/sorties');
  check('Sorties : recherche, filtres service/contrat/date et tri', (await rh.locator('form[aria-label="Filtrer les départs"] input[name=q], [name=service], [name=contrat], [name=du], [name=tri]').count()) >= 5);
  const tot = Number(((await rh.locator('#t-effectues').innerText()).match(/\((\d+)/) || [])[1] || 0);
  const lignesEff = await rh.locator('#t-effectues + div tbody tr').count();
  check('Sorties : 10 départs par page', tot <= 10 ? lignesEff === tot : lignesEff === 10 && (await rh.locator('nav.pagination').count()) === 1, `${lignesEff}/${tot}`);
  // Santé et bien-être (salarié)
  const s = await connexion(browser, 'Salarié');
  await s.goto(BASE + '/bien-etre');
  const radios = await s.locator('fieldset.choix-radio label.case').evaluateAll((ls) => ls.map((x) => Math.round(x.getBoundingClientRect().top)));
  check('Signalement : options « Vous êtes » alignées', radios.length === 2 && Math.abs(radios[0] - radios[1]) <= 2, JSON.stringify(radios));
  await s.selectOption('select[name=type]', 'harcelement_moral');
  await s.fill('textarea[name=description]', 'Propos humiliants répétés en réunion depuis septembre, devant l\'équipe.');
  await s.setInputFiles('input[name=pieces]', PDF);
  await s.getByRole('button', { name: 'Envoyer à la RH' }).click(); await s.locator('p.succes').waitFor();
  check('Signalement avec pièce jointe envoyé', true);
  await rh.goto(BASE + '/bien-etre/signalements');
  const lien = rh.locator('a.lien-pj', { hasText: 'capture.pdf' }).first();
  const r = await rh.request.get(BASE + await lien.getAttribute('href'));
  check('RH : pièce jointe du signalement lisible', r.ok() && (await r.body()).subarray(0, 4).toString() === '%PDF');
  const r2 = await s.request.get(BASE + await lien.getAttribute('href'));
  const m = await connexion(browser, 'Manager');
  const r3 = await m.request.get(BASE + await lien.getAttribute('href'));
  check('Pièce jointe : auteur oui, manager non', r2.ok() && r3.status() === 404);
  await browser.close();
  const ok = res.filter(Boolean).length;
  console.log(`${ok}/${res.length} vérifications réussies`);
  process.exit(ok === res.length ? 0 : 1);
})().catch((e) => { console.error('Error', e); process.exit(1); });
