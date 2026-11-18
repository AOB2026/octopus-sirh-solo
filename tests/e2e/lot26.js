// Lot 29 : cycles horaires et accès du robot. Base neuve + application sur le port 3100 (ROBOT_API_KEY défini par le script de lancement).
const { chromium } = require('playwright');
const BASE = 'http://localhost:3100', MDP = 'Octopus!2026', CLE = 'cle-de-test-robot-0123456789abcdef';
const res = [];
const check = (nom, ok, d = '') => { res.push(ok); console.log((ok ? 'OK  ' : 'ÉCHEC ') + nom + (d ? ' — ' + d : '')); };
async function connecter(browser, email) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } }); const page = await ctx.newPage();
  await page.goto(BASE + '/login'); await page.fill('input[name=email]', email); await page.fill('input[name=motDePasse]', MDP);
  await page.click('button[type=submit]'); await page.waitForURL('**/accueil'); return { ctx, page };
}
const main = async (p) => (await p.locator('main').innerText()).replace(/\s+/g, ' ');
const api = async (chemin, { cle = CLE, corps } = {}) => {
  const r = await fetch(BASE + '/api/robot/v1' + chemin, { method: corps ? 'POST' : 'GET', headers: { ...(cle ? { authorization: 'Bearer ' + cle } : {}), 'content-type': 'application/json' }, body: corps ? JSON.stringify(corps) : undefined });
  let j = null; try { j = await r.json(); } catch {}
  return { status: r.status, j };
};
const plus = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

