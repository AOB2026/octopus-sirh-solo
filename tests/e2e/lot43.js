// Lot 57 : gestionnaire de rendez-vous (proposition, choix type Doctolib, validation, calendrier, modifier, reporter, supprimer).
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
  const m = await connexion(browser, 'Manager');
  await m.locator('.lateral a[href="/rendez-vous"]').click(); await m.waitForURL('**/rendez-vous');
  await m.getByRole('link', { name: 'Proposer un rendez-vous' }).click(); await m.waitForURL('**/rendez-vous/nouveau');
  const nSug = await m.locator('input[name=creneau]').count();
  check('Créneaux libres proposés d\'après le calendrier', nSug >= 6, String(nSug));
  await m.fill('input[name=titre]', 'Point d\'étape e2e'); await m.selectOption('select[name=modalite]', 'visio');
  await m.locator('label.case', { hasText: 'NOEL' }).locator('input[name=participants]').check();
  const invite = (await m.locator('label.case', { hasText: 'NOEL' }).innerText()).trim();
  await m.locator('label.case:not(:has-text("NOEL"))').locator('input[name=participants]').first().check();
  for (let i = 0; i < 3; i++) await m.locator('input[name=creneau]').nth(i).check();
  await m.getByRole('button', { name: 'Envoyer la proposition' }).click(); await m.waitForURL(/\/rendez-vous\/\d+$/);
  const url = m.url();
  check('Rendez-vous créé avec lien de visio Jitsi', /meet\.jit\.si\/Octopus-/.test(await m.locator('.lien-visio').innerText()));
  // Le collaborateur répond (on prend le premier invité : il faut son profil -> on passe par la RH ? on utilise le salarié de démonstration s'il fait partie des invités)
  const s = await connexion(browser, 'Salarié');
  const nomSal = (await s.locator('.profil-court strong').innerText()).trim();
  const salInvite = invite.toLowerCase().includes(nomSal.split(' ')[0].toLowerCase()) || (await m.locator('table tbody').innerText()).toLowerCase().includes(nomSal.split(' ').pop().toLowerCase());
  check('Le salarié de démonstration est invité', salInvite, `${invite} / ${nomSal}`);
  await s.goto(BASE + '/rendez-vous');
  check('Salarié : proposition « À répondre »', /Point d'étape e2e/.test(await s.locator('main').innerText()) && /À répondre \(1\)/.test(await s.locator('main').innerText()));
  await s.goto(BASE + '/calendrier');
  check('Salarié : proposition visible dans le calendrier', /À choisir · Point d'étape e2e|Point d'étape e2e/.test(await s.locator('main').innerText()));
  await s.goto(url);
  check('Lien visio inactif avant confirmation', /une fois le rendez-vous confirmé/.test(await s.locator('.lien-visio').innerText()));
  await s.locator('.pastille-creneau input[type=radio]').first().check();
  await s.getByRole('button', { name: 'Envoyer ma réponse' }).click(); await s.locator('p.succes').waitFor();
  check('Créneau choisi', /Créneau choisi/.test(await s.locator('p.succes').innerText()));
  await m.reload();
  await m.getByRole('button', { name: /Valider les créneaux choisis/ }).click(); await m.waitForFunction(() => /Confirmé|Validé/.test(document.body.innerText));
  await s.reload();
  check('Salarié : rendez-vous confirmé et lien « Rejoindre la visio »', /Confirmé/.test(await s.locator('main').innerText()) && (await s.getByRole('link', { name: /Rejoindre la visio/ }).count()) === 1);
  const jour = await s.evaluate(() => { const t = document.querySelector('.etat-signature strong')?.textContent || ''; return t; });
  await s.goto(BASE + '/rendez-vous');
  // calendrier du mois du rendez-vous
  const lienCal = await s.locator('a', { hasText: 'Point d\'étape e2e' }).first().getAttribute('href');
  await s.goto(BASE + '/calendrier'); let cal = await s.locator('main').innerText();
  if (!/Point d'étape e2e/.test(cal)) { await s.getByRole('link', { name: 'Mois suivant' }).click(); await s.waitForLoadState(); cal = await s.locator('main').innerText(); }
  check('Rendez-vous confirmé inséré dans le calendrier du salarié', /Point d'étape e2e/.test(cal), jour);
  // Modifier
  await m.goto(url);
  await m.locator('summary', { hasText: 'Modifier le rendez-vous' }).click();
  await m.locator('details', { hasText: 'Modifier le rendez-vous' }).locator('select[name=modalite]').selectOption('sur_place');
  await m.locator('details', { hasText: 'Modifier le rendez-vous' }).locator('input[name=lieu]').fill('Salle de réunion 3');
  await m.getByRole('button', { name: 'Enregistrer et prévenir les participants' }).click(); await m.locator('details', { hasText: 'Modifier le rendez-vous' }).locator('p.succes').waitFor();
  await s.goto(BASE + '/notifications');
  check('Notification de modification', /Rendez-vous modifié/.test(await s.locator('main').innerText()));
  // Reporter
  await m.reload(); await m.locator('summary', { hasText: 'Reporter' }).click();
  const rep = m.locator('details', { hasText: 'Reporter' });
  await rep.locator('input[name=creneau]').nth(4).check(); await rep.locator('input[name=creneau]').nth(5).check();
  await rep.getByRole('button', { name: 'Reporter et prévenir les participants' }).click(); await rep.locator('p.succes').waitFor();
  await s.goto(url);
  check('Report : le salarié doit choisir à nouveau', (await s.getByRole('button', { name: 'Envoyer ma réponse' }).count()) === 1);
  // Supprimer
  await m.reload(); await m.locator('summary', { hasText: 'Supprimer le rendez-vous' }).click();
  const sup = m.locator('details', { hasText: 'Supprimer le rendez-vous' });
  await sup.locator('input[name=motif]').fill('Point reporté au mois prochain'); await sup.getByRole('button', { name: /Supprimer et prévenir/ }).click();
  await m.waitForFunction(() => /a été annulé/.test(document.body.innerText));
  await s.goto(BASE + '/notifications');
  check('Suppression notifiée avec le motif', /Rendez-vous annulé/.test(await s.locator('main').innerText()) && /reporté au mois prochain/.test(await s.locator('main').innerText()));
  await browser.close();
  const ok = res.filter(Boolean).length;
  console.log(`${ok}/${res.length} vérifications réussies`);
  process.exit(ok === res.length ? 0 : 1);
})().catch((e) => { console.error('Error', e); process.exit(1); });
