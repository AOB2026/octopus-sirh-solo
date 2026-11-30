// Lot 81 : chaîne de paie intégrée — Variables → Calcul → Contrôles → DSN → Comptabilisation, bandeau d'avancement,
// période commune, invalidation « À actualiser » après modification d'une prime (500 € → 700 €) et cohérence des montants.
const { chromium } = require('playwright');
const BASE = 'http://localhost:3100';
const res = [];
const check = (nom, ok, d = '') => { res.push(ok); console.log((ok ? 'OK  ' : 'ÉCHEC ') + nom + (d ? ' — ' + d : '')); };
(async () => {
  const browser = await chromium.launch();
  const p = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await p.goto(BASE + '/login'); await p.locator('.raccourcis-demo button', { hasText: 'RH' }).click(); await p.waitForURL('**/accueil');
  // Période de travail dédiée (mois libre)
  let idp = null;
  for (const [m, a] of [[3, 2029], [4, 2029], [5, 2029], [6, 2029]]) {
    await p.goto(BASE + '/paie');
    await p.selectOption('select[name=mois]', String(m)); await p.fill('input[name=annee]', String(a)); await p.selectOption('select[name=moteur]', 'complet');
    await p.getByRole('button', { name: 'Ouvrir la période' }).click();
    await Promise.race([p.waitForURL(/\/paie\/\d+$/), p.locator('main p.erreur').waitFor()]);
    if (/\/paie\/\d+$/.test(p.url())) { idp = p.url().split('/').pop(); break; }
  }
  check('Période de paie complète ouverte', !!idp);
  const etats = async () => (await p.locator('.etapes-cycle .etape-statut').allInnerTexts()).map((x) => x.replace(/^\S+\s/, '').trim());
  const va = async (u) => { await p.goto(u); await p.waitForLoadState('networkidle'); };
  // après une action, la carte d'action peut disparaître (étape terminée) : on attend la fin de l'action puis on lit le message éventuel
  const action = async (bouton) => { await p.getByRole('button', { name: bouton }).click(); await Promise.race([p.locator('main p.succes, main p.erreur').first().waitFor({ timeout: 120000 }).catch(() => {}), p.waitForTimeout(4000).then(() => p.waitForLoadState('networkidle'))]); await p.waitForTimeout(800); return (await p.locator('main p.succes, main p.erreur').allInnerTexts()).join(' ') || 'ok'; };

  // ① Variables : prime 500 €
  await va(`${BASE}/paie/variables?periode=${idp}`);
  check('Bandeau du cycle affiché avec la période active', (await p.locator('.etapes-cycle li').count()) === 5 && /Paie • mars 2029|Paie • avril 2029|Paie • mai 2029|Paie • juin 2029/.test(await p.locator('.bandeau-cycle').innerText()));
  check('Étapes initiales : variables en cours, la suite bloquée', JSON.stringify(await etats()) === JSON.stringify(['En cours', 'Bloqué', 'Bloqué', 'Bloqué', 'Bloqué']), JSON.stringify(await etats()));
  // salarié payé sur la période (le premier de la liste : l'effectif dépend des parcours déjà joués)
  const sal = await p.locator('select[name=ids] option').nth(1).getAttribute('value');
  await p.selectOption('select[name=type]', 'prime'); await p.fill('input[name=libelle]', 'Prime cycle'); await p.fill('input[name=valeur]', '500'); await p.selectOption('select[name=ids]', sal);
  await action('Enregistrer la saisie');
  await va(`${BASE}/paie/variables?periode=${idp}`);
  await action('Valider les variables du mois');
  // ② Calcul — en changeant d'écran, la période reste la même (période mémorisée, sans paramètre dans l'URL)
  await va(`${BASE}/paie/calcul`);
  check('Période conservée en changeant d\'écran', await p.locator(`select[name=periode] option[value="${idp}"]`).evaluate((o) => o.selected));
  const m1 = await action('Lancer le calcul');
  check('Calcul lancé', /Calcul effectué/.test(m1) || m1 === 'ok', m1);
  // ③ Contrôles
  await va(`${BASE}/paie/controles?periode=${idp}`);
  check('Contrôles disponibles après le calcul', (await etats())[2] === 'À faire', JSON.stringify(await etats()));
  await action('Lancer les contrôles');
  await va(`${BASE}/paie/controles?periode=${idp}`);
  const st = await etats();
  check('Contrôles terminés ou anomalies bloquantes signalées', st[2] === 'Terminé' || st[2] === 'En cours', JSON.stringify(st));
  if (st[2] === 'En cours') {
    check('DSN bloquée tant que des anomalies bloquantes restent', st[3] === 'Bloqué' && /anomalie\(s\) bloquante\(s\)/.test(await p.locator('.prochaine-action').innerText()));
  } else {
    // ④ DSN puis ⑤ Comptabilisation
    await va(`${BASE}/paie/dsn?periode=${idp}`); await action('Générer la DSN');
    await va(`${BASE}/paie/dsn?periode=${idp}`); await action('Marquer comme transmise');
    await va(`${BASE}/paie/comptabilisation?periode=${idp}`); await action('Générer les écritures de paie');
    await va(`${BASE}/paie/comptabilisation?periode=${idp}`); await action('Transmettre à la comptabilité');
    await va(`${BASE}/paie/comptabilisation?periode=${idp}`);
    check('Cycle complet : 5 / 5 étapes terminées', /5 \/ 5 étapes terminées/.test(await p.locator('.bandeau-cycle').innerText()) && JSON.stringify(await etats()) === JSON.stringify(['Terminé', 'Terminé', 'Terminé', 'Terminé', 'Terminé']));
    check('Égalités Σ bulletins = Contrôles = DSN = comptes 641100 / 442100 / 421000', (await p.locator('table.egalites .badge.vert').count()) === 3 && (await p.locator('table.egalites .badge.rouge').count()) === 0);
    const brutAvant = await p.locator('table.egalites tbody tr').first().locator('td').first().innerText();

    // Modification de la prime 500 € → 700 €
    await va(`${BASE}/paie/variables?periode=${idp}`);
    await p.selectOption('select[name=type]', 'prime'); await p.fill('input[name=libelle]', 'Prime cycle'); await p.fill('input[name=valeur]', '700'); await p.selectOption('select[name=ids]', sal);
    await action('Enregistrer la saisie');
    await va(`${BASE}/paie/variables?periode=${idp}`);
    check('Toute la chaîne passe « À actualiser »', JSON.stringify(await etats()) === JSON.stringify(['À actualiser', 'À actualiser', 'À actualiser', 'À actualiser', 'À actualiser']), JSON.stringify(await etats()));
    await p.locator('#historique-variables summary').click();
    const histo = await p.locator('#historique-variables').innerText();
    check('Historique : ancienne valeur 500 € conservée, nouvelle 700 €', /Prime cycle : 500,00 €/.test(histo) && /Prime cycle : 700,00 €/.test(histo));
    await action('Valider les variables du mois');
    await va(`${BASE}/paie/calcul?periode=${idp}`);
    check('Calcul : « Une variable de paie a été modifiée depuis le dernier calcul »', /Une variable de paie a été modifiée depuis le dernier calcul/.test(await p.locator('main').innerText()) && (await p.locator('.badge', { hasText: 'Modifié après calcul' }).count()) === 1);
    await action('Recalculer la paie');
    await va(`${BASE}/paie/controles?periode=${idp}`); await action('Relancer les contrôles');
    await va(`${BASE}/paie/dsn?periode=${idp}`);
    check('DSN déjà transmise : annule et remplace proposée', (await p.getByRole('button', { name: 'Produire la DSN annule et remplace' }).count()) === 1);
    await action('Produire la DSN annule et remplace');
    await va(`${BASE}/paie/dsn?periode=${idp}`);
    const hist = await p.locator('main').innerText();
    check('DSN d\'origine conservée dans l\'historique', /Annule et remplace/.test(hist) && /Transmise/.test(hist));
    await action('Marquer comme transmise');
    await va(`${BASE}/paie/comptabilisation?periode=${idp}`);
    await action('Générer la contre-passation et les nouvelles écritures');
    await va(`${BASE}/paie/comptabilisation?periode=${idp}`);
    check('Contre-passation des écritures transmises', (await p.locator('h3', { hasText: 'Contre-passation' }).count()) === 1);
    await action('Transmettre à la comptabilité');
    await va(`${BASE}/paie/comptabilisation?periode=${idp}`);
    const brutApres = await p.locator('table.egalites tbody tr').first().locator('td').first().innerText();
    const n = (x) => Number(x.replace(/[^\d,]/g, '').replace(',', '.'));
    check('Brut actualisé de +200 € et identique partout', Math.round((n(brutApres) - n(brutAvant)) * 100) / 100 === 200 && (await p.locator('table.egalites .badge.rouge').count()) === 0, `${brutAvant} → ${brutApres}`);
    check('Cycle à nouveau terminé', /5 \/ 5 étapes terminées/.test(await p.locator('.bandeau-cycle').innerText()));
    // Écarts M / M-1 et DataLab utilisent les mêmes résultats
    await va(`${BASE}/paie/ecarts?periode=${idp}&voir=tous`);
    check('Écarts M / M-1 sur la même période', /Paie • /.test(await p.locator('.bandeau-cycle').innerText()));
  }
  // Navigation : onglets du cycle et menu
  await p.goto(BASE + '/paie');
  check('Onglet « Cycle de paie » : tableau de bord + 5 étapes', (await p.locator('nav[aria-label^="Pages"] a').count()) === 6);
  check('Tableau de bord : indicateur global de la période', /Progression : \d \/ 5 étapes terminées/.test(await p.locator('.bandeau-cycle').innerText()));
  await browser.close();
  const ok = res.filter(Boolean).length; console.log(`${ok}/${res.length} vérifications réussies`); process.exit(ok === res.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
