import { ajouterLogo } from "./logo-pdf";
import { PDFDocument, StandardFonts, rgb, type PDFPage, type PDFFont } from "pdf-lib";
import type { statistiquesEffectifs } from "./effectifs";
import type { Entreprise } from "./parametres";
import { frDate } from "./gta";

type Stats = ReturnType<typeof statistiquesEffectifs>;
const sûr = (s: string) => s.replace(/[\u00a0\u202f\u2009]/g, " ").replace(/[•●]/g, "*").replace(/[’‘]/g, "'").replace(/[–—]/g, "-").replace(/[^\x20-\x7e¡-ÿœŒŸšŠžŽ€]/g, "?");
const n1 = (x: number) => String(x).replace(".", ",");

export async function genererPdfEffectifs(s: Stats, e: Entreprise, ref: string): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(sûr(`Tableau de bord effectifs au ${frDate(ref)}`)); pdf.setProducer("Octopus SIRH");
  const N = await pdf.embedFont(StandardFonts.Helvetica), G = await pdf.embedFont(StandardFonts.HelveticaBold);
  const bleu = rgb(0.1, 0.2, 0.45), gris = rgb(0.4, 0.4, 0.4);
  const M = 45, W = 595.28 - 2 * M;
  let page: PDFPage = pdf.addPage([595.28, 841.89]); let y = 0;
  const nouvelle = (titre?: boolean) => {
    page = pdf.addPage([595.28, 841.89]); y = 841.89 - 50;
    page.drawText(sûr(`${e.nom} - Tableau de bord effectifs au ${frDate(ref)}`), { x: M, y, size: 9, font: N, color: gris }); y -= 26; void titre;
  };
  const txt = (t: string, x: number, size = 10, f: PDFFont = N, color = rgb(0, 0, 0)) => page.drawText(sûr(t), { x, y, size, font: f, color });
  const place = (h: number) => { if (y - h < 60) nouvelle(); };

  y = 841.89 - 55;
  txt(e.nom, M, 15, G, bleu); y -= 20;
  txt(`Tableau de bord des effectifs au ${frDate(ref)}`, M, 12, G); y -= 28;

  const cartes: [string, string][] = [["Effectif en poste", String(s.total)], ["Âge moyen", `${n1(s.ageMoyen)} ans`], ["Contrats précaires", `${n1(s.tauxPrecaires)} %`], ["CDD + Stage + Alternance", String(s.precaires)]];
  const lc = W / 4;
  cartes.forEach(([l, v], i) => { page.drawRectangle({ x: M + i * lc, y: y - 38, width: lc - 8, height: 46, borderColor: rgb(0.75, 0.78, 0.85), borderWidth: 0.8 }); page.drawText(sûr(v), { x: M + i * lc + 8, y: y - 12, size: 15, font: G, color: bleu }); page.drawText(sûr(l), { x: M + i * lc + 8, y: y - 30, size: 7.5, font: N, color: gris }); });
  y -= 62;

  const barres = (titre: string, lignes: { cle: string; n: number }[], suffixe = "") => {
    place(30 + lignes.length * 15); txt(titre, M, 11, G, bleu); y -= 18;
    const max = Math.max(1, ...lignes.map((l) => l.n));
    for (const l of lignes) {
      txt(l.cle, M, 9); const w = (l.n / max) * (W - 150);
      page.drawRectangle({ x: M + 110, y: y - 2, width: Math.max(w, 1), height: 10, color: rgb(0.2, 0.55, 0.95) });
      txt(`${l.n}${suffixe}`, M + 116 + w, 9, N, gris); y -= 15;
    }
    y -= 12;
  };
  barres("Répartition par type de contrat", s.parContrat);
  barres("Répartition par service", s.parService);
  barres("Pyramide des âges (tranches de 5 ans)", s.pyramide);

  const tab = (titre: string, l: { cle: string; n: number; moyenneAnnees: number }[]) => {
    place(30 + l.length * 14); txt(titre, M, 11, G, bleu); y -= 18;
    txt("", M); page.drawText("Valeur", { x: M, y, size: 8.5, font: G, color: gris }); page.drawText("Effectif", { x: M + 250, y, size: 8.5, font: G, color: gris }); page.drawText("Ancienneté moyenne", { x: M + 330, y, size: 8.5, font: G, color: gris }); y -= 14;
    for (const x of l) { txt(x.cle, M, 9); txt(String(x.n), M + 250, 9); txt(`${n1(x.moyenneAnnees)} ans`, M + 330, 9); y -= 13; }
    y -= 12;
  };
  tab("Ancienneté moyenne par service", s.ancienneteParService);
  tab("Ancienneté moyenne par niveau de classification", s.ancienneteParClassification);
  pdf.getPages().forEach((p, i, all) => p.drawText(sûr(`Octopus SIRH - projet pédagogique, entreprise fictive - page ${i + 1}/${all.length}`), { x: M, y: 30, size: 7.5, font: N, color: gris }));
  await ajouterLogo(pdf);
  return pdf.save();
}
