// Lots 37 à 41 : GTA Distribution (badgeages, journée salarié, saisie en masse, périodes, compteurs, import manuel en paie).
const { chromium } = require('playwright');
const BASE = 'http://localhost:3100', MDP = 'Octopus!2026';
const res = [];
let r;
const check = (nom, ok, d = '') => { res.push(ok); console.log((ok ? 'OK  ' : 'ÉCHEC ') + nom + (d ? ' — ' + d : '')); };
async function connecter(browser, email) {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } }); const page = await ctx.newPage();
  await page.goto(BASE + '/login'); await page.fill('input[name=email]', email); await page.fill('input[name=motDePasse]', MDP);
  await page.click('button[type=submit]'); await page.waitForURL('**/accueil'); return { ctx, page };
}
const main = async (p) => (await p.locator('main').innerText()).replace(/\s+/g, ' ');

(async () => {
  const browser = await chromium.launch();
  const rh = await connecter(browser, 'm.durand@entreprise.fr'); const p = rh.page;

  // --- Tableau de bord
  await p.goto(BASE + '/gta');
  let t = await main(p);
  check('Tableau de bord GTA : indicateurs et graphiques', /Salariés actifs/.test(t) && /Anomalies bloquantes/.test(t) && /Avancement des validations/.test(t) && (await p.locator('.graphe-barres').count()) >= 4);
  check('Menu : entrée Temps et activités (GTA)', (await p.getByRole('link', { name: 'Temps et activités', exact: true }).count()) === 1);

  // --- Journée salarié (matricule 1009, veille de la date de référence par défaut)
  await p.goto(BASE + '/gta/journee?c=1009');
  t = await main(p);
  check('Journée : bandeau, planning prévu, temps réalisés, absences, anomalies, compteurs', ['Planning prévu', 'Temps réalisés', 'Absences et consignes', 'Anomalies', 'Théorique', 'Solde CP'].every((x) => t.includes(x)));
  const dateJ = new URL(p.url().includes('d=') ? p.url() : BASE + '/gta/journee?c=1009&d=x').searchParams.get('d');
  await p.getByRole('link', { name: 'Jour précédent' }).click(); await p.waitForURL(/d=\d{4}-\d{2}-\d{2}/);
  const date = new URL(p.url()).searchParams.get('d');
  check('Navigation jour précédent', !!date, date);
  await p.getByText('Ajouter un badgeage').click();
  const fa = p.locator('form', { has: p.locator('input[name=op][value=ajouter]') });
  await fa.locator('input[name=heure]').fill('23:30'); await fa.locator('select[name=sens]').selectOption('E'); await fa.locator('input[name=motif]').fill('Test de recette');
  await fa.getByRole('button', { name: 'Ajouter', exact: true }).click(); await p.getByText('Badgeage ajouté.').waitFor();
  await p.reload(); t = await main(p);
  check('Badgeage ajouté : entrée sans sortie détectée (anomalie bloquante)', /sans sortie/.test(t) && /Anomalie bloquante/.test(t));
  const ligne = p.locator('tr', { hasText: '23:30' });
  await ligne.locator('summary', { hasText: 'Corriger' }).click();
  const fc = ligne.locator('form', { has: p.locator('input[name=op][value=corriger]') });
  await fc.locator('input[name=heure]').fill('23:40'); await fc.locator('input[name=motif]').fill('Erreur d\'heure');
  await fc.getByRole('button', { name: 'Corriger' }).click(); await p.locator('tr', { hasText: '23:40' }).first().waitFor();
  await p.reload();
  const l2 = p.locator('tr', { hasText: '23:40' }).first();
  await l2.locator('summary', { hasText: 'Corriger' }).click();
  const fs = l2.locator('form', { has: p.locator('input[name=op][value=supprimer]') });
  await fs.locator('input[name=motif]').fill('Badgeage de test'); await fs.getByRole('button', { name: 'Supprimer' }).click(); await p.locator('.cartes-gta tr', { hasText: '23:40' }).waitFor({ state: 'detached' });
  await p.reload();
  await p.getByText('Historique des modifications').click();
  t = await main(p);
  check('Historique : versions conservées (remplacé, supprimé) et journal', /Remplacé \(original conservé\)/.test(t) && /Supprimé/.test(t) && /badgeage corrige/.test(t));
  await p.getByText('Voir le détail du calcul').click();
  t = await main(p);
  check('Détail du calcul en 7 étapes avec la source des règles', ['1. Données d\'entrée', '2. Règles appliquées', '3. Arrondis', '4. Résultats intermédiaires', '5. Résultat final', '6. Variables générées', '7. Anomalies détectées'].every((x) => t.includes(x)) && /L3131-1/.test(t));
  await p.goto(`${BASE}/gta/journee?c=1009&d=${date}&sim=${encodeURIComponent('06:00 E, 20:30 S')}`);
  t = await main(p);
  check('Simulation sans enregistrement (amplitude et pause détectées)', /Simulation : résultats calculés/.test(t) && /Amplitude journalière excessive|Durée quotidienne maximale/.test(t));
  await p.goto(`${BASE}/gta/journee?c=1009&d=${date}`);
  await p.getByText('Saisir une variable').click();
  const fv = p.locator('form', { has: p.locator('input[name=op][value=saisir]') });
  await fv.locator('select[name=code]').selectOption('PANIER'); await fv.locator('input[name=quantite]').fill('1'); await fv.locator('input[name=commentaire]').fill('Inventaire');
  await fv.getByRole('button', { name: 'Enregistrer la variable' }).click(); await p.getByText('Variable enregistrée.').waitFor();
  check('Variable saisie sur la journée', true);
  const valider = p.locator('form', { has: p.locator('input[name=decision][value=valider]') });
  await valider.getByRole('button', { name: 'Valider la journée' }).click(); await valider.locator('.succes, .erreur').first().waitFor();
  const msg = await valider.locator('.succes, .erreur').first().innerText();
  check('Validation de la journée (ou refus motivé si anomalie bloquante)', /Journée validée|bloquante/.test(msg), msg);

  // --- Saisie en masse (manager : son équipe)
  const man = await connecter(browser, 'a.francois@entreprise.fr'); const m = man.page;
  await m.goto(BASE + '/gta/journee?c=1012');
  check('Manager : salarié hors équipe refusé', /hors de votre périmètre/.test(await main(m)));
  await m.goto(BASE + '/gta/saisie-masse?mode=horaires&periode=semaine_prec');
  const cell = m.locator('table.matrice-gta tbody tr').first().locator('input.cel').first();
  check('Matrice salariés × jours affichée', (await m.locator('table.matrice-gta tbody tr').count()) >= 3 && (await m.locator('table.matrice-gta thead th').count()) === 8);
  await cell.fill('08:00-16:00/30');
  await m.getByRole('button', { name: 'Recopier vers la droite' }).click();
  check('Recopie vers la droite', /cellule\(s\) modifiée\(s\)/.test(await main(m)) && !/^0 cellule/.test(await m.getByText(/cellule\(s\) modifiée\(s\)/).innerText()));
  await m.getByRole('button', { name: 'Annuler la dernière action' }).click();
  check('Annulation de la dernière action', /^1 cellule\(s\) modifiée\(s\)/.test(await m.getByText(/cellule\(s\) modifiée\(s\)/).innerText()));
  await m.getByRole('button', { name: 'Prévisualiser avant enregistrement' }).click();
  await m.getByText('Confirmation de la saisie en masse').waitFor({ timeout: 60000 });
  t = await main(m);
  check('Prévisualisation : salariés, journées, cellules, anciennes et nouvelles valeurs, compteurs', /Salariés concernés/.test(t) && /Cellules modifiées/.test(t) && /Ancienne valeur/.test(t) && /08:00-16:00\/30/.test(t) && /Compteurs du périmètre/.test(t));
  check('Confirmation impossible sans commentaire', await m.getByRole('button', { name: 'Confirmer et enregistrer' }).isDisabled());
  await m.locator('.previsu-masse input').fill('Ouverture anticipée pour inventaire');
  await m.getByRole('button', { name: 'Confirmer et enregistrer' }).click(); await m.getByText(/Traitement .* appliqué/).waitFor({ timeout: 60000 });
  check('Saisie appliquée avec un identifiant de traitement unique', /Traitement [0-9a-f-]{36} appliqué : 1 cellule/.test(await main(m)));
  await m.reload();
  check('Traitement listé', (await m.locator('tr', { hasText: 'Ouverture anticipée pour inventaire' }).count()) === 1);
  const tr = m.locator('tr', { hasText: 'Ouverture anticipée pour inventaire' });
  await tr.locator('input[name=motif]').fill('Inventaire reporté'); await tr.getByRole('button', { name: 'Annuler le traitement' }).click();
  await m.locator('tr', { hasText: 'Ouverture anticipée pour inventaire' }).getByText(/Annulé/).waitFor();
  check('Annulation du traitement complet', true);
  // saisie par période : variable « heures du dimanche » sur les dimanches travaillés, durée planifiée proposée
  await m.goto(BASE + '/gta/saisie-masse?mode=variables&code=DIMANCHE&periode=mois_prec');
  // Mode Variables (correctif du 01/12) : encadré « Saisie de la variable » avec « Valeur à saisir » et « Valider la saisie »
  const carte = m.locator('section.saisie-variable');
  for (const j of ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi']) await carte.getByLabel(j, { exact: true }).uncheck();
  await carte.getByLabel('Jours travaillés (planifiés) seulement').uncheck();
  await carte.getByLabel(/Valeur à saisir/).fill('2');
  await carte.getByRole('button', { name: 'Valider la saisie' }).click();
  await m.getByText('Confirmation de la saisie en masse').waitFor({ timeout: 60000 });
  check('Saisie par période : seuls les dimanches sont remplis', await m.locator('input.cel-modifiee').count() >= 4);
  r = await m.request.get(BASE + '/api/gta/masse?mode=horaires&debut=2026-01-05&fin=2026-01-11');
  check('Export Excel de la matrice', r.status() === 200 && /spreadsheetml/.test(r.headers()['content-type']));

  // --- Périodes, compteurs, import manuel en paie
  await p.goto(BASE + '/gta/periodes');
  t = await main(p);
  check('Périodes : salariés, centre d\'anomalies GTA, clôture', /Centre d'anomalies GTA/.test(t) && /Clôture de la période/.test(t) && (await p.locator('input[name=ids]').count()) > 10);
  await p.getByRole('button', { name: /^Clôturer/ }).click(); await p.locator('p.erreur, p.succes').first().waitFor({ timeout: 90000 });
  check('Clôture refusée tant que le mois n\'est pas terminé ou validé', /pas terminé|non validées|bloquante/.test(await p.locator('p.erreur').first().innerText().catch(() => '')));
  await p.goto(BASE + '/gta/compteurs?c=1009');
  t = await main(p);
  check('Compteurs mensuels et mouvements CP/RTT', /Compteurs mensuels/.test(t) && /Heures supplémentaires/.test(t) && /Mouvements des compteurs/.test(t));
  await p.locator('input[name=jours]').fill('0,5'); await p.locator('input[name=motif]').fill('Régularisation de recette');
  await p.getByRole('button', { name: 'Enregistrer le mouvement' }).click(); await p.getByText(/Compteur ajusté/).waitFor();
  await p.reload();
  check('Ajustement de compteur tracé comme mouvement', /Ajustement : Régularisation de recette/.test(await main(p)));
  await p.goto(BASE + '/paie');
  const form = p.locator('form', { has: p.locator('select[name=moteur]') });
  await form.locator('select[name=mois]').selectOption('2'); await form.locator('input[name=annee]').fill('2027'); await form.locator('select[name=moteur]').selectOption('complet');
  await form.getByRole('button', { name: 'Ouvrir la période' }).click(); await p.waitForURL(/\/paie\/\d+$/);
  check('Paie : bouton d\'import manuel des variables GTA', (await p.getByRole('link', { name: 'Prévisualiser l\'import GTA' }).count()) === 1);
  await p.getByRole('link', { name: 'Prévisualiser l\'import GTA' }).click();
  check('Import GTA refusé tant que la période GTA n\'est pas clôturée (pas d\'automatisme)', /n'est pas clôturée/.test(await main(p)));

  // --- Salarié : consultation de ses temps
  const col = await connecter(browser, 'j.noel@entreprise.fr'); const c = col.page;
  check('Salarié : menu « Mes temps »', (await c.getByRole('link', { name: 'Mes temps' }).count()) === 1);
  await c.goto(BASE + '/gta/journee');
  t = await main(c);
  check('Salarié : consulte sa journée sans pouvoir la corriger', /Temps réalisés/.test(t) && (await c.getByText('Ajouter un badgeage').count()) === 0 && (await c.getByRole('button', { name: 'Valider la journée' }).count()) === 0);
  await c.goto(BASE + '/gta/saisie-masse');
  check('Salarié : saisie en masse inaccessible', !/Saisie en masse/.test(await c.locator('h1').innerText()));
  check('Salarié : export de matrice refusé', (await c.request.get(BASE + '/api/gta/masse?mode=horaires&debut=2026-01-05&fin=2026-01-11')).status() === 403);

  await browser.close();
  const ok = res.filter(Boolean).length;
  console.log(`${ok}/${res.length} vérifications réussies`);
  process.exit(ok === res.length ? 0 : 1);
})().catch((e) => { console.error('Error', e); process.exit(1); });
