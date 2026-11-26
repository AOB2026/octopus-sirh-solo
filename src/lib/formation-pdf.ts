import { ajouterLogo } from "./logo-pdf";
import { PDFDocument, StandardFonts, rgb, type PDFPage, type PDFFont } from "pdf-lib";
import type { bilanFormation } from "./formation-db";
import type { Entreprise } from "./parametres";
import { frDate } from "./gta";

type Bilan = NonNullable<Awaited<ReturnType<typeof bilanFormation>>>;
const sûr = (s: string) => s.replace(/[\u00a0\u202f\u2009]/g, " ").replace(/[•●]/g, "*").replace(/[’‘]/g, "'").replace(/[–—]/g, "-").replace(/[^\x20-\x7e¡-ÿœŒŸšŠžŽ€]/g, "?");
const n1 = (x: number) => x.toLocaleString("fr-FR", { maximumFractionDigits: 1 }).replace(/[  ]/g, " ");
const eur = (x: number) => `${Math.round(x).toLocaleString("fr-FR").replace(/[  ]/g, " ")} EUR`;

/** Bilan formation annuel : rapport de 1 à 2 pages, lisible sans reformatage. */
export async function genererPdfBilanFormation(b: Bilan, e: Entreprise, ref: string): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(sûr(`Bilan formation ${b.annee}`)); pdf.setProducer("Octopus SIRH");
  const N = await pdf.embedFont(StandardFonts.Helvetica), G = await pdf.embedFont(StandardFonts.HelveticaBold);
  const bleu = rgb(0.1, 0.2, 0.45), gris = rgb(0.4, 0.4, 0.4);
  const M = 45, W = 595.28 - 2 * M;
  let page: PDFPage = pdf.addPage([595.28, 841.89]); let y = 841.89 - 55;
  const txt = (t: string, x: number, size = 10, f: PDFFont = N, color = rgb(0, 0, 0)) => page.drawText(sûr(t), { x, y, size, font: f, color });
  const place = (h: number) => { if (y - h < 60) { page = pdf.addPage([595.28, 841.89]); y = 841.89 - 50; txt(`${e.nom} - Bilan formation ${b.annee}`, M, 9, N, gris); y -= 26; } };

  txt(e.nom, M, 15, G, bleu); y -= 20;
  txt(`Bilan de la formation ${b.annee}`, M, 12, G); y -= 14;
  txt(`Édité le ${frDate(ref)} - inscriptions confirmées dont la session débute en ${b.annee}`, M, 8.5, N, gris); y -= 26;

  const cartes: [string, string][] = [["Formations suivies", String(b.formations)], ["Inscriptions confirmées", String(b.inscriptions)], ["Heures de formation", n1(b.heures)], ["Budget engagé", eur(b.budget)]];
  const lc = W / 4;
  cartes.forEach(([l, v], i) => { page.drawRectangle({ x: M + i * lc, y: y - 38, width: lc - 8, height: 46, borderColor: rgb(0.75, 0.78, 0.85), borderWidth: 0.8 }); page.drawText(sûr(v), { x: M + i * lc + 8, y: y - 12, size: 14, font: G, color: bleu }); page.drawText(sûr(l), { x: M + i * lc + 8, y: y - 30, size: 7.5, font: N, color: gris }); });
  y -= 60;
  txt(`Taux d'accès à la formation : ${n1(b.tauxAcces)} % (${b.ayantSuivi} collaborateur${b.ayantSuivi > 1 ? "s" : ""} sur ${b.effectif} ont suivi au moins une formation)`, M, 10, G); y -= 14;
  txt(`Taux d'inscription : ${n1(b.tauxInscription)} % (${b.inscrits} collaborateur${b.inscrits > 1 ? "s" : ""} inscrit${b.inscrits > 1 ? "s" : ""} au moins une fois)`, M, 9, N, gris); y -= 26;

  const barres = (titre: string, lignes: Bilan["parDomaine"]) => {
    place(40 + lignes.length * 15); txt(titre, M, 11, G, bleu); y -= 16;
    page.drawText("Inscriptions", { x: M + 110, y, size: 7.5, font: G, color: gris }); page.drawText("Heures", { x: M + 360, y, size: 7.5, font: G, color: gris }); page.drawText("Budget", { x: M + 430, y, size: 7.5, font: G, color: gris }); y -= 13;
    const max = Math.max(1, ...lignes.map((l) => l.n));
    for (const l of lignes) {
      txt(l.cle, M, 9); const w = (l.n / max) * 190;
      page.drawRectangle({ x: M + 110, y: y - 2, width: Math.max(w, 1), height: 10, color: rgb(0.2, 0.55, 0.95) });
      txt(String(l.n), M + 116 + w, 9, N, gris); txt(n1(l.heures), M + 360, 9); txt(eur(l.budget), M + 430, 9); y -= 15;
    }
    y -= 12;
  };
  barres("Répartition par domaine", b.parDomaine);
  barres("Répartition par service", b.parService);
  barres("Répartition par type de contrat", b.parContrat);
  pdf.getPages().forEach((p, i, all) => p.drawText(sûr(`Octopus SIRH - projet pédagogique, entreprise fictive - page ${i + 1}/${all.length}`), { x: M, y: 30, size: 7.5, font: N, color: gris }));
  await ajouterLogo(pdf);
  return pdf.save();
}
