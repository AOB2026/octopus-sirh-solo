// Lot 26 : volet administratif de la paie (retenues, solde de tout compte, documents de fin de contrat). Base neuve + application sur le port 3100.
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
const ID = 1004;

(async () => {
  const browser = await chromium.launch();
  const rh = await connecter(browser, 'm.durand@entreprise.fr'); const p = rh.page;

  // sortie déclarée (licenciement fin décembre 2026)
  await p.goto(BASE + '/paie/solde/' + ID);
  check('Solde : refusé tant qu\'aucune sortie n\'est déclarée', /Aucune sortie déclarée/.test(await main(p)));
  await p.goto(BASE + '/collaborateurs/' + ID + '?onglet=carriere');
  await p.fill('input[name=dateSortie]', '2026-12-31'); await p.selectOption('select[name=motif]', 'Licenciement');
  await p.getByRole('button', { name: 'Déclarer la sortie' }).click(); await p.getByRole('heading', { name: 'Checklist de départ' }).waitFor({ timeout: 15000 });

  // retenues
  await p.goto(BASE + '/paie/retenues');
  await p.selectOption('select[name=idCollaborateur]', String(ID)); await p.fill('input[name=libelle]', 'Avance sur salaire'); await p.fill('input[name=montantTotal]', '300'); await p.fill('input[name=mensualite]', '900');
  await p.fill('input[name=dateDebut]', '2026-12-01');
  await p.getByRole('button', { name: 'Enregistrer la retenue' }).click(); await p.waitForSelector('main .erreur');
  check('Mensualité supérieure au total refusée', /mensualité/.test(await main(p)));
  await p.fill('input[name=mensualite]', '100');
  await p.getByRole('button', { name: 'Enregistrer la retenue' }).click(); await p.getByText('Retenue enregistrée').waitFor();
  await p.goto(BASE + '/paie/retenues');
  check('Retenue listée avec son reste dû', /Avance sur salaire/.test(await main(p)) && /300,00/.test(await main(p)) && /En cours/.test(await main(p)));

  // période de décembre
  await p.goto(BASE + '/paie');
  await p.selectOption('select[name=mois]', '12'); await p.fill('input[name=annee]', '2026');
  await p.getByRole('button', { name: 'Ouvrir la période' }).click(); await p.waitForURL(/\/paie\/\d+$/);
  const urlPer = p.url();
  await p.goto(urlPer + '/agent/' + ID);
  check('Retenue prélevée sur le bulletin (net)', /Avance sur salaire/.test(await main(p)));

  // solde
  await p.goto(BASE + '/paie/solde/' + ID + '?preavisMois=2&preavisEffectue=0');
  let t = await main(p);
  check('Solde : congés, préavis et indemnité de licenciement calculés', /Indemnité compensatrice de congés payés/.test(t) && /Indemnité compensatrice de préavis/.test(t) && /Indemnité légale de licenciement/.test(t));
  await p.getByRole('button', { name: 'Ajouter au bulletin' }).click(); await p.getByText(/ligne.* ajoutée/).waitFor();
  await p.goto(urlPer + '/agent/' + ID);
  t = await main(p);
  check('Bulletin de sortie : lignes du solde de tout compte', /Solde de tout compte - Indemnité légale de licenciement/.test(t) && /Solde de tout compte - Indemnité compensatrice de préavis/.test(t));

  // documents
  await p.goto(BASE + '/paie/solde/' + ID);
  await p.getByRole('button', { name: /Générer : Certificat de travail/ }).click(); await p.getByText('Document généré').first().waitFor();
  await p.goto(BASE + '/paie/solde/' + ID);
  const lien = p.getByRole('link', { name: /Certificat de travail/ }).first();
  const rep = await p.request.get(BASE + await lien.getAttribute('href'));
  check('Certificat de travail archivé (PDF)', rep.status() === 200 && (await rep.body()).slice(0, 4).toString() === '%PDF');
  check('Lien « Solde de tout compte » depuis les sorties', (await (async () => { await p.goto(BASE + '/sorties'); return p.getByRole('link', { name: 'Solde de tout compte' }).count(); })()) > 0);

  // validation de la période : l'avance est soldée en partie (reste 200)
  await p.goto(urlPer);
  await p.getByRole('button', { name: 'Je veux valider…' }).click(); await p.getByRole('button', { name: 'Confirmer la validation' }).click(); await p.waitForURL(/valide=\d+/);
  await p.goto(BASE + '/paie/retenues');
  check('Après validation : reste dû mis à jour (300 → 200)', /200,00/.test(await main(p)));

  // droits
  const col = await connecter(browser, 'j.noel@entreprise.fr');
  await col.page.goto(BASE + '/paie/retenues');
  check('Collaborateur : retenues inaccessibles', !/Retenues sur salaire/.test(await col.page.locator('main').innerText().catch(() => '')));
  await browser.close();
  const ok = res.filter(Boolean).length;
  console.log(`${ok}/${res.length} vérifications réussies`);
  process.exit(ok === res.length ? 0 : 1);
})().catch((e) => { console.error('Error', e); process.exit(1); });
