// Lot 72 : contrat (clauses supplémentaires, rétablissement annulable, envoi depuis l'aperçu, informations du futur salarié,
// numéro de sécurité sociale non bloquant), compte créé avec le profil, espacement des composants.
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
  const r = await connexion(browser, 'RH');
  // Contrat sur la première position à pourvoir
  await r.goto(BASE + '/entree?vue=pourvoir');
  await r.getByRole('link', { name: 'Préparer un contrat' }).first().click(); await r.waitForURL(/vue=contrats&poste=/);
  await r.fill('input[name=prenom]', 'Léa'); await r.fill('input[name=nom]', 'Moreau'); await r.fill('input[name=emailPerso]', 'lea.moreau@exemple.fr');
  await r.fill('input[name=dateDebut]', '2027-03-01'); await r.fill('input[name=salaireAnnuel]', '26000');
  await r.getByRole('button', { name: /Créer le contrat/ }).click(); await r.waitForURL(/\/entree\/contrats\/\d+/);
  const url = r.url().split('?')[0];
  check('Envoi en validation absent hors de l\'aperçu', (await r.getByRole('button', { name: /envoyer le contrat|Envoyer en validation/ }).count()) === 0);
  // Onglet « Récupérer les informations du salarié » : carte des informations sous la carte du courriel
  await r.goto(url + '?onglet=salarie');
  const carte = r.locator('section.infos-recues');
  check('Carte « Informations complétées par le futur salarié » affichée avant réception', (await carte.count()) === 1 && /Lien non encore envoyé/.test(await carte.innerText()) && /à recevoir/.test(await carte.innerText()));
  const b1 = await r.locator('form.carte', { hasText: 'Lien et courriel au futur salarié' }).boundingBox(), b2 = await carte.boundingBox();
  check('La carte des informations est sous la carte du courriel, sans se toucher', b1 && b2 && b2.y >= b1.y + b1.height + 12, b1 && b2 ? `${Math.round(b2.y - b1.y - b1.height)} px` : '');
  await r.getByRole('button', { name: 'Générer le lien seulement' }).click(); await r.locator('#lien-a-copier').waitFor();
  await r.waitForFunction(() => /^https?:/.test(document.querySelector('#lien-a-copier')?.value || ''), null, { timeout: 10000 }).catch(() => {});
  const lien = await r.locator('#lien-a-copier').inputValue();
  // Futur salarié : sans numéro de sécurité sociale
  const a = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage(); await a.goto(lien);
  check('Formulaire : numéro de sécurité sociale facultatif', (await a.locator('input[name=nir][required]').count()) === 0 && /si vous l'avez/.test(await a.locator('main').innerText()));
  const l1 = await a.locator('input[name=nationalite]').boundingBox(), l2 = await a.locator('select[name=situationFamiliale]').boundingBox();
  check('Formulaire aéré : champs côte à côte espacés', l1 && l2 && l2.x - (l1.x + l1.width) >= 16, l1 && l2 ? `${Math.round(l2.x - l1.x - l1.width)} px` : '');
  await a.fill('input[name=dateNaissance]', '1998-05-12'); await a.fill('input[name=lieuNaissance]', 'Nantes, France');
  await a.fill('input[name=telephone]', '0612345678'); await a.fill('input[name=adresse]', '8 rue des Tilleuls'); await a.fill('input[name=codePostal]', '78140'); await a.fill('input[name=ville]', 'Vélizy');
  await a.selectOption('select[name=situationFamiliale]', 'Célibataire'); await a.fill('input[name=urgenceNom]', 'Marc Moreau'); await a.selectOption('select[name=urgenceLien]', 'Parent'); await a.fill('input[name=urgenceTelephone]', '0611223344');
  await a.getByRole('button', { name: 'Transmettre mes informations' }).click(); await a.locator('.merci').waitFor({ timeout: 20000 }).catch(() => {});
  check('Transmission acceptée sans numéro de sécurité sociale', (await a.locator('.merci').count()) === 1, (await a.locator('p.erreur').count()) ? await a.locator('p.erreur').first().innerText() : '');
  await r.reload();
  const t = await r.locator('section.infos-recues').innerText();
  check('Informations reçues dans la carte, NIR « non communiqué »', /Reçues le/.test(t) && /Nantes/.test(t) && /non communiqué/.test(t));
  // Rédaction : clauses supplémentaires
  await r.goto(url + '?onglet=rediger');
  await r.selectOption('select[aria-label="Ajouter une clause à partir d\'un modèle"]', 'Clause de mobilité');
  check('Modèle de clause ajouté', (await r.locator('input[name=clauseTitre]').first().inputValue()) === 'Clause de mobilité' && /Île-de-France/.test(await r.locator('textarea[name=clauseTexte]').first().inputValue()));
  await r.getByRole('button', { name: /Ajouter une clause/ }).click();
  await r.locator('input[name=clauseTitre]').nth(1).fill('Astreintes'); await r.locator('textarea[name=clauseTexte]').nth(1).fill('Le salarié peut être d\'astreinte un week-end par mois, rémunéré selon l\'accord d\'entreprise.');
  await r.locator('textarea[name="article:Article 6 - Lieu de travail"]').fill('Le salarié exerce ses fonctions au magasin de Vélizy.');
  await r.getByRole('button', { name: 'Enregistrer le texte du contrat' }).click(); await r.locator('.redaction-contrat p.succes').waitFor();
  await r.goto(url + '?onglet=apercu');
  let doc = await r.locator('.document-contrat').innerText();
  check('Clauses supplémentaires numérotées dans le contrat', /Article 8 - Clause de mobilité/.test(doc) && /Article 9 - Astreintes/.test(doc) && /magasin de Vélizy/.test(doc));
  // Rétablir avec confirmation, clauses conservées, puis annulation
  await r.goto(url + '?onglet=rediger');
  await r.getByRole('button', { name: 'Rétablir le texte automatique' }).first().click();
  const dlg = r.locator('dialog[open]');
  check('Rétablir : confirmation demandée', /clauses ajoutées sont conservées/.test(await dlg.innerText()));
  await dlg.getByRole('button', { name: 'Rétablir le texte automatique' }).click();
  await r.getByRole('button', { name: /Annuler le rétablissement/ }).waitFor();
  await r.goto(url + '?onglet=apercu'); doc = await r.locator('.document-contrat').innerText();
  check('Après rétablissement : texte automatique, clauses conservées', !/magasin de Vélizy/.test(doc) && /Clause de mobilité/.test(doc) && /Astreintes/.test(doc));
  await r.goto(url + '?onglet=rediger');
  await r.getByRole('button', { name: /Annuler le rétablissement/ }).click(); await r.waitForFunction(() => !document.body.innerText.includes('Annuler le rétablissement'));
  await r.goto(url + '?onglet=apercu'); doc = await r.locator('.document-contrat').innerText();
  check('Annulation : la version rédigée revient', /magasin de Vélizy/.test(doc));
  check('« Prévisualiser et envoyer le contrat » dans l\'aperçu', (await r.getByRole('button', { name: 'Prévisualiser et envoyer le contrat' }).count()) === 1);
  // Comptes : section des salariés sans compte absente si tous ont un compte, sinon bouton de création
  await r.goto(BASE + '/comptes');
  const sans = await r.locator('#t-sans-compte').count();
  check('Comptes : page chargée (création de compte proposée aux salariés sans compte)', sans === 0 || (await r.getByRole('button', { name: /Créer le compte de/ }).count()) > 0);
  // Espacement : aucun bloc ne touche son voisin sur quelques pages
  let collisions = [];
  for (const u of ['/accueil', '/collaborateurs/1004', '/entree', '/paie', '/comptes', url + '?onglet=salarie']) {
    await r.goto(u.startsWith('http') ? u : BASE + u);
    const c = await r.evaluate(() => {
      const els = [...document.querySelectorAll('main .carte, main .tableau-defilant')].filter((e) => e.offsetParent && !e.closest('dialog') && !e.parentElement.closest('.carte'));
      const out = [];
      for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) {
        const a = els[i].getBoundingClientRect(), b = els[j].getBoundingClientRect();
        const hx = a.left < b.right - 1 && b.left < a.right - 1, vy = Math.max(a.top, b.top) - Math.min(a.bottom, b.bottom);
        if (hx && vy > -1 && vy < 8) out.push(`${els[i].className} / ${els[j].className} (${Math.round(vy)} px)`);
        if (hx && vy <= -1) out.push(`chevauchement ${els[i].className} / ${els[j].className}`);
      }
      return out;
    });
    collisions.push(...c.map((x) => `${u} : ${x}`));
  }
  check('Espacement : aucun bloc ne touche ou ne chevauche son voisin', collisions.length === 0, collisions.slice(0, 4).join(' | '));
  await browser.close();
  const ok = res.filter(Boolean).length;
  console.log(`${ok}/${res.length} vérifications réussies`);
  process.exit(ok === res.length ? 0 : 1);
})().catch((e) => { console.error('Error', e); process.exit(1); });
