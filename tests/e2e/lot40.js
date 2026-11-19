// Lot 53 : application mobile installable par QR code ; menu « Services ».
const { chromium } = require('playwright');
const BASE = 'http://localhost:3100';
const res = [];
const check = (nom, ok, d = '') => { res.push(ok); console.log((ok ? 'OK  ' : 'ÉCHEC ') + nom + (d ? ' — ' + d : '')); };
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } }); const p = await ctx.newPage();
  await p.goto(BASE + '/login');
  await p.locator('.qr-login summary').click();
  check('Connexion : QR code d\'installation', (await p.locator('.qr-login .qr-code svg').count()) === 1);
  const man = await ctx.request.get(BASE + '/manifest.webmanifest');
  check('Manifeste PWA (standalone, icônes)', man.status() === 200 && (await man.json()).display === 'standalone');
  await p.locator('.raccourcis-demo button', { hasText: 'Salarié' }).click(); await p.waitForURL('**/accueil');
  check('Menu : catégorie « Services »', /Services/i.test(await p.locator('.lateral nav').innerText()) && (await p.locator('#groupe-services a').count()) === 8);
  await p.locator('#groupe-services a[href="/application"]').click(); await p.waitForURL('**/application');
  check('Page application : 2 QR codes (portail et coffre-fort)', (await p.locator('main .qr-code svg').count()) === 2);
  check('Lien du QR code vers la connexion', /localhost:3100\/login/.test(await p.locator('main').innerText()));
  check('Consignes iPhone et Android', /Safari/.test(await p.locator('main').innerText()) && /Android/.test(await p.locator('main').innerText()));
  await browser.close();
  const ok = res.filter(Boolean).length;
  console.log(`${ok}/${res.length} vérifications réussies`);
  process.exit(ok === res.length ? 0 : 1);
})().catch((e) => { console.error('Error', e); process.exit(1); });
