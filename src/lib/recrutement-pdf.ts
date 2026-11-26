import { ajouterLogo } from "./logo-pdf";
import { PDFDocument, StandardFonts, rgb, type PDFPage, type PDFFont } from "pdf-lib";
import type { Entreprise } from "./parametres";
import { frDate } from "./gta";

const sûr = (s: string) => s.replace(/[\u00a0\u202f\u2009]/g, " ").replace(/[•●]/g, "*").replace(/[’‘]/g, "'").replace(/[–—]/g, "-").replace(/[^\x20-\x7e¡-ÿœŒŸšŠžŽ€]/g, "?");

type Fiche = {
  candidat: { prenom: string; nom: string; dateIntegration: string | null };
  offre: { intitule: string; codeService: string; typeContrat: string };
  manager: string;
  taches: { libelle: string; responsable: string; echeance: string | null; fait: boolean }[];
};

/** Fiche d'accueil d'un nouvel arrivant : informations et checklist d'intégration. */
export async function genererPdfAccueil(f: Fiche, e: Entreprise, ref: string): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(sûr(`Fiche d'accueil ${f.candidat.prenom} ${f.candidat.nom}`)); pdf.setProducer("Octopus SIRH");
  const N = await pdf.embedFont(StandardFonts.Helvetica), G = await pdf.embedFont(StandardFonts.HelveticaBold);
  const bleu = rgb(0.1, 0.2, 0.45), gris = rgb(0.4, 0.4, 0.4);
  const M = 45; let page: PDFPage = pdf.addPage([595.28, 841.89]); let y = 841.89 - 55;
  const txt = (t: string, x: number, size = 10, font: PDFFont = N, color = rgb(0, 0, 0)) => page.drawText(sûr(t), { x, y, size, font, color });
  txt(e.nom, M, 15, G, bleu); y -= 22;
  txt("Fiche d'accueil - nouvel arrivant", M, 12, G); y -= 14;
  txt(`Éditée le ${frDate(ref)}`, M, 8.5, N, gris); y -= 28;
  const infos: [string, string][] = [["Collaborateur", `${f.candidat.prenom} ${f.candidat.nom}`], ["Poste", f.offre.intitule], ["Service", f.offre.codeService], ["Contrat", f.offre.typeContrat], ["Date d'arrivée", f.candidat.dateIntegration ? frDate(f.candidat.dateIntegration) : "à confirmer"], ["Manager", f.manager]];
  for (const [k, v] of infos) { txt(k, M, 9.5, G, gris); txt(v, M + 120, 10.5); y -= 17; }
  y -= 14; txt("Checklist d'intégration", M, 12, G, bleu); y -= 20;
  txt("Fait", M, 8, G, gris); txt("Tâche", M + 40, 8, G, gris); txt("Responsable", M + 380, 8, G, gris); txt("Échéance", M + 450, 8, G, gris); y -= 14;
  for (const t of f.taches) {
    if (y < 80) { page = pdf.addPage([595.28, 841.89]); y = 841.89 - 60; }
    page.drawRectangle({ x: M, y: y - 2, width: 9, height: 9, borderColor: gris, borderWidth: 0.8 });
    if (t.fait) txt("x", M + 1.5, 9, G, bleu);
    const lib = sûr(t.libelle); const max = 66;
    txt(lib.length > max ? lib.slice(0, max - 1) + "…" : lib, M + 40, 9.5);
    txt(t.responsable, M + 380, 9); txt(t.echeance ? frDate(t.echeance) : "-", M + 450, 9); y -= 17;
  }
  pdf.getPages().forEach((p, i, all) => p.drawText(sûr(`Octopus SIRH - projet pédagogique, entreprise fictive - page ${i + 1}/${all.length}`), { x: M, y: 30, size: 7.5, font: N, color: gris }));
  await ajouterLogo(pdf);
  return pdf.save();
}
