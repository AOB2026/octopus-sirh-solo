import { ajouterLogo } from "./logo-pdf";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import type { Entreprise } from "./parametres";
import { frDate } from "./gta";

const sûr = (s: string) => s.replace(/[\u00a0\u202f\u2009]/g, " ").replace(/[•●]/g, "*").replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-").replace(/[^\x20-\x7e¡-ÿœŒŸšŠžŽ€]/g, "?");

function coupe(texte: string, police: PDFFont, taille: number, largeur: number): string[] {
  const lignes: string[] = []; let cour = "";
  for (const mot of texte.split(/\s+/).filter(Boolean)) {
    const essai = cour ? `${cour} ${mot}` : mot;
    if (police.widthOfTextAtSize(essai, taille) > largeur && cour) { lignes.push(cour); cour = mot; } else cour = essai;
  }
  if (cour) lignes.push(cour);
  return lignes;
}

/** Courrier A4 : en-tête de l'entreprise, destinataire, objet, corps (paragraphes séparés par une ligne vide), signature. Pagine si besoin. */
export async function genererCourrierPdf(d: { objet: string; corps: string; destinataire: string; ref: string }, e: Entreprise): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(sûr(d.objet)); pdf.setProducer("Octopus SIRH");
  const N = await pdf.embedFont(StandardFonts.Helvetica), G = await pdf.embedFont(StandardFonts.HelveticaBold);
  const M = 64, L = 595.28 - 2 * M;
  let page: PDFPage = pdf.addPage([595.28, 841.89]); let y = 841.89 - 70;
  const bleu = rgb(0.1, 0.2, 0.45), gris = rgb(0.35, 0.35, 0.35);
  page.drawText(sûr(e.nom), { x: M, y, size: 15, font: G, color: bleu }); y -= 16;
  page.drawText(sûr(e.adresse), { x: M, y, size: 9.5, font: N, color: gris }); y -= 8;
  page.drawLine({ start: { x: M, y }, end: { x: M + L, y }, thickness: 1, color: bleu }); y -= 40;
  const dest = sûr(d.destinataire); page.drawText(dest, { x: M + L - N.widthOfTextAtSize(dest, 11), y, size: 11, font: G }); y -= 30;
  const date = sûr(`Le ${frDate(d.ref)}`); page.drawText(date, { x: M + L - N.widthOfTextAtSize(date, 10.5), y, size: 10.5, font: N, color: gris }); y -= 36;
  for (const l of coupe(`Objet : ${sûr(d.objet)}`, G, 12, L)) { page.drawText(l, { x: M, y, size: 12, font: G }); y -= 17; }
  y -= 18;
  const place = (h: number) => { if (y - h < 80) { page = pdf.addPage([595.28, 841.89]); y = 841.89 - 70; } };
  for (const par of d.corps.split(/\n\s*\n/)) {
    const texte = sûr(par.replace(/\n/g, " "));
    for (const l of coupe(texte, N, 11.5, L)) { place(18); page.drawText(l, { x: M, y, size: 11.5, font: N }); y -= 17; }
    y -= 9;
  }
  place(90); y -= 16;
  page.drawText(sûr(e.signataire), { x: M + L - 220, y, size: 11.5, font: G }); y -= 15;
  page.drawText(sûr(e.fonctionSignataire), { x: M + L - 220, y, size: 10, font: N, color: gris });
  pdf.getPages().forEach((p, i, all) => p.drawText(sûr(`Document généré par Octopus SIRH - projet pédagogique, entreprise fictive - page ${i + 1}/${all.length}`), { x: M, y: 36, size: 8, font: N, color: rgb(0.5, 0.5, 0.5) }));
  await ajouterLogo(pdf);
  return pdf.save();
}
