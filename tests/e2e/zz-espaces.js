const { chromium } = require('playwright');
const BASE = 'http://localhost:3100';
async function connexion(browser, profil, w = 1440) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 900 } }); const p = await ctx.newPage();
  const mails = { RH: 'm.durand@entreprise.fr', Manager: 'a.francois@entreprise.fr', Collaborateur: 'j.noel@entreprise.fr' };
  await p.goto(BASE + '/login'); await p.fill('input[name=email]', mails[profil]); await p.fill('input[name=motDePasse]', 'Octopus!2026'); await p.click('form button[type=submit]'); await p.waitForURL('**/accueil'); return p;
}
(async () => {
  const b = await chromium.launch();
  for (const [profil, w] of [['RH', 1440], ['Manager', 1440], ['Collaborateur', 1440], ['RH', 390]]) {
    const p = await connexion(b, profil, w);
    const liens = [...new Set(await p.$$eval('nav a[href^="/"]', (as) => as.map((a) => a.getAttribute('href').split('#')[0])))].filter((h) => !h.startsWith('/api') && h !== '/login');
    for (const u of liens.slice(0, 120)) {
      try { await p.goto(BASE + u, { timeout: 20000 }); await p.addStyleTag({ content: '*{animation:none!important;transition:none!important}' }); await p.waitForTimeout(150); } catch { continue; }
      const c = await p.evaluate(() => {
        const sel = 'main .carte, main .tableau-defilant, main .grille, main .filtres, main .boutons, main .info, main form, main section, main dl.fiche, main nav.onglets, main .kpi, main details, main table';
        const els = [...document.querySelectorAll(sel)].filter((e) => e.offsetParent && !e.closest('dialog') && !(e.parentElement && e.parentElement.closest('details:not([open])')));
        const out = [];
        for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) {
          const A = els[i], B = els[j]; if (A.contains(B) || B.contains(A)) continue;
          const a = A.getBoundingClientRect(), bb = B.getBoundingClientRect();
          if (a.height < 4 || bb.height < 4) continue;
          const hx = a.left < bb.right - 1 && bb.left < a.right - 1, vx = a.top < bb.bottom - 1 && bb.top < a.bottom - 1;
          const gy = Math.max(a.top, bb.top) - Math.min(a.bottom, bb.bottom), gx = Math.max(a.left, bb.left) - Math.min(a.right, bb.right);
          const nom = (e) => e.tagName.toLowerCase() + (e.className && typeof e.className === 'string' ? '.' + e.className.split(' ').slice(0, 2).join('.') : '');
          if (A.parentElement === B.parentElement && vx && gx >= 0 && Math.abs(a.top - bb.top) >= 2 && Math.abs(a.top - bb.top) <= 24 && getComputedStyle(A.parentElement).display.includes('grid')) out.push(`DECALE ${Math.round(bb.top - a.top)} ${nom(A)} / ${nom(B)}`);
          if (hx && vx) out.push(`CHEVAUCHE ${nom(A)} / ${nom(B)}`);
          else if (hx && gy >= -1 && gy < 6) out.push(`colle-v ${Math.round(gy)} ${nom(A)} / ${nom(B)}`);
          else if (vx && gx >= -1 && gx < 6) out.push(`colle-h ${Math.round(gx)} ${nom(A)} / ${nom(B)}`);
        }
        return [...new Set(out)];
      });
      if (c.length) console.log(`${profil}${w < 500 ? ' mobile' : ''} ${u} :: ${c.slice(0, 6).join(' | ')}`);
    }
  }
  await b.close();
})();