(async () => {
  const browser = await chromium.launch();
  const rh = await connecter(browser, 'm.durand@entreprise.fr'); const p = rh.page;

  // --- API : clé, authentification, référentiel
  check('API sans clé refusée', (await api('/sante', { cle: null })).status === 401);
  check('API avec mauvaise clé refusée', (await api('/sante', { cle: 'x'.repeat(40) })).status === 401);
  check('API : clé reconnue', (await api('/sante')).j?.ok === true);
  check('API : mauvais mot de passe refusé', (await api('/authentification', { corps: { email: 'j.noel@entreprise.fr', motDePasse: 'faux' } })).status === 401);
  const auth = await api('/authentification', { corps: { email: 'm.durand@entreprise.fr', motDePasse: MDP } });
  check('API : authentification RH', auth.j?.ok && auth.j.utilisateur.role === 'RH_ADMIN');
  const ref = await api('/referentiel?utilisateur=' + auth.j.utilisateur.idUtilisateur);
  check('API : référentiel (9 cycles, salariés sans salaire)', ref.j?.cycles.length === 9 && ref.j.collaborateurs.length > 80 && !JSON.stringify(ref.j).includes('salaire'));
  const dateRef = ref.j.dateReference, effet = plus(dateRef, 7);
  const cibles = ref.j.collaborateurs.filter((c) => c.tauxTemps === 1 && c.contrat === 'CDI' && c.cycle === 'STD-35');
  const partiel = ref.j.collaborateurs.find((c) => c.tauxTemps < 1);
  const [A, B, C] = cibles;

  // --- Pages
  await p.goto(BASE + '/cycles');
  let t = await main(p);
  check('Cycles : mon cycle, horaires à venir et tableau de tous les salariés', /Mon cycle/.test(t) && /deux prochaines semaines/.test(t) && /Cycles de tous les salariés/.test(t) && (await p.locator('input[name=ids]').count()) > 80);
  await p.goto(BASE + '/cycles/definitions');
  check('Définitions : 9 cycles fournis', (await p.locator('section.carte').count()) === 9 && /Équipe de nuit/.test(await main(p)));
  await p.fill('input[name=code]', 'LONG-11'); await p.fill('input[name=libelle]', 'Journées trop longues');
  for (let j = 0; j < 4; j++) { await p.fill(`input[name=d_0_${j}]`, '07:00'); await p.fill(`input[name=f_0_${j}]`, '19:00'); await p.fill(`input[name=p_0_${j}]`, '60'); }
  await p.getByRole('button', { name: 'Contrôler et créer le cycle' }).click(); await p.getByText(/durée quotidienne maximale de 10 h/).waitFor();
  check('Cycle illégal refusé (11 h par jour)', true);
  await p.fill('input[name=code]', 'SOIR-28'); await p.fill('input[name=libelle]', 'Soirées 4 jours');
  for (let j = 0; j < 4; j++) { await p.fill(`input[name=d_0_${j}]`, '14:00'); await p.fill(`input[name=f_0_${j}]`, '21:30'); await p.fill(`input[name=p_0_${j}]`, '30'); }
  await p.getByRole('button', { name: 'Contrôler et créer le cycle' }).click(); await p.getByText('Cycle créé').waitFor();
  await p.goto(BASE + '/cycles/definitions');
  check('Cycle valide créé (28 h, alerte travail de nuit)', /Soirées 4 jours/.test(await main(p)) && (await p.locator('section.carte').count()) === 10);

  // --- Saisie directe RH : tout ou rien
  await p.goto(BASE + '/cycles');
  await p.check(`input[name=ids][value="${A.id}"]`); await p.check(`input[name=ids][value="${partiel.id}"]`);
  await p.selectOption('select[name=codeCycle]', 'MATIN-35'); await p.fill('input[name=dateEffet]', effet); await p.fill('input[name=motif]', 'Réorganisation du rayon');
  await p.getByRole('button', { name: 'Attribuer le cycle aux personnes cochées' }).click(); await p.getByText(/Rien n'a été enregistré/).waitFor();
  check('Tout ou rien : un temps partiel incompatible bloque la demande', /avenant/.test(await main(p)));
  await p.uncheck(`input[name=ids][value="${partiel.id}"]`);
  await p.getByRole('button', { name: 'Attribuer le cycle aux personnes cochées' }).click(); await p.getByText(/Cycle MATIN-35 attribué à 1 personne/).waitFor();
  await p.goto(BASE + '/cycles');
  check('Tableau : changement à venir affiché', new RegExp('MATIN-35 le ').test(await p.locator('tr', { has: p.locator(`input[value="${A.id}"]`) }).innerText()));
  await p.goto(BASE + '/collaborateurs/' + A.id + '?onglet=conges');
  t = await main(p);
  check('Fiche : cycle en vigueur et historique', /Cycle horaire/.test(t) && /Réorganisation du rayon/.test(t) && /Cycle initial selon le contrat/.test(t));
  await p.getByRole('button', { name: 'Annuler ce changement' }).click(); await p.getByText('Réorganisation du rayon').waitFor({ state: 'detached' });
  await p.goto(BASE + '/collaborateurs/' + A.id + '?onglet=conges');
  check('Annulation : retour au cycle précédent', !/Réorganisation du rayon/.test(await main(p)));

  // --- Robot : simulation, application, rejeu, refus
  const dem = { reference: 'GRH-TEST-0001', collaborateurs: [B.id], codeCycle: 'APREM-35', dateEffet: effet, motif: 'Demande du responsable' };
  const sim = await api('/cycles/affectations', { corps: { ...dem, simulation: true } });
  check('Robot : contrôle préalable sans écriture', sim.j?.ok === true && sim.j.applique === false);
  const app = await api('/cycles/affectations', { corps: dem });
  check('Robot : changement appliqué', app.j?.applique === true);
  const rej = await api('/cycles/affectations', { corps: dem });
  check('Robot : demande rejouée sans doublon', rej.j?.ok === true && rej.j.dejaTraite === true && rej.j.applique === false);
  const ref2 = await api('/cycles/affectations', { corps: { ...dem, reference: 'GRH-TEST-0002', collaborateurs: [partiel.id] } });
  check('Robot : refus motivé (temps partiel)', ref2.j?.ok === false && /avenant/.test(ref2.j.resultats[0].erreurs[0]));
  const retro = await api('/cycles/affectations', { corps: { ...dem, reference: 'GRH-TEST-0003', collaborateurs: [C.id], dateEffet: plus(dateRef, -90) } });
  check('Robot : rétroactivité de 90 jours refusée', retro.j?.ok === false && /rétroactive/.test(retro.j.resultats[0].erreurs[0]));
  check('Robot : demande illisible refusée', (await fetch(BASE + '/api/robot/v1/cycles/affectations', { method: 'POST', headers: { authorization: 'Bearer ' + CLE }, body: '{' })).status === 400);
  await p.goto(BASE + '/collaborateurs/' + B.id + '?onglet=conges');
  check('Fiche : changement tracé « Robot » avec le numéro de ticket', /Robot · GRH-TEST-0001/.test(await main(p)));
  await p.goto(BASE + '/cycles/robot');
  t = await main(p);
  check('Journal du robot : appliqué, simulation, refusé, déjà traité', /Appliqué/.test(t) && /Contrôle \(simulation\)/.test(t) && /Refusé/.test(t) && /Déjà traité/.test(t) && /GRH-TEST-0001/.test(t));

  // --- Clés : création, usage limité aux droits, révocation
  await p.fill('input[name=nom]', 'Robot de test'); await p.check('input[name=portees][value=lecture]');
  await p.getByRole('button', { name: 'Créer la clé' }).click(); await p.getByText(/Clé créée/).waitFor();
  const cle = (await main(p)).match(/oct_[A-Za-z0-9_-]{30,}/)[0];
  check('Clé créée : utilisable en lecture', (await api('/sante', { cle })).j?.ok === true);
  check('Clé créée : sans droit sur les cycles', (await api('/cycles/affectations', { cle, corps: dem })).status === 401);
  await p.goto(BASE + '/cycles/robot');
  check('Clé jamais réaffichée', !(await main(p)).includes(cle));
  await p.getByRole('button', { name: 'Révoquer' }).click(); await p.getByText('Révoquée', { exact: true }).waitFor();
  check('Clé révoquée : accès coupé', (await api('/sante', { cle })).status === 401);

  // --- Droits
  const col = await connecter(browser, 'j.noel@entreprise.fr');
  await col.page.goto(BASE + '/cycles');
  t = await main(col.page);
  check('Collaborateur : voit son cycle, pas celui des autres', /Mon cycle/.test(t) && !/Cycles de tous/.test(t) && (await col.page.locator('input[name=ids]').count()) === 0);
  await col.page.goto(BASE + '/cycles/definitions');
  check('Collaborateur : définitions inaccessibles', !/Définition des cycles/.test(await col.page.locator('main').innerText().catch(() => '')));
  await col.page.goto(BASE + '/cycles/robot');
  check('Collaborateur : page du robot inaccessible', !/Clés d'accès/.test(await col.page.locator('main').innerText().catch(() => '')));
  const mgr = await connecter(browser, 'a.francois@entreprise.fr');
  await mgr.page.goto(BASE + '/cycles');
  t = await main(mgr.page);
  check('Manager : cycles de son équipe en lecture seule', /Cycles de mon équipe/.test(t) && (await mgr.page.locator('input[name=ids]').count()) === 0 && /Guichet RH/.test(t));
  await browser.close();
  const ok = res.filter(Boolean).length;
  console.log(`${ok}/${res.length} vérifications réussies`);
  process.exit(ok === res.length ? 0 : 1);
})().catch((e) => { console.error('Error', e); process.exit(1); });
