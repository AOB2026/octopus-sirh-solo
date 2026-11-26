// Lot 78 : IA Talents (profils internes depuis la fiche de poste, exports PDF / Excel, formations, diffusion simulée).
const { chromium } = require('playwright');
const BASE = 'http://localhost:3100';
const res = [];
const check = (nom, ok, d = '') => { res.push(ok); console.log((ok ? 'OK  ' : 'ÉCHEC ') + nom + (d ? ' — ' + d : '')); };
async function connexion(browser, profil) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } }); const p = await ctx.newPage();
  await p.goto(BASE + '/login'); await p.locator('.raccourcis-demo button', { hasText: profil }).click(); await p.waitForURL('**/accueil'); return p;
}
const main = (p) => p.locator('main').innerText();

(async () => {
  const browser = await chromium.launch();
  const r = await connexion(browser, 'RH');
  // Offre créée pour le test (publiable) : reliée automatiquement à une position
  await r.goto(BASE + '/recrutement/offres/nouvelle');
  await r.fill('input[name=intitule]', 'Chargé de recrutement e2e'); await r.selectOption('select[name=codeService]', 'RH');
  await r.selectOption('select[name=idManager]', { index: 1 });
  await r.fill('textarea[name=description]', 'Piloter les recrutements et la marque employeur.'); await r.fill('input[name=competences]', 'Recrutement | Communication | GPEC');
  await r.getByRole('button', { name: "Créer l'offre (brouillon)" }).click(); await r.waitForURL(/\/recrutement\/offres\/\d+$/);
  const idOffre = r.url().split('/').pop();
  check('Offre reliée automatiquement à une position', /Position POS-/.test(await main(r)));
  await r.getByRole('link', { name: /IA Talents/ }).click(); await r.waitForURL(/\/talents$/);
  const t = await main(r);
  check('Fiche de poste analysée, compétences recherchées', /Recrutement/.test(t) && /Communication/.test(t) && /GPEC/.test(t));
  check('Profils internes classés et expliqués', (await r.locator('table.tableur tbody tr').count()) > 20 && /Compétences : \d\/\d/.test(t));
  const premier = await r.locator('table.tableur tbody tr').first().innerText();
  check('Meilleur profil : détient les compétences', /Recrutement|GPEC|Communication/.test(premier), premier.slice(0, 120));
  await r.selectOption('select[name=service]', 'RH'); await r.check('input[name=positif]').catch(() => {});
  await r.uncheck('input[name=positif]'); await r.fill('input[name=min]', '30');
  await r.getByRole('button', { name: 'Rechercher' }).click(); await r.waitForURL(/min=30/);
  const scores = (await r.locator('table.tableur tbody tr td:nth-child(4)').allInnerTexts()).map((x) => Number(x.trim()));
  check('Critères : service et score minimum', scores.length > 0 && scores.every((x) => x >= 30) && (await r.locator('table.tableur tbody tr td:nth-child(3)').allInnerTexts()).every((x) => /RH/.test(x)));
  const pdf = await r.request.get(BASE + await r.getByRole('link', { name: 'Exporter en PDF' }).getAttribute('href'));
  check('Export PDF', pdf.status() === 200 && (await pdf.body()).subarray(0, 4).toString() === '%PDF');
  const xl = await r.request.get(BASE + await r.getByRole('link', { name: 'Exporter en Excel' }).getAttribute('href'));
  check('Export Excel', xl.status() === 200 && /spreadsheetml/.test(xl.headers()['content-type']));
  // Diffusion : refusée tant que l'offre n'est pas publiée
  const indeed = r.locator('section.carte', { has: r.locator('h3', { hasText: 'Indeed' }) });
  await indeed.getByRole('button', { name: 'Publier sur Indeed' }).click(); await indeed.locator('p.erreur').waitFor();
  check('Diffusion refusée avant publication', /Publiez d'abord/.test(await indeed.locator('p.erreur').innerText()));
  await r.goto(`${BASE}/recrutement/offres/${idOffre}`);
  await r.getByRole('button', { name: /Publier/ }).first().click(); await r.waitForTimeout(1500);
  await r.goto(`${BASE}/recrutement/offres/${idOffre}/talents`);
  const li = r.locator('section.carte', { has: r.locator('h3', { hasText: 'LinkedIn' }) });
  await li.getByRole('button', { name: 'Publier sur LinkedIn' }).click(); await li.locator('p.succes').first().waitFor();
  check('Diffusion simulée sur LinkedIn avec référence', /LINKEDIN-SIMU-/.test(await li.innerText()));
  check('Aperçu au format de l\'API', /employmentStatus/.test(await li.locator('details pre').textContent()));
  // Offre sans profil suffisant : formations proposées
  await r.goto(BASE + '/recrutement/offres/nouvelle');
  await r.fill('input[name=intitule]', 'Expert cybersécurité e2e'); await r.selectOption('select[name=codeService]', 'RH');
  await r.fill('input[name=competences]', 'Cybersécurité | Pentest | ISO 27001 | Cryptographie');
  await r.getByRole('button', { name: "Créer l'offre (brouillon)" }).click(); await r.waitForURL(/\/recrutement\/offres\/\d+$/);
  await r.goto(r.url() + '/talents');
  check('Aucune ressource interne : formations proposées', /Pas de ressource interne suffisante/.test(await main(r)) && (await r.locator('section.alerte-bloc tbody tr').count()) >= 3);

  const c = await connexion(browser, 'Salarié');
  await c.goto(`${BASE}/recrutement/offres/${idOffre}/talents`);
  check('Salarié : IA Talents inaccessible', !/IA Talents ·/.test(await c.locator('body').innerText()));
  check('Salarié : export refusé', (await c.request.get(`${BASE}/api/recrutement/offres/${idOffre}/talents?format=xlsx`)).status() === 403);
  await browser.close();
  const ok = res.filter(Boolean).length; console.log(`${ok}/${res.length} vérifications réussies`); process.exit(ok === res.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
