import { ajouterLogo } from "./logo-pdf";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import type { Arbre } from "./organigramme";

const sûr = (s: string) => s.replace(/[\u00a0\u202f\u2009]/g, " ").replace(/[•●]/g, "*").replace(/[’‘]/g, "'").replace(/[“”«»]/g, '"').replace(/[–—]/g, "-").replace(/[^\x20-\x7e¡-ÿœŒŸšŠžŽ€]/g, "?");
const ini = (p: string, n: string) => `${p[0] ?? ""}${n[0] ?? ""}`.toUpperCase();
const teinte = (id: number) => { const h = ((id * 47) % 360) / 360, s = 0.55, l = 0.38; const f = (n: number) => { const k = (n + h * 12) % 12, a = s * Math.min(l, 1 - l); return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); }; return rgb(f(0), f(8), f(4)); };
const compter = (n: Arbre): number => 1 + n.enfants.reduce((s, e) => s + compter(e), 0);

/**
 * Lot 71 : organigramme téléchargeable en PDF (A3 paysage), au format « cartes » de l'écran.
 * Page 1 : la direction et ses rattachés directs, reliés par une barre. Pages suivantes : chaque branche avec ses équipes empilées.
 */
export async function genererOrganigrammePdf(racines: Arbre[], titre: string, societe: string, le: Date): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(sûr(titre)); pdf.setProducer("Octopus SIRH");
  const N = await pdf.embedFont(StandardFonts.Helvetica), G = await pdf.embedFont(StandardFonts.HelveticaBold), I = await pdf.embedFont(StandardFonts.HelveticaOblique);
  const W = 1190.55, H = 841.89, M = 36, bleu = rgb(0.11, 0.37, 0.82), gris = rgb(0.42, 0.45, 0.52), trait = rgb(0.76, 0.81, 0.89), fondCarte = rgb(1, 1, 1);
  const pages: PDFPage[] = [];
  const nouvelle = () => { const p = pdf.addPage([W, H]); p.drawRectangle({ x: 0, y: 0, width: W, height: H, color: rgb(0.965, 0.973, 0.988) }); pages.push(p); return p; };
  const coupe = (t: string, f: PDFFont, s: number, l: number) => { let x = sûr(t); while (x.length > 3 && f.widthOfTextAtSize(x, s) > l) x = x.slice(0, -2); return x === sûr(t) ? x : `${x.trimEnd()}...`; };
  /** Carte « avatar + nom + (fonction) + service » comme à l'écran. */
  const carte = (p: PDFPage, n: Arbre, x: number, y: number, w: number, h: number, fort = false) => {
    p.drawRectangle({ x: x + 1.5, y: y - h - 1.5, width: w, height: h, color: rgb(0.88, 0.9, 0.94) });
    p.drawRectangle({ x, y: y - h, width: w, height: h, color: fondCarte, borderColor: fort ? bleu : trait, borderWidth: fort ? 1.6 : 0.8 });
    const a = h - 14; p.drawRectangle({ x: x + 7, y: y - 7 - a, width: a, height: a, color: teinte(n.id) });
    const t = ini(n.prenom, n.nom), ts = a * 0.36; p.drawText(t, { x: x + 7 + (a - G.widthOfTextAtSize(t, ts)) / 2, y: y - 7 - a / 2 - ts / 3, size: ts, font: G, color: rgb(1, 1, 1) });
    const tx = x + 14 + a, tl = w - a - 20, s = fort ? 10 : 8.6;
    p.drawText(coupe(`${n.prenom} ${n.nom}`, G, s, tl), { x: tx, y: y - 15, size: s, font: G, color: bleu });
    p.drawText(coupe(`(${n.poste})`, N, s - 1.2, tl), { x: tx, y: y - 15 - s - 1, size: s - 1.2, font: N, color: bleu });
    p.drawText(coupe(`${n.service}${n.enfants.length ? ` - ${compter(n) - 1} pers.` : ""}`, N, s - 2, tl), { x: tx, y: y - 15 - 2 * s, size: s - 2, font: N, color: gris });
  };
  const entete = (p: PDFPage, sous: string) => {
    p.drawText(sûr(titre), { x: M, y: H - M - 6, size: 18, font: G, color: rgb(0.06, 0.1, 0.2) });
    p.drawText(sûr(sous), { x: M, y: H - M - 24, size: 10, font: N, color: gris });
  };
  // Page 1 : vue d'ensemble
  for (const r of racines) {
    const p = nouvelle(); entete(p, `${societe} - ${compter(r)} personnes - vue d'ensemble`);
    const cw = 230, ch = 52, cx = (W - cw) / 2, cy = H - 110;
    carte(p, r, cx, cy, cw, ch, true);
    const enf = r.enfants, n = enf.length;
    if (n) {
      const lignes = Math.ceil(n / 8), parLigne = Math.ceil(n / lignes), w = Math.min(170, (W - 2 * M - (parLigne - 1) * 12) / parLigne), h = 46;
      p.drawLine({ start: { x: W / 2, y: cy - ch }, end: { x: W / 2, y: cy - ch - 22 }, thickness: 1.4, color: trait });
      for (let li = 0; li < lignes; li++) {
        const grp = enf.slice(li * parLigne, (li + 1) * parLigne), tot = grp.length * w + (grp.length - 1) * 12, x0 = (W - tot) / 2, yb = cy - ch - 22 - li * (h + 50);
        if (li > 0) p.drawLine({ start: { x: W / 2, y: yb + 50 }, end: { x: W / 2, y: yb }, thickness: 1.4, color: trait });
        p.drawLine({ start: { x: x0 + w / 2, y: yb }, end: { x: x0 + tot - w / 2, y: yb }, thickness: 1.4, color: trait });
        grp.forEach((e, k) => { const x = x0 + k * (w + 12); p.drawLine({ start: { x: x + w / 2, y: yb }, end: { x: x + w / 2, y: yb - 16 }, thickness: 1.4, color: trait }); carte(p, e, x, yb - 16, w, h); });
      }
    }
    // Pages suivantes : une branche (rattaché direct) par page, équipes empilées en colonnes
    for (const b of enf.filter((e) => e.enfants.length)) {
      let q = nouvelle(); entete(q, `${societe} - branche de ${b.prenom} ${b.nom} (${b.poste}) - ${compter(b)} personnes`);
      carte(q, b, M, H - 100, 260, 52, true);
      const lignes: { n: Arbre; niv: number }[] = []; const parcours = (x: Arbre, niv: number) => { lignes.push({ n: x, niv }); x.enfants.forEach((e) => parcours(e, niv + 1)); };
      b.enfants.forEach((e) => parcours(e, 0));
      const colW = 270, h = 40, pasY = h + 8, haut = H - 172, bas = 50;
      let col = 0, y = haut;
      for (const { n, niv } of lignes) {
        if (y - h < bas) { col++; y = haut; if (M + col * (colW + 18) + colW > W - M) { q = nouvelle(); entete(q, `${societe} - branche de ${b.prenom} ${b.nom} (suite)`); col = 0; } }
        const x = M + col * (colW + 18) + niv * 16;
        q.drawLine({ start: { x: x - 8, y: y - h / 2 }, end: { x, y: y - h / 2 }, thickness: 1, color: trait });
        q.drawLine({ start: { x: x - 8, y: y + 8 }, end: { x: x - 8, y: y - h / 2 }, thickness: 1, color: trait });
        carte(q, n, x, y, colW - niv * 16, h); y -= pasY;
      }
    }
  }
  pages.forEach((p, i) => p.drawText(sûr(`Octopus SIRH - organigramme au ${le.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })} - page ${i + 1}/${pages.length} - entreprise fictive`), { x: M, y: 20, size: 8, font: I, color: gris }));
  if (!pages.length) { const p = nouvelle(); entete(p, "Aucune personne à afficher."); }
  await ajouterLogo(pdf);
  return pdf.save();
}
