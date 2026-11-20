// Test de bout en bout de la GTA. Prérequis : voir tests/e2e/parcours-roles.js, plus « npm run db:seed-demo ».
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

  // --- Collaborateur 1004 : demande de 5 jours de CP
  const c = await connecter(browser, 'c.fontaine@entreprise.fr');
  await c.page.goto(BASE + '/absences'); await c.page.waitForTimeout(800);
  let t = await texte(c.page);
  check('Soldes affichés (13,4 j de CP)', /13.4 j/.test(t));
  await c.page.fill('input[name=dateDebut]', '2027-03-01'); await c.page.fill('input[name=dateFin]', '2027-03-05');
  await c.page.waitForTimeout(300);
  t = await texte(c.page);
  check('Estimation en direct : 5 jours ouvrés', /Durée : 5 jours ouvrés/.test(t), '');
  await c.page.fill('input[name=dateDebut]', '2027-03-06'); await c.page.fill('input[name=dateFin]', '2027-03-07'); await c.page.waitForTimeout(300);
  check('Week-end seul : alerte et bouton bloqué', /aucun jour ouvré/.test(await texte(c.page)) && await c.page.locator('main form button[type=submit]').isDisabled());
  await c.page.fill('input[name=dateDebut]', '2027-04-05'); await c.page.fill('input[name=dateFin]', '2027-05-14'); await c.page.waitForTimeout(300);
  check('Solde insuffisant : alerte et bouton bloqué', /Solde insuffisant/.test(await texte(c.page)) && await c.page.locator('main form button[type=submit]').isDisabled());
  await c.page.fill('input[name=dateDebut]', '2027-03-01'); await c.page.fill('input[name=dateFin]', '2027-03-05');
  await c.page.fill('textarea[name=commentaire]', 'Vacances test');
  await c.page.click('main form button[type=submit]');
  await c.page.waitForSelector('.succes');
  check('Demande envoyée', /5 jours ouvrés/.test(await c.page.locator('.succes').innerText()));
  await c.page.waitForTimeout(500);
  t = await texte(c.page);
  check('Historique : demande « En attente »', /01\/03\/2027.*05\/03\/2027.*En attente/.test(t));
  check('Solde disponible tient compte de l\'attente', /dont 5 j demandés en attente/.test(t));
  // chevauchement
  await c.page.fill('input[name=dateDebut]', '2027-03-03'); await c.page.fill('input[name=dateFin]', '2027-03-03');
  await c.page.click('main form button[type=submit]'); await c.page.waitForSelector('main .erreur');
  check('Chevauchement refusé avec message', /chevauche/.test(await c.page.locator('main .erreur').innerText()));
  await c.page.screenshot({ path: '/tmp/gta-absences.png', fullPage: true });
  await c.page.goto(BASE + '/equipe'); check('Collaborateur : /equipe interdit', c.page.url().includes('acces=refuse'));
  await c.page.goto(BASE + '/reglages'); check('Collaborateur : /reglages interdit', c.page.url().includes('acces=refuse'));

  // --- Manager d'une autre équipe : ne voit pas la demande
  const autre = await connecter(browser, 'c.meyer@entreprise.fr');
  await autre.page.goto(BASE + '/equipe');
  check('Autre manager : ne voit pas la demande de 1004', !/FONTAINE Christophe|Christophe FONTAINE/.test(await texte(autre.page)));
  await autre.ctx.close();

  // --- Manager 1002 : valide
  const m = await connecter(browser, 'a.francois@entreprise.fr');
  await m.page.goto(BASE + '/equipe');
  t = await texte(m.page);
  check('Manager voit la demande en attente de Christophe FONTAINE', /Christophe FONTAINE.*CP.*01\/03\/2027 → 05\/03\/2027/.test(t));
  check('Tableau de bord : indicateurs présents', /demandes? en attente/.test(t) && /solde moyen de congés payés/.test(t) && /Qui est absent cette semaine/.test(t) && /Jours d'absence ce mois-ci/.test(t));
  check('Maladie non communiquée au manager', !/Maladie/.test(t.split('Qui est absent')[1] ?? ''));
  const ligne = m.page.locator('tr', { hasText: 'Christophe FONTAINE' }).filter({ hasText: '01/03/2027' });
  await m.page.screenshot({ path: '/tmp/gta-equipe.png', fullPage: true });
  await ligne.locator('button:has-text("Valider")').click();
  await m.page.waitForFunction(() => ![...document.querySelectorAll('tr')].some((r) => r.innerText.includes('01/03/2027 → 05/03/2027') && r.querySelector('button')), null, { timeout: 15000 });
  check('Demande validée : disparaît des demandes à traiter', true);
  await m.ctx.close();

  // --- Retour collaborateur : validée, solde baissé
  await c.page.goto(BASE + '/absences'); t = await texte(c.page);
  check('Demande « Validée » et solde passé à 8,4 j', /Validée/.test(t) && /8.4 j/.test(t) && !/dont 5 j demandés/.test(t));

  // --- Refus avec motif
  await c.page.fill('input[name=dateDebut]', '2027-03-08'); await c.page.fill('input[name=dateFin]', '2027-03-09');
  await c.page.click('main form button[type=submit]'); await c.page.waitForSelector('.succes');
  const m2 = await connecter(browser, 'a.francois@entreprise.fr');
  await m2.page.goto(BASE + '/equipe');
  const l2 = m2.page.locator('tr', { hasText: 'Christophe FONTAINE' }).filter({ hasText: '08/03/2027' });
  await l2.locator('button:has-text("Refuser")').click();
  await l2.locator('input[name=motif]').fill('Période de forte activité');
  await l2.locator('button:has-text("Confirmer le refus")').click();
  await m2.page.waitForFunction(() => ![...document.querySelectorAll('tr')].some((r) => r.innerText.includes('08/03/2027 → 09/03/2027') && r.querySelector('button')), null, { timeout: 15000 });
  await c.page.goto(BASE + '/absences'); t = await texte(c.page);
  check('Refus visible avec son motif, solde inchangé', /Refusée.*Période de forte activité/.test(t) && /8.4 j/.test(t));

  // --- Fiche vue par le manager : ancienneté, âge, historique
  await m2.page.goto(BASE + '/collaborateurs/1004'); t = await texte(m2.page);
  check('Fiche : âge et ancienneté calculés', /Âge\s*\d+ ans/.test(t) && /ancienneté : /.test(t));
  await m2.page.goto(BASE + '/collaborateurs/1004?onglet=conges'); t = await texte(m2.page);
  check('Fiche : historique des absences présent', /Absences des 12 derniers mois/.test(t));
  await m2.ctx.close();

  // --- Administrateur RH : vue globale et date de référence
  const rh = await connecter(browser, 'm.durand@entreprise.fr');
  await rh.page.goto(BASE + '/equipe'); t = await texte(rh.page);
  check('Administrateur RH : vue entreprise entière', /Suivi des absences/.test(t) && /9[0-9] personnes|100 personnes|101 personnes/.test(t), t.slice(0, 120));
  await rh.page.goto(BASE + '/reglages');
  await rh.page.fill('input[name=date]', '2026-03-04');
  await rh.page.click('button[value=enregistrer]'); await rh.page.waitForSelector('.succes');
  await rh.page.goto(BASE + '/equipe'); t = await texte(rh.page);
  check('Date simulée : bandeau et semaine du 02/03/2026', /02\/03\/2026 au 08\/03\/2026/.test(t) && (await rh.page.locator('.bandeau-simulation').count()) === 1);
  await rh.page.goto(BASE + '/collaborateurs/1001'); t = await texte(rh.page);
  check('Date simulée : ancienneté recalculée (embauche 01/02/2022 → 4 ans et 1 mois)', /4 ans et 1 mois/.test(t));
  await rh.page.goto(BASE + '/reglages'); await rh.page.click('button[value=reinitialiser]'); await rh.page.waitForSelector('.succes');
  await rh.page.goto(BASE + '/accueil'); check('Retour à la date du jour', (await rh.page.locator('.bandeau-simulation').count()) === 0);
  // filtres de la liste
  await rh.page.goto(BASE + '/collaborateurs?contrat=Freelance'); t = await texte(rh.page);
  check('Filtre par type de contrat (7 freelances)', /7 résultats/.test(t));
  await rh.page.goto(BASE + '/collaborateurs?role=MANAGER'); t = await texte(rh.page);
  check('Filtre par rôle (20 managers)', /20 résultats/.test(t));
  await rh.ctx.close();

  // --- Mobile
  const mob = await connecter(browser, 'a.francois@entreprise.fr', { width: 390, height: 844 });
  await mob.page.goto(BASE + '/equipe'); await mob.page.screenshot({ path: '/tmp/gta-mobile.png', fullPage: true });
  await mob.ctx.close(); await c.ctx.close();

  await browser.close();
  const ko = res.filter((x) => !x).length;
  console.log(`\n${res.length - ko}/${res.length} contrôles réussis`); process.exit(ko ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
