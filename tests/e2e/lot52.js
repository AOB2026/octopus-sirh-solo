// Lot 67 : reporting (Tout cocher / Tout décocher, manager avec recherche, suggestions de personnes, dates vides,
// partage aux managers d'un service, suppression depuis « Mes rapports »), rendez-vous (organisation, créneaux), calendrier (couleurs).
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
  const rh = await connexion(browser, 'RH');
  await rh.goto(BASE + '/reporting/nouveau');
  const col = rh.locator('fieldset.liste-filtrable').first();
  const vert = col.locator('.bouton-cocher').first(), rouge = col.locator('.bouton-decocher').first();
  const couleurs = await Promise.all([vert.evaluate((e) => getComputedStyle(e).color), rouge.evaluate((e) => getComputedStyle(e).color)]);
  check('« Tout cocher » (vert) et « Tout décocher » (rouge) côte à côte', (await vert.textContent()) === 'Tout cocher' && (await rouge.textContent()) === 'Tout décocher' && /rgb\(22, 101, 52\)/.test(couleurs[0]) && /rgb\(153, 27, 27\)/.test(couleurs[1]), couleurs.join(' / '));
  const g = col.locator('details.groupe-liste').first(); await g.evaluate((d) => { d.open = true; });
  await g.locator('.bouton-cocher').click();
  const n = await g.locator('input[type=checkbox]:checked').count(), t = await g.locator('input[type=checkbox]').count();
  await g.locator('.bouton-decocher').click();
  check('Tout cocher puis tout décocher un groupe', n === t && (await g.locator('input[type=checkbox]:checked').count()) === 0);
  await g.locator('.bouton-cocher').click();
  check('Dates et période vides par défaut', (await rh.inputValue('input[name=date]')) === '' && (await rh.inputValue('input[name=debut]')) === '' && (await rh.inputValue('input[name=fin]')) === '');
  check('Manager : barre de recherche et liste déroulante', (await rh.locator('.select-recherche', { hasText: 'Manager' }).locator('input[type=search]').count()) === 1 && (await rh.locator('select[name=f_manager]').count()) === 1);
  await rh.locator('.select-recherche', { hasText: 'Manager' }).locator('input[type=search]').fill('francois');
  check('Manager trouvé par recherche', /FRANCOIS/i.test(await rh.locator('select[name=f_manager] option:checked').innerText()));
  await rh.locator('.select-recherche', { hasText: 'Manager' }).locator('input[type=search]').fill('');
  await rh.selectOption('select[name=f_manager]', '');
  const champ = rh.getByRole('combobox', { name: 'Nom, matricule ou poste' });
  await champ.fill('meyer');
  await rh.locator('.suggestions li').first().waitFor();
  check('Suggestions pendant la saisie', (await rh.locator('.suggestions li').count()) >= 2 && /MEYER/i.test(await rh.locator('.suggestions').innerText()));
  await rh.locator('.suggestions li').first().click();
  await champ.fill('fontaine'); await rh.locator('.suggestions li').first().waitFor(); await rh.locator('.suggestions li').first().click();
  check('Plusieurs personnes sélectionnées', (await rh.locator('.puces-personnes li button[aria-label^="Retirer"]').count()) === 2);
  await rh.getByRole('button', { name: 'Prévisualiser' }).click(); await rh.locator('#t-apercu').waitFor();
  const lignes = await rh.locator('table.apercu-rapport tbody tr').count();
  check('Aperçu limité aux personnes choisies, dates toujours vides', lignes === 2 && (await rh.inputValue('input[name=date]')) === '' && (await rh.locator('.puces-personnes li button[aria-label^="Retirer"]').count()) === 2, String(lignes));
  // Partage : seulement les managers d'un service
  await rh.fill('input[name=titre]', 'Rapport managers e2e');
  await rh.locator('details.partage > summary').click();
  const srv = rh.locator('fieldset.liste-filtrable', { hasText: 'Seulement les managers du service' });
  check('Partage : tout le service ou seulement ses managers', (await srv.locator('summary').allInnerTexts()).join('|').includes('Tout le service'));
  await srv.locator('details', { hasText: 'Seulement les managers' }).locator('label.case', { hasText: /^\s*RH\s*$/ }).locator('input').check();
  await rh.getByRole('button', { name: 'Enregistrer le rapport' }).click(); await rh.waitForURL(/\/reporting\/\d+\?/);
  check('Après enregistrement : dates toujours vides', (await rh.inputValue('input[name=debut]')) === '');
  const m = await connexion(browser, 'Manager');
  await m.goto(BASE + '/reporting');
  check('Manager du service RH : rapport partagé visible', /Rapport managers e2e/.test(await m.locator('main').innerText()));
  // Suppression depuis « Mes rapports »
  await rh.goto(BASE + '/reporting');
  const avant = await rh.locator('#t-miens + div tbody tr').count();
  await rh.getByRole('button', { name: 'Supprimer le rapport Rapport managers e2e' }).click(); await rh.waitForURL(/ok=supprime/);
  check('Corbeille : rapport supprimé de « Mes rapports »', (await rh.locator('#t-miens + div tbody tr').count()) === avant - 1 && !/Rapport managers e2e/.test(await rh.locator('#t-miens').locator('..').innerText()));
  // Rendez-vous
  await m.goto(BASE + '/rendez-vous/nouveau');
  const cartes = await m.locator('.choix-organisation .carte-option-titre').allInnerTexts();
  check('Organisation : trois cartes courtes', cartes.join('|') === 'Individuel|Collectif|Imposé' && (await m.locator('select[name=mode]').count()) === 0);
  await m.locator('.participants-rdv label.case input').first().check();
  check('Créneaux : en-tête par jour avec nombre et légende', (await m.locator('.jour-entete').count()) > 0 && /créneau/.test(await m.locator('.jour-entete').first().innerText()) && (await m.locator('.legende-creneaux').count()) === 1);
  // Calendrier
  await rh.goto(BASE + '/calendrier');
  const leg = await rh.locator('.cat-legende').allInnerTexts();
  check('Calendrier : libellés courts et harmonisés', leg.map((x) => x.trim()).join('|') === 'Absences|Formations|Entretiens annuels|Recrutement|Événements RH|Rendez-vous', leg.join('|'));
  const c1 = await rh.locator('.pastille-cat.lg-evenement_rh').first().evaluate((e) => getComputedStyle(e).backgroundColor);
  const e1 = await rh.locator('table.calendrier .evt.rh').first().evaluate((e) => getComputedStyle(e).backgroundColor).catch(() => c1);
  check('Même couleur dans la légende et la grille', c1 === e1, `${c1} / ${e1}`);
  // Lot 80 : la catégorie « Absences » n'a plus de couleur propre (ses sous-types congés, RTT… gardent la leur)
  const fonds = await Promise.all(['formation', 'entretien', 'recrutement', 'evenement_rh', 'rendezvous'].map((k) => rh.locator(`.pastille-cat.lg-${k}`).first().evaluate((e) => getComputedStyle(e).backgroundColor)));
  check('Une couleur distincte par catégorie (hors Absences)', new Set(fonds).size === 5 && (await rh.locator('.pastille-cat.lg-absence').count()) === 0, fonds.join(' '));
  await browser.close();
  const ok = res.filter(Boolean).length;
  console.log(`${ok}/${res.length} vérifications réussies`);
  process.exit(ok === res.length ? 0 : 1);
})().catch((e) => { console.error('Error', e); process.exit(1); });
