// Lots 30-31 : Guichet RH (outil de tickets indépendant) + robot + SIRH, de bout en bout. SIRH sur le port 3100, Guichet sur le port 3200.
const { chromium } = require('playwright');
const SIRH = 'http://localhost:3100', G = 'http://localhost:3200', MDP = 'Octopus!2026', CLE = 'cle-de-test-robot-0123456789abcdef';
const res = [];
const check = (nom, ok, d = '') => { res.push(ok); console.log((ok ? 'OK  ' : 'ÉCHEC ') + nom + (d ? ' — ' + d : '')); };
const main = async (p) => (await p.locator('main').innerText()).replace(/\s+/g, ' ');
async function guichet(browser, email, mdp = MDP) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } }); const page = await ctx.newPage();
  await page.goto(G + '/login'); await page.fill('input[name=email]', email); await page.fill('input[name=motDePasse]', mdp);
  await page.click('button[type=submit]');
  return { ctx, page };
}
const api = async (chemin, corps) => (await fetch(SIRH + '/api/robot/v1' + chemin, { method: corps ? 'POST' : 'GET', headers: { authorization: 'Bearer ' + CLE, 'content-type': 'application/json' }, body: corps ? JSON.stringify(corps) : undefined })).json();
const plus = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
/** Recharge la page jusqu'à ce que le texte attendu apparaisse (le robot travaille en arrière-plan). */
async function attendre(p, re, s = 40) {
  for (let i = 0; i < s; i++) { const t = await main(p); if (re.test(t)) return t; await p.waitForTimeout(1000); await p.reload(); }
  return await main(p);
}
async function demanderCycle(p, ids, code, date, precision) {
  await p.goto(G + '/nouvelle?type=cycle_horaire');
  for (const id of ids) await p.check(`input[name=collaborateurs][value="${id}"]`);
  await p.selectOption('select[name=codeCycle]', code); await p.fill('input[name=dateEffet]', date);
  if (precision) await p.fill('input[name=precision]', precision);
  await p.getByRole('button', { name: 'Envoyer la demande' }).click(); await p.waitForURL(/\/tickets\/GRH-/);
  return decodeURIComponent(p.url().split('/tickets/')[1].split('?')[0]);
}

