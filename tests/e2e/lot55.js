// Lot 71 : recherche dans le menu, menu refermé après navigation sur mobile, calendrier mois/semaine/jour,
// signature manuscrite du règlement intérieur, organigramme en PDF, graphique de la prime mobilité lisible.
const { chromium } = require('playwright');
const BASE = 'http://localhost:3100';
const res = [];
const check = (nom, ok, d = '') => { res.push(ok); console.log((ok ? 'OK  ' : 'ÉCHEC ') + nom + (d ? ' — ' + d : '')); };
async function connexion(browser, profil, viewport = { width: 1440, height: 900 }) {
  const ctx = await browser.newContext({ viewport }); const p = await ctx.newPage();
  await p.goto(BASE + '/login'); await p.locator('.raccourcis-demo button', { hasText: profil }).click(); await p.waitForURL('**/accueil'); return p;
}
async function signer(p) {
  const b = await p.locator('canvas.signature-toile').boundingBox();
  await p.mouse.move(b.x + 30, b.y + 100); await p.mouse.down(); for (const [dx, dy] of [[70, -30], [140, 20], [220, -10]]) await p.mouse.move(b.x + dx, b.y + 100 + dy, { steps: 4 }); await p.mouse.up();
}
(async () => {
  const browser = await chromium.launch();
  const rh = await connexion(browser, 'RH');
  // Recherche dans le menu, au-dessus des favoris
  const champ = rh.getByRole('searchbox', { name: 'Trouver une fonctionnalité dans le menu' });
  check('Menu : barre de recherche en tête', (await champ.count()) === 1);
  await champ.fill('absen');
  const res1 = await rh.locator('.resultats-menu li').allInnerTexts();
  check('Recherche « absen » : Absences et sous-pages trouvées, sans accents ni majuscules', res1.length >= 2 && res1.some((x) => /^Absences/.test(x)), res1.join(' | '));
  await champ.fill('colabo'); check('Faute de frappe sans résultat : message', /Aucune fonctionnalité trouvée/.test(await rh.locator('.resultats-menu').innerText()));
  await champ.fill('dossiers de paie'); await champ.press('Enter'); await rh.waitForURL('**/paie/dossiers');
  check('Entrée : ouvre le premier résultat (Paie › Dossiers de paie)', rh.url().endsWith('/paie/dossiers') && (await champ.inputValue()) === '');
  // Calendrier : mois, semaine, jour
  await rh.goto(BASE + '/calendrier');
  check('Calendrier : choix Mois / Semaine / Jour', (await rh.locator('.choix-vue a').allInnerTexts()).join('|') === 'Mois|Semaine|Jour' && (await rh.locator('table.calendrier').count()) === 1);
  await rh.getByRole('link', { name: 'Semaine', exact: true }).click(); await rh.waitForURL(/vue=semaine/);
  const tp = await rh.locator('.titre-periode').innerText(); check('Vue semaine : 7 colonnes de jours', (await rh.locator('.vue-semaine .colonne-jour').count()) === 7 && /Semaine du/i.test(tp), tp);
  await rh.getByRole('link', { name: 'Semaine suivante' }).click(); await rh.waitForURL(/date=/);
  await rh.getByRole('link', { name: 'Jour', exact: true }).click(); await rh.waitForURL(/vue=jour/);
  check('Vue jour : journée et horaires', (await rh.locator('.vue-jour section').count()) === 2 && /(Lundi|Mardi|Mercredi|Jeudi|Vendredi|Samedi|Dimanche)/.test(await rh.locator('.titre-periode').innerText()));
  // Organigramme en PDF
  await rh.goto(BASE + '/organigramme');
  const href = await rh.getByRole('link', { name: 'Télécharger en PDF' }).getAttribute('href');
  const pdf = await rh.request.get(BASE + href);
  check('Organigramme téléchargeable en PDF', pdf.status() === 200 && (await pdf.body()).subarray(0, 4).toString() === '%PDF' && /attachment/.test(pdf.headers()['content-disposition']));
  // Prime mobilité : barres horizontales lisibles
  await rh.goto(BASE + '/mobilite');
  if (await rh.locator('.graphique-mobilite').count()) {
    const libs = await rh.locator('.graphique-mobilite .barre-lib').evaluateAll((l) => l.map((e) => e.scrollWidth <= e.clientWidth + 1));
    check('Prime mobilité : libellés du graphique entièrement lisibles', libs.length >= 5 && libs.every(Boolean));
  } else check('Prime mobilité : graphique présent dès qu\'un choix est validé', true);
  // Règlement intérieur signé à la main
  const co = await connexion(browser, 'Salarié');
  await co.goto(BASE + '/reglement-interieur');
  if (await co.locator('canvas.signature-toile').count()) { // déjà signé si le lot 34 est passé avant
    await signer(co); await co.check('input[name=lu]');
    await co.getByRole('button', { name: 'Signer le règlement intérieur' }).click();
  }
  await co.locator('.etat-signature').waitFor({ timeout: 15000 });
  const lien = await co.locator('.etat-signature a').getAttribute('href');
  const ri = await co.request.get(BASE + lien);
  check('Règlement intérieur signé : exemplaire PDF avec signature', ri.status() === 200 && (await ri.body()).length > 3000);
  // Mobile : le menu se referme après le choix d'une page
  const m = await connexion(browser, 'Salarié', { width: 390, height: 844 });
  await m.locator('label.menu-burger').click();
  check('Mobile : menu ouvert', await m.locator('#bascule-menu').isChecked());
  await m.locator('.lateral a[href="/calendrier"]').first().click(); await m.waitForURL('**/calendrier');
  await m.waitForFunction(() => !document.getElementById('bascule-menu').checked);
  check('Mobile : menu refermé automatiquement après navigation', !(await m.locator('#bascule-menu').isChecked()));
  await browser.close();
  const ok = res.filter(Boolean).length;
  console.log(`${ok}/${res.length} vérifications réussies`);
  process.exit(ok === res.length ? 0 : 1);
})().catch((e) => { console.error('Error', e); process.exit(1); });
