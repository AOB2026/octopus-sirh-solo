// Outil : télécharge un échantillon de PDF générés (contrôle visuel du logo et de la mise en page).
const { chromium } = require('playwright'); const fs = require('fs');
const S = 'http://localhost:3100', D = process.env.SORTIE || '/tmp/pdfs/';
(async () => {
  fs.mkdirSync(D, { recursive: true });
  const b = await chromium.launch(); const p = await (await b.newContext()).newPage();
  await p.goto(S + '/login'); await p.fill('input[name=email]', 'm.durand@entreprise.fr'); await p.fill('input[name=motDePasse]', 'Octopus!2026'); await p.click('form button[type=submit]'); await p.waitForURL('**/accueil');
  const docs = await p.evaluate(async () => []);
  const urls = { effectifs: '/api/effectifs/pdf', organigramme: '/api/organigramme', reglement: '/api/reglement-interieur', charte: '/api/rgpd/charte', contrat: '/api/entree/contrats/1/pdf', bilan: '/api/formation/bilan', onboarding: '/api/recrutement/onboarding/1', entretien: '/api/performance/entretien/1', export: '/api/export/collaborateurs', visites: '/api/visites/export' };
  for (let i = 1; i <= 12; i++) urls['doc' + i] = '/api/documents/' + i;
  for (const [n, u] of Object.entries(urls)) { const r = await p.request.get(S + u); const ct = r.headers()['content-type'] || ''; if (r.ok() && ct.includes('pdf')) { fs.writeFileSync(D + n + '.pdf', await r.body()); console.log('ok', n); } else console.log('--', n, r.status(), ct); }
  await b.close();
})();
