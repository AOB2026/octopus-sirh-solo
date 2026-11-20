// Outil (non exécuté dans la campagne) : liste les textes restés en français quand la langue est l'anglais.
const { chromium } = require('playwright');
const fs = require('fs');
const BASE = 'http://localhost:3100';
const PAGES = {
  RH: ['/accueil', '/collaborateurs', '/collaborateurs/1004', '/collaborateurs/1004?onglet=carriere', '/collaborateurs/1004?onglet=perso', '/collaborateurs/1004?onglet=documents', '/collaborateurs/1004?onglet=competences', '/collaborateurs/1004?onglet=performance', '/pilotage', '/effectifs', '/calendrier', '/organigramme', '/documents', '/documents/generer', '/journal', '/performance', '/demandes', '/sorties', '/competences', '/paie', '/paie/dossiers', '/paie/dossiers/1004', '/paie/retenues', '/paie/reglementaire', '/paie/simulateur', '/paie/solde/1004', '/cycles', '/cycles/definitions', '/cycles/robot', '/paie/regles', '/paie/minima', '/paie/anomalies', '/paie/datalab', '/gta', '/gta/journee', '/gta/saisie-masse', '/gta/periodes', '/gta/compteurs', '/assistant', '/profil', '/compte', '/actualites', '/ce', '/bien-etre', '/bien-etre/signalements', '/reglement-interieur', '/demandes/declarations', '/mobilite', '/entree', '/entree?vue=contrats', '/entree?vue=pourvoir', '/entree?vue=creer', '/entree/postes/1', '/coffre-fort', '/application', '/rgpd', '/rendez-vous', '/rendez-vous/nouveau', '/reporting', '/reporting/nouveau?apercu=1&c=nom&c=service&c=jours_cp&population=a_date', '/equipe', '/absences', '/alertes', '/formation', '/recrutement', '/visites', '/comptes', '/import', '/reglages', '/notifications', '/substitution', '/recherche?q=dur', '/performance/campagnes'],
  Manager: ['/accueil', '/equipe', '/absences', '/rendez-vous', '/rendez-vous/nouveau', '/reporting', '/gta', '/calendrier', '/entree', '/alertes', '/formation', '/performance'],
  'Salarié': ['/accueil', '/absences', '/profil', '/demandes', '/bien-etre', '/mobilite', '/coffre-fort', '/rendez-vous', '/gta/journee', '/formation', '/performance', '/rgpd', '/calendrier', '/cycles'],
};
const FR = /[àâçéèêëîïôûùüÿœÀÂÇÉÈÊÎÔÛ]|\b(le|la|les|des|du|de|et|pour|avec|sur|aucun|aucune|votre|vos|une|un|est|sont|dans|par|au|aux|ou|ce|cette|mes|mon|ma|à)\b/i;
(async () => {
  const browser = await chromium.launch();
  const vus = new Map();
  for (const [profil, pages] of Object.entries(PAGES)) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } }); const p = await ctx.newPage();
    await p.goto(BASE + '/login'); await p.locator('.raccourcis-demo button', { hasText: profil }).click(); await p.waitForURL('**/accueil');
    await p.goto(BASE + '/compte'); await p.selectOption('select[name=langue]', 'en'); await p.getByRole('button', { name: /Enregistrer mes paramètres|Save my settings/ }).click(); await p.locator('p.succes').waitFor();
    for (const u of pages) {
      try { await p.goto(BASE + u, { timeout: 30000 }); await p.waitForTimeout(700); } catch { continue; }
      const t = await p.evaluate(() => {
        const out = []; const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT); let n = w.nextNode();
        while (n) {
          if (n.nodeType === 1) { const e = n; if (!e.closest('[data-no-translate],script,style,textarea')) for (const a of ['placeholder', 'aria-label', 'title']) { const v = e.getAttribute(a); if (v) out.push(v.trim()); } }
          else if (n.parentElement && !n.parentElement.closest('[data-no-translate],script,style,textarea,option[value]')) { const v = (n.textContent || '').trim(); if (v) out.push(v); }
          n = w.nextNode();
        }
        for (const o of document.querySelectorAll('select option')) out.push((o.textContent || '').trim());
        return out;
      });
      for (const x of t) if (x.length < 400 && /[a-zà-ÿ]{3}/i.test(x)) { const v = vus.get(x) || { n: 0, pages: new Set() }; v.n++; v.pages.add(u); vus.set(x, v); }
    }
    await p.goto(BASE + '/compte'); await p.selectOption('select[name=langue]', 'fr'); await p.getByRole('button', { name: /Save my settings|Enregistrer/ }).click(); await p.waitForTimeout(500);
    await ctx.close();
  }
  const l = [...vus.entries()].map(([t, v]) => ({ t, n: v.n, p: [...v.pages].slice(0, 2) }));
  fs.writeFileSync(process.env.SORTIE_I18N || require('path').join(require('os').tmpdir(), 'textes-non-traduits.json'), JSON.stringify(l, null, 1));
  console.log(`${l.length} textes encore en français`);
  await browser.close();
})().catch((e) => { console.error('Error', e); process.exit(1); });
