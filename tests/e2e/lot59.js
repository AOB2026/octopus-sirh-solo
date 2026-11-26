// Lot 76 : badgeuse virtuelle (temps réel), bouton « Valider la GTA et l'envoyer en paie ».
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
  const s = await connexion(browser, 'Salarié');
  const w = s.locator('section.badgeuse');
  await w.locator('.badgeuse-bouton').waitFor();
  check('Accueil : badgeuse virtuelle affichée', /Badgeuse virtuelle/.test(await w.innerText()));
  const h1 = await w.locator('.badgeuse-horloge').innerText(); await s.waitForTimeout(1500);
  check('Horloge en direct', (await w.locator('.badgeuse-horloge').innerText()) !== h1);
  const avant = await (await s.request.get(BASE + '/api/gta/badgeuse')).json();
  const libelle = await w.locator('.badgeuse-bouton').innerText();
  await w.locator('.badgeuse-bouton').click(); await w.locator('p.succes').waitFor();
  check('Badgeage enregistré', /enregistrée à \d\d:\d\d/.test(await w.locator('p.succes').innerText()), libelle);
  check('Bouton inversé après le badgeage', (await w.locator('.badgeuse-bouton').innerText()) !== libelle);
  const apres = await (await s.request.get(BASE + '/api/gta/badgeuse')).json();
  check('API : un badgeage de plus, origine virtuelle', apres.badges.length === avant.badges.length + 1 && apres.badges.at(-1).origine === 'virtuel');
  await w.locator('.badgeuse-bouton').click(); await w.locator('p.erreur, p.succes').first().waitFor();
  check('Double clic dans la même minute refusé (ou badgeage suivant accepté)', /cette minute|enregistrée/.test(await w.locator('p.erreur, p.succes').first().innerText()));
  const s2 = await (await browser.newContext()).newPage();
  await s2.goto(BASE + '/login'); await s2.locator('.raccourcis-demo button', { hasText: 'Salarié' }).click(); await s2.waitForURL('**/accueil');
  await s2.locator('section.badgeuse .badgeuse-liste').waitFor();
  check('Autre appareil : même état du jour', (await s2.locator('section.badgeuse .badgeuse-liste li').count()) === (await (await s.request.get(BASE + '/api/gta/badgeuse')).json()).badges.length);
  const anon = await browser.newContext();
  check('API refusée sans connexion', (await anon.request.post(BASE + '/api/gta/badgeuse')).status() === 401);
  await s.goto(BASE + '/gta/journee');
  check('Ma journée : badgeuse affichée', (await s.locator('section.badgeuse').count()) === 1);

  const r = await connexion(browser, 'RH');
  await r.goto(BASE + '/gta/periodes?mois=2026-09');
  const bouton = r.getByRole('button', { name: /Valider la GTA de septembre 2026 et l'envoyer en paie/ });
  check('GTA : bouton « Valider la GTA et l\'envoyer en paie »', (await bouton.count()) === 1);
  await bouton.click(); await r.locator('.gta-vers-paie p.succes, .gta-vers-paie p.erreur').first().waitFor({ timeout: 120000 });
  const msg = await r.locator('.gta-vers-paie p.succes, .gta-vers-paie p.erreur').first().innerText();
  check('Résultat explicite (envoyé en paie, ou corrections à faire)', /envoyée en paie|corrigez|non validées|anomalie|déjà validée|simplifié/.test(msg), msg.slice(0, 160));
  await r.goto(BASE + '/journal');
  check('Journal : badgeage virtuel tracé', /badgeuse virtuelle/.test(await r.locator('main').innerText()));

  await browser.close();
  const ok = res.filter(Boolean).length; console.log(`${ok}/${res.length} vérifications réussies`); process.exit(ok === res.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
