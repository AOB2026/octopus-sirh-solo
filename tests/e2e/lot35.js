// Lot 48 : déclarations de changement de situation (adresse, RIB avec justificatif), validation RH, mise à jour du dossier.
const path = require('path');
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
  await s.goto(BASE + '/demandes');
  // Lot 80 : la déclaration est directement dans la page des démarches RH (la page dédiée reste disponible)
  check('Déclaration directement dans « Démarches RH »', (await s.locator('main h2', { hasText: 'Déclarer un changement de situation' }).count()) === 1 && (await s.getByRole('button', { name: 'Envoyer ma déclaration' }).count()) === 1);
  await s.goto(BASE + '/demandes/declarations');
  check('Page des déclarations', /Déclarer un changement de situation/.test(await s.locator('main h1').innerText()));
  // Adresse
  await s.selectOption('select[name=type]', 'adresse');
  await s.fill('input[name=adresse]', '12 rue des Lilas'); await s.fill('input[name=codePostal]', '92140'); await s.fill('input[name=ville]', 'Clamart'); await s.fill('input[name=dateEffet]', '2026-11-01');
  await s.getByRole('button', { name: 'Envoyer ma déclaration' }).click(); await s.locator('p.succes').waitFor();
  check('Déclaration d\'adresse envoyée', /après validation/.test(await s.locator('p.succes').innerText()));
  // RIB invalide puis valide
  await s.selectOption('select[name=type]', 'rib');
  await s.fill('input[name=iban]', 'FR76 3000 6000 0112 3456 7890 188'); await s.fill('input[name=bic]', 'BNPAFRPP'); await s.fill('input[name=titulaire]', 'Jean Noël');
  await s.locator('input[name=justificatif]').setInputFiles(path.join(__dirname, 'rib-test.pdf'));
  await s.getByRole('button', { name: 'Envoyer ma déclaration' }).click(); await s.locator('p.erreur').waitFor();
  check('IBAN erroné refusé (clé de contrôle)', /IBAN invalide/.test(await s.locator('p.erreur').innerText()));
  await s.fill('input[name=iban]', 'FR76 3000 6000 0112 3456 7890 189');
  await s.getByRole('button', { name: 'Envoyer ma déclaration' }).click(); await s.locator('p.succes').waitFor();
  await s.reload();
  const mes = await s.locator('main').innerText();
  check('Mes déclarations : deux en attente, IBAN masqué', (mes.match(/En attente de validation RH/g) || []).length === 2 && /FR76 \*\*\*\* \*\*\*\* 0189/.test(mes));
  const r = await connexion(browser, 'RH');
  check('RH : compteur Démarches RH', /\d/.test(await r.locator('.lateral a[href="/demandes"]').innerText()));
  await r.goto(BASE + '/demandes/declarations');
  const li = r.locator('li.declaration-rh', { hasText: 'Changement d\'adresse' });
  check('RH : déclaration visible avec le détail', /Clamart/.test(await li.innerText()));
  await li.getByRole('button', { name: 'Valider et appliquer' }).click(); await r.waitForTimeout(1200);
  const rib = r.locator('li.declaration-rh', { hasText: 'RIB' });
  check('RH : IBAN complet et justificatif', /FR7630006000011234567890189/.test(await rib.innerText()) && (await rib.getByRole('link', { name: /justificatif/ }).count()) === 1);
  await rib.getByRole('button', { name: 'Refuser' }).click(); await rib.locator('p.erreur').waitFor();
  check('Refus sans motif bloqué', /motif/.test(await rib.locator('p.erreur').innerText()));
  await rib.locator('input[name=motif]').fill('RIB au nom d\'un tiers'); await rib.getByRole('button', { name: 'Refuser' }).click(); await r.waitForTimeout(1200);
  await r.reload();
  check('File vidée après traitement', /À valider \(0\)/.test(await r.locator('main').innerText()));
  await s.goto(BASE + '/profil');
  check('Profil salarié : nouvelle adresse appliquée', /12 rue des Lilas, 92140 Clamart/.test(await s.locator('main').innerText()));
  await s.goto(BASE + '/demandes/declarations');
  check('Salarié : refus et motif visibles', /Refusée/.test(await s.locator('main').innerText()) && /au nom d'un tiers/.test(await s.locator('main').innerText()));
  await browser.close();
  const ok = res.filter(Boolean).length;
  console.log(`${ok}/${res.length} vérifications réussies`);
  process.exit(ok === res.length ? 0 : 1);
})().catch((e) => { console.error('Error', e); process.exit(1); });
