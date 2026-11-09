// Lot 27-28 : états de fin de mois, simulateur brut/net, historique de paie. Base neuve + application sur le port 3100.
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
  const rh = await connecter(browser, 'm.durand@entreprise.fr'); const p = rh.page;

  // simulateur
  await p.goto(BASE + '/paie/simulateur?brut=2500&categorie=non_cadre');
  let t = await main(p);
  check('Simulateur : 2 500 € bruts → net avant impôt 1 941,79 €', /1 941,79/.test(t) || /1 941,79/.test(t) || /1.941,79/.test(t), t.match(/Net avant impôt[^A-Z]{0,30}/)?.[0]);
  await p.goto(BASE + '/paie/simulateur?brut=6000&categorie=cadre');
  t = await main(p);
  check('Simulateur : cadre au-dessus du plafond (tranche 2, APEC)', /Tranche 2/.test(t) && /APEC/.test(t));
  await p.goto(BASE + '/paie/simulateur?brut=abc');
  check('Simulateur : saisie illisible tolérée', /Simulateur du brut au net/.test(await main(p)));

  // dossier + période validée + états
  await p.goto(BASE + '/paie/dossiers/1004');
  await p.fill('input[name=iban]', 'FR76 3000 6000 0112 3456 7890 189'); await p.fill('input[name=numeroSecu]', '185057512345673'); await p.fill('input[name=bic]', 'AGRIFRPP');
  await p.getByRole('button', { name: 'Enregistrer' }).first().click(); await p.getByText('Dossier de paie enregistré').waitFor();
  await p.goto(BASE + '/paie');
  await p.selectOption('select[name=mois]', '6'); await p.fill('input[name=annee]', '2026');
  await p.getByRole('button', { name: 'Ouvrir la période' }).click(); await p.waitForURL(/\/paie\/\d+$/);
  const urlPer = p.url(); const idPer = urlPer.split('/').pop();
  await p.getByRole('button', { name: 'Je veux valider…' }).click(); await p.getByRole('button', { name: 'Confirmer la validation' }).click(); await p.waitForURL(/valide=\d+/);
  await p.getByRole('link', { name: 'États de fin de mois' }).click(); await p.waitForURL(/\/etats$/);
  t = await main(p);
  check('États : cotisations par organisme (URSSAF, Agirc-Arrco)', /URSSAF/.test(t) && /Agirc/.test(t));
  check('États : écritures comptables équilibrées', /\(équilibré\)/.test(t) && /641100/.test(t) && /421000/.test(t));
  check('États : virements, IBAN manquants signalés', /[1-9]\d* virements? pour un total/.test(t) && /IBAN manquant/.test(t));
  for (const [type, re, mime] of [['livre', /^PK/, /spreadsheetml/], ['cotisations', /Organisme;Risque/, /csv/], ['sepa', /pain\.001\.001\.03/, /xml/], ['ecritures', /Date;Journal;Compte/, /csv/], ['dsn', /SIMULATION/, /text/]]) {
    const r = await p.request.get(`${BASE}/api/paie/etats?periode=${idPer}&type=${type}`);
    const corps = (await r.body()).toString('latin1');
    check(`Export « ${type} » téléchargeable`, r.status() === 200 && re.test(corps.replace(/^﻿/, '').replace(/^\xef\xbb\xbf/, '')) && mime.test(r.headers()['content-type']), `${r.status()} ${r.headers()['content-type']}`);
  }
  // historique
  await p.goto(BASE + '/paie/dossiers/1004');
  t = await main(p);
  check('Dossier de paie : historique des bulletins avec cumuls', /Historique de paie/.test(t) && /juin 2026/i.test(t) && /Cumuls 2026/.test(t));
  await p.goto(BASE + '/paie');
  check('Paie : panneau de clôture du mois', /Clôture de/.test(await main(p)) && /Dossiers de paie complets/.test(await main(p)));
  await p.goto(BASE + '/paie/dossiers/1004');
  await p.getByRole('button', { name: /Générer l'attestation de salaire/ }).click(); await p.getByText('Document généré').first().waitFor();
  check('Attestation de salaire (IJSS) générée', true);
  // droits
  const col = await connecter(browser, 'j.noel@entreprise.fr');
  const r = await col.page.request.get(`${BASE}/api/paie/etats?periode=${idPer}&type=livre`);
  check('Collaborateur : exports de paie refusés', r.status() === 403);
  const r2 = await rh.page.request.get(`${BASE}/api/paie/etats?periode=${idPer}&type=inconnu`);
  check('Type d\'état inconnu refusé', r2.status() === 400);
  await browser.close();
  const ok = res.filter(Boolean).length;
  console.log(`${ok}/${res.length} vérifications réussies`);
  process.exit(ok === res.length ? 0 : 1);
})().catch((e) => { console.error('Error', e); process.exit(1); });
