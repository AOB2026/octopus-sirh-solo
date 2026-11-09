// Lots 23-25 : paie complète (dossiers de paie, saisie par agent, contrôles, validation, bulletin PDF). Base neuve + application sur le port 3100.
const { chromium } = require('playwright');
const BASE = 'http://localhost:3100', MDP = 'Octopus!2026';
const res = [];
const check = (nom, ok, d = '') => { res.push(ok); console.log((ok ? 'OK  ' : 'ÉCHEC ') + nom + (d ? ' — ' + d : '')); };
async function connecter(browser, email) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } }); const page = await ctx.newPage();
  await page.goto(BASE + '/login'); await page.fill('input[name=email]', email); await page.fill('input[name=motDePasse]', MDP);
  await page.click('button[type=submit]'); await page.waitForURL('**/accueil'); return { ctx, page };
}
const main = async (p) => (await p.locator('main').innerText()).replace(/\s+/g, ' ');

(async () => {
  const browser = await chromium.launch();
  const rh = await connecter(browser, 'm.durand@entreprise.fr');
  const p = rh.page;

  // --- Période complète
  await p.goto(BASE + '/paie');
  await p.selectOption('select[name=mois]', '8'); await p.fill('input[name=annee]', '2026');
  await p.getByRole('button', { name: 'Ouvrir la période' }).click(); await p.waitForURL(/\/paie\/\d+$/);
  const urlPer = p.url();
  const idAgent = (await p.locator('tbody tr').first().getByRole('link', { name: 'Saisir' }).getAttribute('href')).split('/').pop();
  // --- Dossiers de paie
  await p.goto(BASE + '/paie/dossiers');
  check('Liste des dossiers de paie', /Dossiers de paie/.test(await p.locator('h1').innerText()) && (await p.locator('tbody tr').count()) > 50);
  const urlDossier = BASE + '/paie/dossiers/' + idAgent; await p.goto(urlDossier);
  await p.fill('input[name=iban]', 'FR7630006000011234567890188'); await p.getByRole('button', { name: 'Enregistrer' }).first().click();
  await p.getByText(/IBAN invalide/).waitFor();
  check('IBAN à clé erronée refusé', /IBAN invalide/.test(await main(p)));
  await p.fill('input[name=iban]', 'FR76 3000 6000 0112 3456 7890 189'); await p.fill('input[name=numeroSecu]', '1 85 05 75 123 456 99');
  await p.getByRole('button', { name: 'Enregistrer' }).first().click(); await p.waitForTimeout(800);
  check('NIR à clé erronée refusé', /Sécurité sociale invalide/.test(await main(p)));
  await p.fill('input[name=numeroSecu]', '185057512345673'); await p.fill('input[name=bic]', 'AGRIFRPP');
  await p.selectOption('select[name=pasMode]', 'personnalise'); await p.fill('input[name=pasTaux]', '7,5');
  await p.getByRole('button', { name: 'Enregistrer' }).first().click(); await p.getByText('Dossier de paie enregistré').waitFor();
  check('Dossier enregistré (IBAN, NIR, BIC, PAS personnalisé)', true);
  await p.goto(urlDossier);
  check('Valeurs relues et formatées', (await p.inputValue('input[name=numeroSecu]')) === '1 85 05 75 123 456 73' && (await p.inputValue('input[name=iban]')).startsWith('FR76 3000'));
  // élément récurrent
  await p.fill('input[name=libelle]', 'Prime de transport exceptionnelle'); await p.selectOption('select[name=nature]', 'gain_non_soumis'); await p.fill('input[name=valeur]', '25');
  await p.getByRole('button', { name: "Ajouter l'élément" }).click(); await p.getByText('Élément récurrent ajouté').waitFor();
  await p.goto(urlDossier);
  check('Élément récurrent listé', /Prime de transport exceptionnelle/.test(await main(p)));
  await p.goto(BASE + '/paie/dossiers');
  check('Liste : IBAN masqué', /•••• ••••/.test(await main(p)) && !/3000 6000 0112/.test(await main(p)));

  // --- Paramètres complets
  await p.goto(BASE + '/paie/reglementaire');
  check('Paramètres : cotisations listées', (await p.locator('tbody tr').count()) > 20);
  await p.fill('input[name=mutuellePart]', '30'); await p.getByRole('button', { name: 'Enregistrer' }).first().click(); await p.waitForSelector('main .erreur');
  check('Part employeur mutuelle < 50 % refusée', /50 %/.test(await main(p)));
  await p.goto(BASE + '/paie/reglementaire');
  await p.getByRole('button', { name: 'Enregistrer' }).first().click(); await p.getByText('Paramètres enregistrés').waitFor();
  check('Paramètres enregistrés', true);

  await p.goto(urlPer);
  check('Période complète ouverte', /Paie de août 2026/.test(await p.locator('h1').innerText()) && /Paie complète 2026/.test(await main(p)));
  check('Tableau : une ligne par collaborateur', (await p.locator('tbody tr').count()) > 50);
  const urlAgent = urlPer + '/agent/' + urlDossier.split('/').pop();
  await p.goto(urlAgent);
  check('Aperçu du bulletin affiché', /Du brut au net/.test(await main(p)) && /Net à payer/.test(await main(p)));
  await p.fill('input[name=hs25]', '500'); await p.getByRole('button', { name: 'Enregistrer et recalculer' }).click(); await p.waitForSelector('main .erreur');
  check('Heures supplémentaires aberrantes refusées', /entre 0 et 200/.test(await main(p)));
  await p.fill('input[name=hs25]', '4'); await p.fill('input[name=ligneLibelle0]', 'Prime exceptionnelle test'); await p.fill('input[name=ligneMontant0]', '100');
  await p.check('input[name=verifie]');
  await p.getByRole('button', { name: 'Enregistrer et recalculer' }).click(); await p.getByText('Saisie enregistrée').waitFor();
  await p.goto(urlAgent);
  const t = await main(p); require('fs').writeFileSync('/tmp/apercu.txt', t);
  check('Saisie relue, aperçu mis à jour (prime, heures supplémentaires)', /Prime exceptionnelle test/.test(t) && /Heures supplémentaires/.test(t) && (await p.inputValue('input[name=hs25]')) === '4');
  check('Cotisations par organisme dans l\'aperçu (retraite, chômage)', /Agirc-Arrco/.test(t) && /Assurance chômage/.test(t));
  check('Prélèvement à la source au taux personnalisé', /7,5 %/.test(t) || /Prélèvement à la source \(7,5/.test(t));

  // --- Validation
  await p.goto(urlPer);
  check('Période : agent vérifié signalé', /Vérifié/.test(await main(p)));
  const bloq = await p.getByText(/à corriger avant validation/).count();
  check('Aucune anomalie bloquante', bloq === 0);
  await p.getByRole('button', { name: 'Je veux valider…' }).click(); await p.getByRole('button', { name: 'Confirmer la validation' }).click();
  await p.waitForURL(/valide=\d+/);
  check('Période validée, bulletins générés', /Période validée/.test(await main(p)));
  const lien = p.locator('tbody tr').first().getByRole('link', { name: 'PDF' });
  const href = await lien.getAttribute('href');
  const rep = await p.request.get(BASE + href);
  const buf = await rep.body();
  check('Bulletin PDF archivé et téléchargeable', rep.status() === 200 && buf.slice(0, 4).toString() === '%PDF', `${buf.length} octets`);
  await p.goto(urlAgent);
  check('Détail validé en lecture seule', !(await p.locator('input[name=hs25]').count()) && /Bulletin validé/.test(await main(p)));
  // ancienne action refusée sur période validée : retour liste
  await p.goto(BASE + '/paie');
  check('Liste : badge période complète et validée', /Complète/.test(await main(p)) && /Validée/.test(await main(p)));

  // --- Droits
  const col = await connecter(browser, 'j.noel@entreprise.fr');
  await col.page.goto(BASE + '/paie/dossiers');
  check('Collaborateur : dossiers de paie inaccessibles', !/Dossiers de paie/.test(await col.page.locator('main').innerText().catch(() => '')));
  await col.page.goto(BASE + '/paie/reglementaire');
  check('Collaborateur : paramètres inaccessibles', !/Paramètres de la paie complète/.test(await col.page.locator('main').innerText().catch(() => '')));
  await browser.close();
  const ok = res.filter(Boolean).length;
  console.log(`${ok}/${res.length} vérifications réussies`);
  process.exit(ok === res.length ? 0 : 1);
})().catch((e) => { console.error('Error', e); process.exit(1); });
