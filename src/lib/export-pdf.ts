import { ajouterLogo } from "./logo-pdf";
import { PDFDocument, StandardFonts, rgb, type PDFPage } from "pdf-lib";
import type { Entreprise } from "./parametres";
import { frDate } from "./gta";
import type { FeuilleExport } from "./xlsx";

const sûr = (s: string) => s.replace(/[\u00a0\u202f\u2009]/g, " ").replace(/[•●]/g, "*").replace(/[’‘]/g, "'").replace(/[–—]/g, "-").replace(/[^\x20-\x7e¡-ÿœŒŸšŠžŽ€]/g, "?");

const formater = (v: string | number | null, format?: string): string => {
  if (v === null || v === "") return "";
  if (typeof v === "string") return v;
  const loc = (x: number, d: number) => x.toLocaleString("fr-FR", { maximumFractionDigits: d }).replace(/[  ]/g, " ");
  if (format === "euro") return loc(v, 0) + " EUR";
  if (format === "pourcent") return loc(v, 1) + " %";
  if (format === "decimal") return loc(v, 1);
  return loc(v, 2);
};

/** Tableau PDF paysage paginé, une section par feuille. Les colonnes sont réparties selon leur largeur déclarée. */
export async function genererPdfTableau(titre: string, feuilles: FeuilleExport[], e: Entreprise, ref: string): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(sûr(titre)); pdf.setProducer("Octopus SIRH");
  const N = await pdf.embedFont(StandardFonts.Helvetica), G = await pdf.embedFont(StandardFonts.HelveticaBold);
  const L = 841.89, H = 595.28, M = 36, W = L - 2 * M;
  const bleu = rgb(0.12, 0.23, 0.45), gris = rgb(0.4, 0.4, 0.4);
  let page: PDFPage = pdf.addPage([L, H]); let y = H - 48;
  page.drawText(sûr(e.nom), { x: M, y, size: 14, font: G, color: bleu }); y -= 18;
  page.drawText(sûr(`${titre} - édité le ${frDate(ref)}`), { x: M, y, size: 10, font: N, color: gris }); y -= 24;
  const nouvelle = () => { page = pdf.addPage([L, H]); y = H - 44; page.drawText(sûr(`${e.nom} - ${titre}`), { x: M, y, size: 8.5, font: N, color: gris }); y -= 20; };
  for (const f of feuilles) {
    if (y < 110) nouvelle();
    page.drawText(sûr(f.nom), { x: M, y, size: 11, font: G, color: bleu }); y -= 16;
    const total = f.colonnes.reduce((s, c) => s + (c.largeur ?? 14), 0);
    const largeurs = f.colonnes.map((c) => ((c.largeur ?? 14) / total) * W);
    const taille = f.colonnes.length > 9 ? 7 : 8;
    const entete = () => {
      page.drawRectangle({ x: M, y: y - 4, width: W, height: 15, color: bleu });
      let x = M; f.colonnes.forEach((c, i) => { page.drawText(sûr(c.titre), { x: x + 3, y, size: taille, font: G, color: rgb(1, 1, 1), maxWidth: largeurs[i] - 4 }); x += largeurs[i]; }); y -= 16;
    };
    entete();
    f.lignes.forEach((l, k) => {
      if (y < 50) { nouvelle(); entete(); }
      if (k % 2 === 1) page.drawRectangle({ x: M, y: y - 3, width: W, height: 12, color: rgb(0.94, 0.95, 0.98) });
      let x = M;
      f.colonnes.forEach((c, i) => {
        let t = sûr(formater(l[c.cle] ?? null, c.format));
        while (t.length > 1 && N.widthOfTextAtSize(t, taille) > largeurs[i] - 5) t = t.slice(0, -2) + "…".replace("…", ".");
        page.drawText(t, { x: x + 3, y, size: taille, font: N });
        x += largeurs[i];
      });
      y -= 12;
    });
    y -= 16;
  }
  pdf.getPages().forEach((p, i, all) => p.drawText(sûr(`Octopus SIRH - projet pédagogique, entreprise fictive - page ${i + 1}/${all.length}`), { x: M, y: 20, size: 7.5, font: N, color: gris }));
  await ajouterLogo(pdf);
  return pdf.save();
}
