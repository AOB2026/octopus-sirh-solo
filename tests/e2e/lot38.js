// Lot 51 : module Entrée (postes, duplication, contrat, circuit RH → manager → RRH → signature salarié → profil).
const { chromium } = require('playwright');
const BASE = 'http://localhost:3100';
const res = [];
const check = (nom, ok, d = '') => { res.push(ok); console.log((ok ? 'OK  ' : 'ÉCHEC ') + nom + (d ? ' — ' + d : '')); };
// Signature manuscrite : un trait dans le cadre
async function signer(p) {
  const b = await p.locator('canvas.signature-toile').boundingBox();
  await p.mouse.move(b.x + 30, b.y + 100); await p.mouse.down();
  for (const [dx, dy] of [[60, -40], [110, 20], [170, -30], [240, 10]]) await p.mouse.move(b.x + dx, b.y + 100 + dy, { steps: 4 });
  await p.mouse.up();
}
// Informations du futur salarié, saisies via son lien personnel
async function remplirInfos(browser, r, urlContrat) {
  await r.goto(urlContrat + '?onglet=salarie');
  await r.getByRole('button', { name: 'Générer le lien seulement' }).click(); await r.locator('#lien-a-copier').waitFor();
  const lien = await r.locator('#lien-a-copier').inputValue();
  const a = await (await browser.newContext()).newPage(); await a.goto(lien);
  await a.fill('input[name=dateNaissance]', '1997-06-02'); await a.fill('input[name=lieuNaissance]', 'Lyon, France'); await a.fill('input[name=nir]', '185057800608491');
  await a.fill('input[name=telephone]', '0612345678'); await a.fill('input[name=adresse]', '3 rue des Lilas'); await a.fill('input[name=codePostal]', '78140'); await a.fill('input[name=ville]', 'Vélizy');
  await a.selectOption('select[name=situationFamiliale]', 'Célibataire'); await a.fill('input[name=urgenceNom]', 'Paul Lambert'); await a.selectOption('select[name=urgenceLien]', 'Parent'); await a.fill('input[name=urgenceTelephone]', '0611223344');
  await a.getByRole('button', { name: 'Transmettre mes informations' }).click(); await a.locator('.merci').waitFor();
  await a.context().close();
}
async function connexion(browser, profil) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } }); const p = await ctx.newPage();
  await p.goto(BASE + '/login'); await p.locator('.raccourcis-demo button', { hasText: profil }).click(); await p.waitForURL('**/accueil'); return p;
}
(async () => {
  const browser = await chromium.launch();
  const r = await connexion(browser, 'RH');
  await r.locator('.lateral a[href="/entree"]').click(); await r.waitForURL('**/entree');
  check('Référentiel : codes emploi et positions (≥ 100)', /Codes Positions \(1\d\d\)/.test(await r.locator('nav.onglets').innerText()));
  await r.goto(BASE + '/entree');
  await r.getByRole('button', { name: 'Créer un nouveau code emploi' }).click();
  await r.fill('input[name=intitule]', 'Assistant recrutement e2e'); await r.selectOption('select[name=codeService]', 'RH');
  await r.selectOption('select[name=niveauClassification]', 'Employé N2'); await r.selectOption('select[name=codeGrille]', '2');
  await r.getByRole('button', { name: "Créer l'emploi" }).click(); await r.locator('p.succes').waitFor();
  const emploi = (await r.locator('p.succes').innerText()).match(/EMP-RH-\d+/)?.[0];
  check('Emploi créé avec code automatique', !!emploi, emploi);
  // Duplication depuis « Créer un Emploi » (recherche + liste déroulante)
  await r.goto(BASE + '/entree');
  await r.getByRole('button', { name: 'Créer un nouveau code emploi' }).click();
  await r.locator('dialog[open]').getByLabel('Rechercher un emploi').fill(emploi);
  await r.waitForFunction(() => document.querySelector('input[name=intitule]')?.value === 'Assistant recrutement e2e');
  await r.fill('input[name=intitule]', 'Assistant recrutement e2e bis');
  await r.getByRole('button', { name: "Créer l'emploi" }).click(); await r.locator('p.succes').waitFor();
  const emploi2 = (await r.locator('p.succes').innerText()).match(/EMP-RH-\d+/)?.[0];
  check('Duplication : nouveau code emploi', !!emploi2 && emploi2 !== emploi);
  // Position ajoutée par le bouton « + »
  await r.goto(BASE + '/entree?q=' + emploi);
  await r.getByRole('button', { name: `Ajouter une position à l'emploi ${emploi}` }).click();
  const dlg = r.locator('dialog[open]');
  await dlg.locator('input[name=salaireReference]').fill('24600'); await dlg.locator('select[name=idManagerPoste]').selectOption('1002');
  await dlg.getByRole('button', { name: 'Créer la position' }).click(); await dlg.locator('p.succes').waitFor();
  const code = (await dlg.locator('p.succes').innerText()).match(/Position (\S+) créée/)?.[1];
  check('Position créée (à pourvoir)', !!code, code);
  // Contrat
  await r.goto(BASE + '/entree?vue=contrats');
  await r.selectOption('select[name=idPoste]', { label: `${code} · Assistant recrutement e2e` });
  await r.fill('input[name=prenom]', 'Inès'); await r.fill('input[name=nom]', 'Lambert'); await r.fill('input[name=emailPerso]', 'ines.lambert@exemple.fr');
  check('Contrat : ni date de naissance ni salaire prérempli', (await r.locator('input[name=dateNaissance]').count()) === 0 && (await r.inputValue('input[name=salaireAnnuel]')) === '');
  await r.fill('input[name=dateDebut]', '2027-01-04'); await r.fill('input[name=salaireAnnuel]', '18000');
  await r.getByRole('button', { name: /Créer le contrat/ }).click(); await r.locator('p.erreur').waitFor();
  check('Contrôle SMIC', /SMIC/.test(await r.locator('p.erreur').innerText()));
  await r.fill('input[name=salaireAnnuel]', '24600');
  await r.getByRole('button', { name: /Créer le contrat/ }).click(); await r.waitForURL(/\/entree\/contrats\/\d+/);
  const url = r.url().split('?')[0];
  await remplirInfos(browser, r, url); await r.goto(url + '?onglet=rediger');
  check('Lot 72 : pas d\'envoi en validation hors de l\'aperçu', (await r.getByRole('button', { name: 'Prévisualiser et envoyer le contrat' }).count()) === 0);
  await r.goto(url + '?onglet=apercu');
  await r.getByRole('button', { name: 'Prévisualiser et envoyer le contrat' }).click(); await r.waitForFunction(() => /Validation RH/.test(document.querySelector('.circuit li.courant')?.textContent || '')); await r.reload();
  check('Contrat créé : étape « Validation RH »', /Validation RH/.test(await r.locator('.circuit li.courant').innerText()));
  await r.getByRole('button', { name: 'Valider' }).click(); await r.waitForFunction(() => /manager/.test(document.querySelector('.circuit li.courant')?.textContent || '')); await r.reload();
  check('Étape suivante : validation du manager', /Validation du manager/.test(await r.locator('.circuit li.courant').innerText()) && (await r.getByRole('button', { name: 'Valider' }).count()) === 0);
  const m = await connexion(browser, 'Manager');
  await m.goto(url);
  await m.getByRole('button', { name: 'Valider' }).click(); await m.waitForFunction(() => /RRH/.test(document.querySelector('.circuit li.courant')?.textContent || ''));
  check('Manager du poste : validation', true);
  await r.reload();
  await r.getByRole('button', { name: /Signer \(RRH\)/ }).click(); await r.locator('a.lien-signature').waitFor(); await r.reload();
  const lien = await r.locator('a.lien-signature').getAttribute('href');
  check('Signature RRH : e-mail simulé avec lien de signature', /^\/signature\/[a-f0-9]{48}$/.test(lien || ''));
  // Signature par le salarié, sans compte
  const anon = await (await browser.newContext()).newPage();
  await anon.goto(BASE + lien);
  check('Page publique de signature', /Signature de votre contrat/.test(await anon.locator('h1').innerText()) && /24\s600 €/.test(await anon.locator('main').innerText()));
  check('Signature : aperçu du contrat en PDF', (await anon.locator('iframe.cadre-pdf').count()) === 1);
  const pdf = await anon.request.get(BASE + lien.replace('/signature/', '/api/signature/') + '/pdf');
  check('PDF du contrat accessible par le lien', pdf.status() === 200 && (await pdf.body()).slice(0, 4).toString() === '%PDF');
  await anon.check('input[name=accepte]');
  check('Cadre de signature vide avant de signer', (await anon.locator('canvas.signature-toile').getAttribute('data-vide')) === '1');
  await signer(anon);
  await anon.getByRole('button', { name: 'Signer électroniquement' }).click(); await anon.locator('.merci').waitFor();
  check('Contrat signé par le salarié (signature manuscrite transmise)', /contrat est signé/.test(await anon.locator('.merci').innerText()));
  await anon.reload();
  check('Lien à usage unique', /plus valide/.test(await anon.locator('main').innerText()));
  await r.reload();
  await r.getByRole('button', { name: 'Créer le profil salarié' }).click(); await r.locator('main p.succes', { hasText: 'mot de passe provisoire' }).waitFor();
  const mdp = (await r.locator('main p.succes', { hasText: 'mot de passe provisoire' }).innerText()).match(/provisoire (\S+)/)?.[1];
  check('Lot 72 : compte de connexion créé avec un mot de passe provisoire', !!mdp && mdp.length >= 10, mdp);
  await r.goto(BASE + '/comptes?q=Lambert');
  check('Lot 72 : le nouveau salarié figure dans Comptes', /Inès LAMBERT|Inès Lambert/i.test(await r.locator('main table').innerText()));
  await r.goBack(); await r.locator('a', { hasText: 'ouvrir le dossier' }).click(); await r.waitForURL(/\/collaborateurs\/\d+\?onglet=carriere/);
  const t = await r.locator('main').innerText();
  check('Profil créé : dossier ouvert, contrat archivé', /Inès LAMBERT/i.test(t) && /Embauche/.test(t));
  await r.goto(r.url().replace('carriere', 'documents'));
  check('Contrat PDF signé dans les documents', (await r.locator('table a[href^="/api/documents/"]', { hasText: /contrat-POS-/ }).count()) === 1);
  await browser.close();
  const ok = res.filter(Boolean).length;
  console.log(`${ok}/${res.length} vérifications réussies`);
  process.exit(ok === res.length ? 0 : 1);
})().catch((e) => { console.error('Error', e); process.exit(1); });
