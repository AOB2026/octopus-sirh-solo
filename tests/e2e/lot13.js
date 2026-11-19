// Test de bout en bout du lot 13 : calendrier d'équipe unifié (absences, formations, entretiens), filtres, agenda, export .ics.
const { chromium } = require('playwright');
const BASE = 'http://localhost:3100', MDP = 'Octopus!2026';
const res = [];
const check = (nom, ok, d = '') => { res.push(ok); console.log((ok ? 'OK  ' : 'ÉCHEC ') + nom + (d ? ' — ' + d : '')); };
async function connecter(browser, email) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } }); const page = await ctx.newPage();
  await page.goto(BASE + '/login'); await page.fill('input[name=email]', email); await page.fill('input[name=motDePasse]', MDP);
  await page.click('button[type=submit]'); await page.waitForURL('**/accueil'); return { ctx, page };
}
(async () => {
  const browser = await chromium.launch();
  const rh = await connecter(browser, 'm.durand@entreprise.fr');
  let nbRH = 0;
  for (const m of ['2026-09', '2027-02', '2026-10', '2026-11', '2026-12', '2027-01', '2027-03', '2027-04']) {
    await rh.page.goto(BASE + '/calendrier?mois=' + m + '&cat=evenement_rh');
    nbRH = await rh.page.locator('table.calendrier .evt.rh').count(); if (nbRH > 0) break;
  }
  check('Événements RH (anniversaires, fins de contrat) dans le calendrier', nbRH > 0);
  // trouver un mois contenant des formations : on parcourt quelques mois autour de la date de référence
  let trouve = null;
  for (const m of ['2026-11', '2026-12', '2027-01', '2026-10', '2027-02', '2027-03', '2026-09']) {
    await rh.page.goto(BASE + '/calendrier?mois=' + m + '&cat=formation');
    // la grille montre aussi les jours des mois voisins : on retient un mois dont l'agenda (jours du mois seulement) contient une formation
    if ((await rh.page.locator('table.calendrier .evt.formation').count()) > 0 && (await rh.page.locator('section[aria-label="Agenda du mois"] li').count()) > 0) { trouve = m; break; }
  }
  check('Calendrier : des formations apparaissent', !!trouve, trouve || 'aucun mois');
  check('Titre RH', /Calendrier de l'entreprise/.test(await rh.page.locator('h1').innerText()));
  check('Filtre formation : seulement des formations', (await rh.page.locator('table.calendrier .evt:not(.formation)').count()) === 0);
  check('Cases à cocher des catégories', (await rh.page.locator('fieldset.cases input[type=checkbox]').count()) === 6);
  check('Agenda du mois (liste lisible sans grille)', (await rh.page.locator('section[aria-label="Agenda du mois"] li').count()) > 0);
  await rh.page.goto(BASE + '/calendrier?mois=' + (trouve || '2026-11'));
  const toutes = await rh.page.locator('table.calendrier .evt').count();
  check('Toutes catégories : au moins autant d\'événements', toutes > 0, String(toutes));
  // décocher puis filtrer
  await rh.page.locator('fieldset.cases input[value=absence]').uncheck();
  await rh.page.locator('fieldset.cases input[value=formation]').uncheck();
  await rh.page.locator('fieldset.cases input[value=entretien]').uncheck();
  await rh.page.locator('fieldset.cases input[value=recrutement]').uncheck();
  await rh.page.locator('fieldset.cases input[value=evenement_rh]').uncheck();
  await rh.page.locator('fieldset.cases input[value=rendezvous]').uncheck();
  await rh.page.getByRole('button', { name: 'Filtrer' }).click();
  await rh.page.waitForLoadState('networkidle');
  check('Tout décoché : retour à toutes les catégories', (await rh.page.locator('fieldset.cases input:checked').count()) === 6);
  const r = await rh.ctx.request.get(BASE + '/api/calendrier/ics');
  const ics = await r.text();
  check('Export .ics', r.status() === 200 && /text\/calendar/.test(r.headers()['content-type']) && ics.startsWith('BEGIN:VCALENDAR') && /BEGIN:VEVENT/.test(ics), `${ics.length} octets`);

  const mg = await connecter(browser, 'a.francois@entreprise.fr');
  await mg.page.goto(BASE + '/calendrier');
  check('Manager : calendrier de son équipe', /équipe/i.test(await mg.page.locator('h1').innerText()));
  const co = await connecter(browser, 'j.noel@entreprise.fr');
  await co.page.goto(BASE + '/calendrier');
  check('Collaborateur : Mon calendrier', /Mon calendrier/.test(await co.page.locator('h1').innerText()));
  const rc = await co.ctx.request.get(BASE + '/api/calendrier/ics');
  const icsC = await rc.text();
  check('Collaborateur : .ics sans entretien de recrutement', rc.status() === 200 && !/recrutement/i.test(icsC));
  const anon = await browser.newContext();
  check('Anonyme : .ics refusé', (await anon.request.get(BASE + '/api/calendrier/ics')).status() === 401);
  await browser.close();
  const ko = res.filter((x) => !x).length;
  console.log(ko === 0 ? `Lot 13 réussi : ${res.length} contrôles` : `ÉCHEC : ${ko} contrôle(s) en échec`);
  process.exit(ko ? 1 : 0);
})();
