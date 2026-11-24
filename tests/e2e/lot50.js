// Lot 64 : interface entièrement en anglais (britannique) quand la langue choisie est l'anglais.
const { chromium } = require('playwright');
const BASE = 'http://localhost:3100';
const res = [];
const check = (nom, ok, d = '') => { res.push(ok); console.log((ok ? 'OK  ' : 'ÉCHEC ') + nom + (d ? ' — ' + d : '')); };
const FR = /\b(les|des|du|aucun|aucune|votre|vos|avec|pour|dans|sur la|à valider|salarié|période|congés)\b/i;
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } }); const p = await ctx.newPage();
  await p.goto(BASE + '/login'); await p.locator('.raccourcis-demo button', { hasText: 'RH' }).click(); await p.waitForURL('**/accueil');
  await p.goto(BASE + '/compte'); await p.selectOption('select[name=langue]', 'en'); await p.getByRole('button', { name: /Enregistrer mes paramètres|Save my settings/ }).click(); await p.locator('p.succes').waitFor();
  const page = async (u) => { await p.goto(BASE + u); await p.waitForFunction(() => document.documentElement.lang === 'en'); await p.waitForTimeout(500); return p.locator('main').innerText(); };
  const attendus = {
    '/reporting/nouveau': ['Create a new report', 'Report columns', 'Preview', 'Export to Excel'],
    '/entree?vue=creer': ['Do you want to create a new job code?', 'Pay grid code', 'Main purpose'],
    '/equipe': ['Sent on', 'Supporting document', 'Sort by'],
    '/rgpd': ['Personal data protection'],
    '/cycles': ['All employees\' schedules', 'Change the schedule of the selected people'],
    '/sorties': ['Leavers and departures', 'Upcoming departures'],
    '/alertes': ['Alerts'],
    '/pilotage': ['Management dashboard', 'Export to PowerPoint'],
  };
  for (const [u, mots] of Object.entries(attendus)) {
    const t = await page(u);
    const manque = mots.filter((m) => !t.includes(m));
    check(`${u} en anglais`, manque.length === 0, manque.join(' | '));
  }
  // Part de lignes encore en français (hors données saisies) sur quelques écrans
  for (const u of ['/reporting', '/rendez-vous/nouveau', '/gta/periodes', '/reglement-interieur']) {
    const lignes = (await page(u)).split('\n').map((x) => x.trim()).filter((x) => x.length > 12);
    const fr = lignes.filter((x) => FR.test(x));
    check(`${u} : moins de 5 % de lignes en français`, fr.length / Math.max(1, lignes.length) < 0.05, `${fr.length}/${lignes.length} ${fr.slice(0, 2).join(' | ')}`);
  }
  await p.goto(BASE + '/compte'); await p.selectOption('select[name=langue]', 'fr'); await p.getByRole('button', { name: /Save my settings|Enregistrer/ }).click(); await p.locator('p.succes').waitFor();
  await browser.close();
  const ok = res.filter(Boolean).length;
  console.log(`${ok}/${res.length} vérifications réussies`);
  process.exit(ok === res.length ? 0 : 1);
})().catch((e) => { console.error('Error', e); process.exit(1); });