(async () => {
  const browser = await chromium.launch();
  // Référentiel : équipe du manager et personnes à temps partiel
  const aM = await api('/authentification', { email: 'a.francois@entreprise.fr', motDePasse: MDP });
  const aR = await api('/authentification', { email: 'm.durand@entreprise.fr', motDePasse: MDP });
  const refM = await api('/referentiel?utilisateur=' + aM.utilisateur.idUtilisateur), refR = await api('/referentiel?utilisateur=' + aR.utilisateur.idUtilisateur);
  const equipe = refM.collaborateurs.filter((c) => c.id !== aM.utilisateur.idCollaborateur && c.tauxTemps === 1 && ['CDI', 'CDD'].includes(c.contrat));
  const idsEquipe = new Set(refM.collaborateurs.map((c) => c.id));
  const pleins = refR.collaborateurs.filter((c) => c.tauxTemps === 1 && c.contrat === 'CDI' && c.cycle === 'STD-35' && !idsEquipe.has(c.id)).slice(3); // les trois premiers servent à lot26
  const partiel = refR.collaborateurs.find((c) => c.tauxTemps < 1);
  const effet = plus(refR.dateReference, 14);
  const A = equipe[0];
  check('Préparation : le manager a une équipe', !!A, `${equipe.length} personnes`);

  // --- Connexion par le SIRH
  const faux = await guichet(browser, 'a.francois@entreprise.fr', 'mauvais-mot-de-passe');
  await faux.page.getByText(/incorrect/).waitFor();
  check('Guichet : mauvais mot de passe refusé (vérifié par le SIRH)', true);
  await faux.page.goto(G + '/');
  check('Guichet : pages protégées sans connexion', /\/login/.test(faux.page.url()));
  const mgr = await guichet(browser, 'a.francois@entreprise.fr'); await mgr.page.waitForURL(G + '/');
  check('Guichet : connexion avec les identifiants du SIRH', /Mes demandes/.test(await main(mgr.page)));

  // --- Demande de cycle par le manager : contrôle par le robot
  await mgr.page.goto(G + '/nouvelle');
  check('Manager : peut demander un changement de cycle', /Changement de cycle horaire/.test(await main(mgr.page)) && /Traité par le robot/.test(await main(mgr.page)));
  await mgr.page.goto(G + '/nouvelle?type=cycle_horaire');
  check('Formulaire : seulement son équipe, cycles du SIRH', (await mgr.page.locator('input[name=collaborateurs]').count()) === refM.collaborateurs.length && (await mgr.page.locator('select[name=codeCycle] option').count()) === refM.cycles.length + 1);
  const n1 = await demanderCycle(mgr.page, [A.id], 'MATIN-35', effet, 'inventaire');
  check('Ticket créé et numéroté', /^GRH-\d{4}-0001$/.test(n1), n1);
  let t = await attendre(mgr.page, /À valider par les RH/);
  check('Robot : contrôle conforme, en attente de validation RH', /À valider par les RH/.test(t) && /Aucun obstacle/.test(t) && /Contrôle réussi dans le SIRH/.test(t));
  check('Manager : ne peut pas valider lui-même', (await mgr.page.getByRole('button', { name: /Valider/ }).count()) === 0);
  let fiche = await api('/referentiel?utilisateur=' + aR.utilisateur.idUtilisateur);
  check('SIRH : rien n\'est modifié avant la validation', fiche.collaborateurs.find((c) => c.id === A.id).cycle === A.cycle);

  // --- Validation RH puis exécution par le robot
  const rh = await guichet(browser, 'm.durand@entreprise.fr'); await rh.page.waitForURL(G + '/');
  t = await main(rh.page);
  check('RH : file des demandes avec indicateurs', /File des demandes/.test(t) && /À valider \(1\)/.test(t) && /Temps de saisie évité/.test(t));
  await rh.page.goto(G + '/tickets/' + n1);
  await rh.page.getByRole('button', { name: /Valider : le robot peut exécuter/ }).click();
  t = await attendre(rh.page, /Traité par le robot/);
  check('Robot : changement appliqué, ticket clos', /Traité/.test(t) && /Changement appliqué dans le SIRH/.test(t) && new RegExp(`${A.prenom} ${A.nom} : cycle MATIN-35 enregistré`).test(t));
  const sirh = await browser.newContext({ viewport: { width: 1280, height: 900 } }); const ps = await sirh.newPage();
  await ps.goto(SIRH + '/login'); await ps.fill('input[name=email]', 'm.durand@entreprise.fr'); await ps.fill('input[name=motDePasse]', MDP); await ps.click('button[type=submit]'); await ps.waitForURL('**/accueil');
  await ps.goto(SIRH + '/collaborateurs/' + A.id + '?onglet=conges');
  check('SIRH : fiche mise à jour, origine « Robot » et numéro du ticket', new RegExp(`Robot · ${n1}`).test(await main(ps)) && /inventaire/.test(await main(ps)));
  await ps.goto(SIRH + '/cycles/robot');
  t = await main(ps);
  check('SIRH : journal du robot (contrôle puis application)', new RegExp(n1).test(t) && /Appliqué/.test(t) && /Contrôle \(simulation\)/.test(t));
  await ps.goto(SIRH + '/cycles');
  check('SIRH : lien vers le Guichet', (await ps.getByRole('link', { name: 'Ouvrir le Guichet RH' }).getAttribute('href')) === G);

  // --- Refus motivé, correction, rejet
  const n2 = await demanderCycle(rh.page, [partiel.id], 'MATIN-35', effet);
  t = await attendre(rh.page, /À corriger par le demandeur/);
  check('Robot : anomalie détectée, demande renvoyée avec l\'explication', /À corriger/.test(t) && /avenant/.test(t) && /rien n'a été modifié/.test(t));
  await rh.page.uncheck(`input[name=collaborateurs][value="${partiel.id}"]`); await rh.page.check(`input[name=collaborateurs][value="${pleins[0].id}"]`);
  await rh.page.getByRole('button', { name: 'Corriger et renvoyer' }).click();
  t = await attendre(rh.page, /À valider par les RH/);
  check('Correction : nouveau contrôle conforme', /À valider/.test(t) && new RegExp(pleins[0].nom).test(t));
  await rh.page.locator('form', { has: rh.page.locator('input[name=action][value=rejeter]') }).locator('textarea').fill('Changement finalement abandonné.');
  await rh.page.getByRole('button', { name: 'Rejeter la demande' }).click();
  t = await attendre(rh.page, /Rejeté/);
  check('RH : rejet motivé, le robot n\'exécute rien', /Rejeté/.test(t) && /abandonné/.test(t));
  fiche = await api('/referentiel?utilisateur=' + aR.utilisateur.idUtilisateur);
  check('SIRH : la personne rejetée garde son cycle', fiche.collaborateurs.find((c) => c.id === pleins[0].id).cycle === 'STD-35');

  // --- Mode automatique
  await rh.page.goto(G + '/robot');
  await rh.page.selectOption('select[name=modeCycle]', 'automatique'); await rh.page.getByRole('button', { name: 'Enregistrer les réglages' }).click(); await rh.page.getByText('Réglages enregistrés').waitFor();
  const n3 = await demanderCycle(rh.page, [pleins[1].id, pleins[2].id], 'ALTERNE-2S', effet);
  t = await attendre(rh.page, /Traité par le robot/);
  check('Mode automatique : exécution sans validation, 2 personnes', /Mode automatique/.test(t) && /pour 2 personnes/.test(t));
  fiche = await api('/referentiel?utilisateur=' + aR.utilisateur.idUtilisateur);
  // (le cycle en vigueur ne change qu'à la date d'effet : on vérifie par un rejeu que le SIRH connaît la référence)
  const rejeu = await api('/cycles/affectations', { reference: n3, collaborateurs: [pleins[1].id, pleins[2].id], codeCycle: 'ALTERNE-2S', dateEffet: effet, motif: 'x' });
  check('SIRH : la référence du ticket est connue, un rejeu ne crée pas de doublon', rejeu.dejaTraite === true);

  // --- Pause du robot
  await rh.page.goto(G + '/robot');
  await rh.page.uncheck('input[name=robotActif]'); await rh.page.getByRole('button', { name: 'Enregistrer les réglages' }).click(); await rh.page.getByText('Réglages enregistrés').waitFor();
  const n4 = await demanderCycle(rh.page, [pleins[3].id], 'APREM-35', effet);
  await rh.page.waitForTimeout(4000); await rh.page.reload();
  check('Robot en pause : la demande attend', /Nouveau/.test(await main(rh.page)) && !/Compte rendu du robot/.test(await main(rh.page)));
  await rh.page.goto(G + '/robot');
  await rh.page.getByRole('button', { name: 'Lancer un passage maintenant' }).click(); await rh.page.getByText(/en pause/).first().waitFor();
  await rh.page.check('input[name=robotActif]'); await rh.page.selectOption('select[name=modeCycle]', 'supervise'); await rh.page.getByRole('button', { name: 'Enregistrer les réglages' }).click(); await rh.page.getByText('Réglages enregistrés').waitFor();
  await rh.page.getByRole('button', { name: 'Lancer un passage maintenant' }).click(); await rh.page.getByText(/Passage terminé/).waitFor({ timeout: 60000 });
  await rh.page.goto(G + '/tickets/' + n4);
  check('Robot remis en service : passage manuel, demande contrôlée', /À valider par les RH/.test(await attendre(rh.page, /À valider par les RH/)));
  await rh.page.goto(G + '/robot');
  t = await main(rh.page);
  check('Page Robot : état, indicateurs et journal des passages', /En service/.test(t) && /SIRH joignable/.test(t) && /Journal des passages/.test(t) && /Part automatisée/.test(t));

  // --- Demande RH classique
  const col = await guichet(browser, 'j.noel@entreprise.fr'); await col.page.waitForURL(G + '/');
  await col.page.goto(G + '/nouvelle');
  check('Collaborateur : pas de demande de cycle horaire', !/Changement de cycle horaire/.test(await main(col.page)) && /Question sur la paie/.test(await main(col.page)));
  await col.page.goto(G + '/nouvelle?type=cycle_horaire');
  check('Collaborateur : formulaire de cycle inaccessible', (await col.page.locator('input[name=collaborateurs]').count()) === 0);
  await col.page.goto(G + '/nouvelle?type=question_paie');
  await col.page.fill('input[name=titre]', 'Prime de novembre'); await col.page.fill('textarea[name=description]', 'Je ne retrouve pas ma prime sur le bulletin.');
  await col.page.getByRole('button', { name: 'Envoyer la demande' }).click(); await col.page.waitForURL(/\/tickets\/GRH-/);
  const n5 = col.page.url().split('/tickets/')[1].split('?')[0];
  await rh.page.goto(G + '/tickets/' + n5);
  await rh.page.getByRole('button', { name: 'Prendre en charge' }).click(); await rh.page.getByText('En cours de traitement').waitFor();
  await rh.page.locator('form', { has: rh.page.locator('input[name=action][value=clore]') }).locator('textarea').fill('La prime sera versée sur le bulletin de décembre.');
  await rh.page.getByRole('button', { name: 'Répondre et clore' }).click(); await attendre(rh.page, /Traité/);
  await col.page.reload();
  check('Demande classique : prise en charge, réponse visible par le demandeur', /Traité/.test(await main(col.page)) && /bulletin de décembre/.test(await main(col.page)));

  // --- Cloisonnement
  const r404 = await col.page.goto(G + '/tickets/' + n1);
  check('Collaborateur : la demande d\'un autre est introuvable', r404.status() === 404);
  await col.page.goto(G + '/robot');
  check('Collaborateur : page Robot inaccessible', !/Journal des passages/.test(await main(col.page)));
  await col.page.goto(G + '/?vue=toutes');
  check('Collaborateur : ne voit que ses demandes', (await col.page.locator('tbody tr').count()) === 1);
  check('Points d\'entrée du robot protégés par la clé', (await fetch(G + '/api/robot/taches')).status === 401 && (await fetch(G + '/api/robot/rapports', { method: 'POST', body: '{}' })).status === 401);
  await browser.close();
  const ok = res.filter(Boolean).length;
  console.log(`${ok}/${res.length} vérifications réussies`);
  process.exit(ok === res.length ? 0 : 1);
})().catch((e) => { console.error('Error', e); process.exit(1); });
