// Lot 74 : bulletin de paie au format clarifié, bulletin expliqué (page « Comprendre mon bulletin »),
// coffre-fort ouvert en accès direct depuis le portail. À lancer après lot23 (période complète validée).
const { chromium } = require('playwright');
const { PDFDocument } = require('pdf-lib');
const BASE = 'http://localhost:3100';
const res = [];
const check = (nom, ok, d = '') => { res.push(ok); console.log((ok ? 'OK  ' : 'ÉCHEC ') + nom + (d ? ' — ' + d : '')); };
async function connexion(browser, profil) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } }); const p = await ctx.newPage();
  await p.goto(BASE + '/login'); await p.locator('.raccourcis-demo button', { hasText: profil }).click(); await p.waitForURL('**/accueil'); return p;
}
const pages = async (buf) => (await PDFDocument.load(buf)).getPageCount();

(async () => {
  const browser = await chromium.launch();
  // Salarié (Jean Noël) : lien direct depuis son dossier, coffre ouvert sans ressaisir d'identifiant
  const s = await connexion(browser, 'Salarié');
  await s.goto(BASE + '/collaborateurs/1008');
  check('Dossier personnel : lien direct vers le coffre-fort', (await s.locator('main a[href="/coffre/acces-direct"]').count()) === 1);
  await s.goto(BASE + '/coffre/acces-direct'); await s.waitForURL('**/coffre');
  await s.locator('h1', { hasText: 'Mes documents' }).waitFor();
  check('Coffre ouvert en accès direct depuis le portail (sans saisie)', /\/coffre$/.test(s.url()) && /document\(s\)/.test(await s.locator('main').innerText()));
  const anon = await browser.newContext();
  const r0 = await anon.request.get(BASE + '/coffre/acces-direct', { maxRedirects: 0 });
  check('Accès direct impossible sans session SIRH', r0.status() >= 300 && r0.status() < 400 && /login/.test(r0.headers()['location'] || ''));

  // Manager (Adrien François, payé en août 2026) : bulletin expliqué depuis le dossier et dans le coffre
  const m = await connexion(browser, 'Manager');
  await m.goto(BASE + '/collaborateurs/1002?onglet=remuneration');
  const lienExp = m.locator('main a', { hasText: 'Version expliquée' }).first();
  check('Rémunération : lien « Version expliquée » par bulletin', (await lienExp.count()) === 1);
  const hrefExp = await lienExp.getAttribute('href');
  const rep = await m.request.get(BASE + hrefExp); const buf = await rep.body();
  const nExp = rep.status() === 200 ? await pages(buf) : 0;
  check('Bulletin expliqué téléchargeable (bulletin + page explicative)', rep.status() === 200 && buf.subarray(0, 4).toString() === '%PDF' && nExp >= 2, `${nExp} pages`);
  const hrefPdf = await m.locator('main a', { hasText: 'Télécharger le PDF' }).first().getAttribute('href');
  const nB = await pages(await (await m.request.get(BASE + hrefPdf)).body());
  check('Bulletin officiel : une page de moins que la version expliquée', nB === nExp - 1, `${nB} / ${nExp}`);
  check('Un autre salarié ne peut pas lire la version expliquée', (await s.request.get(BASE + hrefExp)).status() === 404);
  await m.goto(BASE + '/coffre/acces-direct'); await m.waitForURL('**/coffre');
  await m.locator('h1', { hasText: 'Mes documents' }).waitFor();
  check('Coffre : bulletins et bulletins expliqués', /Bulletins de paie/.test(await m.locator('main').innerText()) && (await m.locator('main .badge', { hasText: 'avec explications' }).count()) >= 1);
  const hrefC = await m.locator('main li', { hasText: 'Bulletin expliqué' }).first().locator('a').getAttribute('href');
  const repC = await m.request.get(BASE + hrefC);
  check('Bulletin expliqué téléchargé depuis le coffre', repC.status() === 200 && (await pages(await repC.body())) >= 2);
  const n1 = await m.locator('main li', { hasText: 'Bulletin expliqué' }).count();
  await m.goto(BASE + '/coffre/acces-direct'); await m.waitForURL('**/coffre');
  const n2 = await m.locator('main li', { hasText: 'Bulletin expliqué' }).count();
  check('Second accès : pas de doublon', n1 >= 1 && n2 === n1, `${n1} puis ${n2}`);

  const r = await connexion(browser, 'RH');
  await r.goto(BASE + '/coffre-fort');
  check('Portail : rubrique « Accès direct » pour le profil RH de démonstration', /Accès direct/.test(await r.locator('main').innerText()));
  await r.goto(BASE + '/coffre/acces-direct'); await r.waitForURL('**/coffre');
  check('Profil RH : coffre ouvert directement', /Mes documents/.test(await r.locator('h1').innerText()));
  await r.goto(BASE + '/journal');
  check('Journal : accès direct tracé', /accès direct/.test(await r.locator('main').innerText()));

  await browser.close();
  const ok = res.filter(Boolean).length; console.log(`${ok}/${res.length} vérifications réussies`); process.exit(ok === res.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
