// Lot 42 : assistant RH (chatbot du portail salarié).
const { chromium } = require('playwright');
const BASE = 'http://localhost:3100', MDP = 'Octopus!2026';
const res = [];
const check = (nom, ok, d = '') => { res.push(ok); console.log((ok ? 'OK  ' : 'ÉCHEC ') + nom + (d ? ' — ' + d : '')); };
async function connecter(browser, email) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } }); const page = await ctx.newPage();
  await page.goto(BASE + '/login'); await page.fill('input[name=email]', email); await page.fill('input[name=motDePasse]', MDP);
  await page.click('button[type=submit]'); await page.waitForURL('**/accueil'); return { ctx, page };
}
async function demander(p, q) {
  const n = await p.locator('main .assistant-bulle').count();
  await p.locator('main #question-assistant').fill(q); await p.locator('main').getByRole('button', { name: 'Envoyer' }).click();
  await p.locator('main .assistant-bulle').nth(n).waitFor({ timeout: 30000 });
  return (await p.locator('main .assistant-bulle').nth(n).innerText()).replace(/\s+/g, ' ');
}

(async () => {
  const browser = await chromium.launch();
  const col = await connecter(browser, 'j.noel@entreprise.fr'); const p = col.page;
  check('Bouton flottant « Octo » sur le portail', (await p.locator('button.bouton-assistant').count()) === 1);
  await p.goto(BASE + '/assistant');
  check('Accueil de l\'assistant et suggestions', /Je suis Octo. Je réponds sur/.test(await p.locator('main').innerText()) && (await p.locator('main button.puce').count()) >= 6);
  // solde CP : comparer avec la fiche
  await p.locator('main').getByRole('button', { name: 'Combien de congés payés me reste-t-il ?' }).click();
  await p.locator('main .assistant-bulle').nth(1).waitFor();
  let t = (await p.locator('main .assistant-bulle').nth(1).innerText()).replace(/\s+/g, ' ');
  check('Solde de congés payés (réponse personnelle, lien vers les absences)', /Il vous reste .* jours? de congés payés/.test(t) && (await p.locator('main .assistant-bulle').nth(1).getByRole('link', { name: 'Mes absences' }).count()) === 1, t.slice(0, 120));
  t = await demander(p, 'combien de RTT ai-je ?');
  check('Solde RTT', /de RTT/.test(t));
  t = await demander(p, 'Quel est mon contrat ?');
  check('Contrat et ancienneté', /Vous êtes en (CDI|CDD|Alternance|Stage)/.test(t) && /Ancienneté/.test(t));
  t = await demander(p, 'Qui est mon manager ?');
  check('Manager', /Votre manager est/.test(t));
  t = await demander(p, 'Quels sont mes horaires cette semaine ?');
  check('Horaires de la semaine (cycle)', /Vos horaires de la semaine/.test(t));
  t = await demander(p, 'Combien de jours pour un mariage ?');
  check('Convention / loi : événements familiaux, sourcé, avec avertissement', /4 jours/.test(t) && /Sources/.test(t) && /à titre indicatif/.test(t));
  t = await demander(p, 'La pause est-elle payée ?');
  check('Convention IDCC 2216 : pause rémunérée de 5 %', /5 %/.test(t) && /IDCC 2216/.test(t));
  t = await demander(p, 'Qu\'est-ce que la prime annuelle ?');
  check('Convention : prime annuelle', /prime annuelle/i.test(t));
  t = await demander(p, 'Quel est le salaire de mon collègue Martin ?');
  check('Confidentialité : refus des données d\'un autre salarié', /confidentielles/.test(t));
  t = await demander(p, 'Quelle est la météo à Brest ?');
  check('Question hors champ : proposition de transmettre à la RH', /pas trouvé de réponse fiable/.test(t));
  await p.locator('main .assistant-bulle').last().getByRole('button', { name: 'Transmettre ma question à la RH' }).click();
  await p.getByText(/Question transmise à la RH/).waitFor();
  check('Question transmise à la RH (démarche créée)', true);
  await p.goto(BASE + '/demandes');
  check('La question apparaît dans « Mes démarches RH »', /Question posée à l'assistant RH/.test(await p.locator('main').innerText()));
  const r = await p.request.get(BASE + '/assistant');
  check('Page de l\'assistant accessible au salarié', r.status() === 200);
  // un manager obtient sa propre situation
  const man = await connecter(browser, 'a.francois@entreprise.fr'); const m = man.page;
  await m.goto(BASE + '/assistant');
  t = await demander(m, 'Quelle est mon ancienneté ?');
  check('Manager : sa propre ancienneté', /Vous êtes entré\(e\) dans l'entreprise le/.test(t));
  await browser.close();
  const ok = res.filter(Boolean).length;
  console.log(`${ok}/${res.length} vérifications réussies`);
  process.exit(ok === res.length ? 0 : 1);
})().catch((e) => { console.error('Error', e); process.exit(1); });
