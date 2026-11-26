import { ajouterLogo } from "./logo-pdf";
import { PDFDocument, StandardFonts, rgb, type PDFPage, type PDFFont } from "pdf-lib";
import type { Entreprise } from "./parametres";
import { frDate } from "./gta";
import { LIBELLE_TYPE, SECTIONS, libelleNote, type TypeEntretien } from "./performance";

const sûr = (s: string) => s.replace(/[\u00a0\u202f\u2009]/g, " ").replace(/[•●]/g, "*").replace(/[’‘]/g, "'").replace(/[–—]/g, "-").replace(/[“”]/g, '"').replace(/[^\x20-\x7e¡-ÿœŒŸšŠžŽ€\n]/g, "?");

export type FicheEntretien = {
  collaborateur: string; poste: string; service: string; manager: string; campagne: string; type: string;
  dateEntretien: string | null; note: number | null; sections: Record<string, string | null>;
  commentaire: string | null; soumisLe: string | null; signeLe: string | null;
  objectifs: { intitule: string; echeance: string; avancement: number }[];
};

/** Compte rendu d'entretien : informations, sections, objectifs et signatures. */
export async function genererPdfEntretien(f: FicheEntretien, e: Entreprise, ref: string): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(sûr(`Entretien ${f.collaborateur}`)); pdf.setProducer("Octopus SIRH");
  const N = await pdf.embedFont(StandardFonts.Helvetica), G = await pdf.embedFont(StandardFonts.HelveticaBold);
  const bleu = rgb(0.1, 0.2, 0.45), gris = rgb(0.4, 0.4, 0.4);
  const M = 45, L = 595.28 - 2 * M;
  let page: PDFPage = pdf.addPage([595.28, 841.89]); let y = 841.89 - 55;
  const txt = (t: string, x: number, size = 10, font: PDFFont = N, color = rgb(0, 0, 0)) => page.drawText(sûr(t), { x, y, size, font, color });
  const place = (h: number) => { if (y - h < 60) { page = pdf.addPage([595.28, 841.89]); y = 841.89 - 55; } };
  const paragraphe = (t: string, size = 10) => {
    for (const ligne of sûr(t).split("\n")) {
      let cur = "";
      for (const mot of ligne.split(" ")) {
        const essai = cur ? `${cur} ${mot}` : mot;
        if (N.widthOfTextAtSize(essai, size) > L && cur) { place(14); txt(cur, M, size); y -= 13.5; cur = mot; } else cur = essai;
      }
      place(14); txt(cur, M, size); y -= 13.5;
    }
  };
  txt(e.nom, M, 15, G, bleu); y -= 22;
  txt(LIBELLE_TYPE[f.type as TypeEntretien] ?? f.type, M, 12, G); y -= 14;
  txt(`${f.campagne} - édité le ${frDate(ref)}`, M, 8.5, N, gris); y -= 26;
  const infos: [string, string][] = [["Collaborateur", f.collaborateur], ["Poste", `${f.poste} (${f.service})`], ["Manager", f.manager], ["Date de l'entretien", f.dateEntretien ? frDate(f.dateEntretien) : "-"], ["Note globale", f.note ? `${f.note}/4 - ${libelleNote(f.note)}` : "-"]];
  for (const [k, v] of infos) { txt(k, M, 9.5, G, gris); txt(v, M + 120, 10.5); y -= 16; }
  y -= 10;
  for (const s of SECTIONS) {
    place(50); txt(s.titre, M, 11.5, G, bleu); y -= 16;
    paragraphe(f.sections[s.cle] || "-"); y -= 8;
  }
  if (f.objectifs.length) {
    place(50); txt("Objectifs", M, 11.5, G, bleu); y -= 16;
    for (const o of f.objectifs) { place(16); txt(`- ${o.intitule} (échéance ${frDate(o.echeance)}, avancement ${o.avancement} %)`, M, 10); y -= 14; }
    y -= 8;
  }
  if (f.commentaire) { place(50); txt("Commentaire du collaborateur", M, 11.5, G, bleu); y -= 16; paragraphe(f.commentaire); y -= 8; }
  place(60); txt("Signatures", M, 11.5, G, bleu); y -= 16;
  txt(`Manager (${f.manager}) : ${f.soumisLe ? `signé le ${frDate(f.soumisLe.slice(0, 10))}` : "non signé"}`, M, 10); y -= 14;
  txt(`Collaborateur (${f.collaborateur}) : ${f.signeLe ? `signé le ${frDate(f.signeLe.slice(0, 10))}` : "en attente de signature"}`, M, 10);
  pdf.getPages().forEach((p, i, all) => p.drawText(sûr(`Octopus SIRH - projet pédagogique, entreprise fictive - page ${i + 1}/${all.length}`), { x: M, y: 30, size: 7.5, font: N, color: gris }));
  await ajouterLogo(pdf);
  return pdf.save();
}
