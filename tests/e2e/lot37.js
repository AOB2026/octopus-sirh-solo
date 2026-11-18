// Lot 50 : prime mobilité (simulation, choix, validation N+1, application en paie, RSE).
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
  await s.locator('.lateral a[href="/mobilite"]').click(); await s.waitForURL('**/mobilite');
  check('Simulateur : six modes comparés', (await s.locator('.mode-mobilite').count()) === 6);
  check('Navigo toutes zones : 45,40 € (50 %)', /45,40\s€/.test(await s.locator('.mode-mobilite', { hasText: 'Transports en commun' }).innerText()));
  await s.fill('input[name=distanceKm]', '20');
  await s.locator('.mode-mobilite', { hasText: 'Voiture' }).click();
  const v = await s.locator('.detail-mobilite').innerText();
  check('Voiture : prime carburant calculée avec le prix du jour', /Prime carburant/.test(v) && /€\/L/.test(await s.locator('.notes-mobilite').innerText()));
  await s.locator('.mode-mobilite').nth(3).click();
  { const dv = await s.locator('.detail-mobilite').innerText(); check('Vélo : prime verte 20 € et forfait mobilités durables', /Prime verte mobilité douce/.test(dv) && /45,00\s€/.test(dv), dv.replace(/\s+/g, ' ').slice(0, 200)); }
  await s.getByRole('button', { name: 'Envoyer mon choix au manager' }).click(); await s.locator('p.succes').waitFor();
  await s.reload();
  check('Choix en attente du manager', /En attente/.test(await s.locator('main').innerText()));
  const m = await connexion(browser, 'Manager');
  await m.goto(BASE + '/mobilite');
  const li = m.locator('li.choix-a-valider', { hasText: 'NOEL' }).or(m.locator('li.choix-a-valider', { hasText: 'Jean' }));
  check('Manager (N+1) : choix de son équipe à valider', (await li.count()) === 1);
  await li.getByRole('button', { name: 'Valider' }).click(); await m.waitForTimeout(1200);
  await s.reload();
  check('Salarié : choix en vigueur avec date d\'effet', /Vélo/.test(await s.locator('#t-mon').locator('..').innerText()) && /depuis le 01\//.test(await s.locator('#t-mon').locator('..').innerText()));
  const r = await connexion(browser, 'RH');
  await r.goto(BASE + '/mobilite');
  check('RH : indicateurs RSE (100 % mobilité douce)', /100 %/.test(await r.locator('#t-rse').locator('..').innerText()));
  await r.getByRole('button', { name: /Actualiser les primes carburant/ }).click(); await r.locator('p.succes').waitFor();
  check('RH : actualisation des primes carburant', /actualisée/.test(await r.locator('p.succes').innerText()));
  await r.goto(BASE + '/paie/dossiers/1008');
  check('Paie : éléments « Mobilité » dans le dossier', /Mobilité : Prime verte/.test(await r.locator('main').innerText()));
  await browser.close();
  const ok = res.filter(Boolean).length;
  console.log(`${ok}/${res.length} vérifications réussies`);
  process.exit(ok === res.length ? 0 : 1);
})().catch((e) => { console.error('Error', e); process.exit(1); });
