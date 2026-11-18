import { PDFDocument, StandardFonts, rgb, type PDFPage } from "pdf-lib";
import type { contratsEmbauche, postes } from "@/db/schema";
import type { Entreprise } from "./parametres";
import { frDate } from "./gta";

const sûr = (s: string) => s.replace(/[  ]/g, " ").replace(/[’‘]/g, "'").replace(/[“”«»]/g, '"').replace(/[–—]/g, "-").replace(/[^\x20-\x7e¡-ÿœŒŸšŠžŽ€]/g, "?");

/** Contrat de travail (modèle simplifié, entreprise fictive) avec le circuit de signature : RRH puis salarié (signatures électroniques simulées). */
export async function genererContratPdf(c: typeof contratsEmbauche.$inferSelect, p: typeof postes.$inferSelect, e: Entreprise): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(sûr(`Contrat de travail - ${c.prenom} ${c.nom}`)); pdf.setProducer("Octopus SIRH");
  const N = await pdf.embedFont(StandardFonts.Helvetica), G = await pdf.embedFont(StandardFonts.HelveticaBold), I = await pdf.embedFont(StandardFonts.HelveticaOblique);
  const W = 595.28, H = 841.89, M = 60, L = W - 2 * M, bleu = rgb(0.1, 0.2, 0.45), gris = rgb(0.38, 0.38, 0.38);
  let page: PDFPage = pdf.addPage([W, H]); let y = H - 64;
  const coupe = (t: string, f = N, s = 10.5) => { const r: string[] = []; let k = ""; for (const m of sûr(t).split(/\s+/).filter(Boolean)) { const z = k ? `${k} ${m}` : m; if (f.widthOfTextAtSize(z, s) > L && k) { r.push(k); k = m; } else k = z; } if (k) r.push(k); return r; };
  const place = (h: number) => { if (y - h < 70) { page = pdf.addPage([W, H]); y = H - 64; } };
  const para = (t: string, f = N, s = 10.5) => { for (const l of coupe(t, f, s)) { place(15); page.drawText(l, { x: M, y, size: s, font: f }); y -= 14.5; } y -= 6; };
  page.drawText(sûr(e.nom), { x: M, y, size: 14, font: G, color: bleu }); y -= 15;
  page.drawText(sûr(e.adresse), { x: M, y, size: 9.5, font: N, color: gris }); y -= 8;
  page.drawLine({ start: { x: M, y }, end: { x: M + L, y }, thickness: 1, color: bleu }); y -= 36;
  const titre = `CONTRAT DE TRAVAIL À DURÉE ${c.typeContrat === "CDI" ? "INDÉTERMINÉE" : "DÉTERMINÉE"}`.replace("DÉTERMINÉE", c.typeContrat === "Alternance" ? "DÉTERMINÉE (ALTERNANCE)" : c.typeContrat === "Stage" ? "DÉTERMINÉE (CONVENTION DE STAGE)" : "DÉTERMINÉE");
  page.drawText(sûr(titre), { x: (W - G.widthOfTextAtSize(sûr(titre), 15)) / 2, y, size: 15, font: G, color: bleu }); y -= 30;
  para(`Entre ${e.nom}, ${e.adresse}, représentée par son responsable des ressources humaines, d'une part, et ${c.prenom} ${c.nom}, né(e) le ${frDate(c.dateNaissance)}, d'autre part, il est convenu ce qui suit.`);
  const temps = Math.round(Number(c.tauxTemps) * 100);
  const articles: [string, string][] = [
    ["Article 1 - Engagement", `${c.prenom} ${c.nom} est engagé(e) à compter du ${frDate(c.dateDebut)}${c.dateFin ? ` jusqu'au ${frDate(c.dateFin)}` : ""}, en qualité de ${p.intitule} (poste ${p.code}), au sein du service ${p.codeService}, établissement ${p.etablissement}.`],
    ["Article 2 - Classification", `Le salarié relève de la classification ${p.niveauClassification} (${p.csp}) de la convention collective nationale du commerce de détail et de gros à prédominance alimentaire (IDCC 2216).`],
    ["Article 3 - Période d'essai", c.typeContrat === "CDI" ? "Le contrat ne deviendra définitif qu'à l'issue d'une période d'essai dont la durée est fixée par la convention collective selon la catégorie, renouvelable une fois dans les conditions prévues par celle-ci." : "La période d'essai est fixée conformément à l'article L1242-10 du Code du travail."],
    ["Article 4 - Durée du travail", `La durée du travail est de ${temps} % de la durée légale (35 heures par semaine${temps < 100 ? ", temps partiel" : ""}), selon le cycle horaire en vigueur dans l'établissement.`],
    ["Article 5 - Rémunération", `Le salaire mensuel brut est fixé à ${Number(c.salaireBrut).toLocaleString("fr-FR", { minimumFractionDigits: 2 })} euros, versé en fin de mois.`],
    ["Article 6 - Dispositions diverses", "Le salarié s'engage à respecter le règlement intérieur, dont il a reçu un exemplaire, ainsi que les consignes de sécurité. Il bénéficie de la mutuelle et de la prévoyance d'entreprise."],
  ];
  for (const [t, x] of articles) { place(40); page.drawText(sûr(t), { x: M, y, size: 11.5, font: G, color: bleu }); y -= 17; para(x); }
  // Signatures
  place(150); y -= 6;
  const rrh = [...c.etapes].reverse().find((x) => x.decision === "signé (RRH)");
  const bloc = (x: number, titreB: string, nom: string, le: string | undefined, empreinte?: string) => {
    page.drawRectangle({ x, y: y - 105, width: 225, height: 105, borderColor: bleu, borderWidth: 0.8, color: rgb(0.96, 0.97, 1) });
    page.drawText(sûr(titreB), { x: x + 10, y: y - 16, size: 9, font: G, color: bleu });
    page.drawText(sûr(nom), { x: x + 10, y: y - 31, size: 10.5, font: G });
    if (le) {
      page.drawSvgPath("M0 0 C 10 -18, 20 14, 30 -3 S 48 -16, 56 2 C 64 14, 74 -12, 90 -2", { x: x + 70, y: y - 50, borderColor: rgb(0.08, 0.15, 0.5), borderWidth: 1.3 });
      page.drawText(sûr(`Signé électroniquement le ${new Date(le).toLocaleString("fr-FR", { timeZone: "Europe/Paris" })}`), { x: x + 10, y: y - 80, size: 7.5, font: N, color: gris });
      if (empreinte) page.drawText(sûr(`Empreinte : ${empreinte.slice(0, 20)}...`), { x: x + 10, y: y - 90, size: 7, font: N, color: gris });
    } else page.drawText(sûr("En attente de signature"), { x: x + 10, y: y - 80, size: 8, font: I, color: gris });
  };
  bloc(M, "Pour l'employeur (RRH)", rrh?.nom ?? "", rrh?.le);
  bloc(M + L - 225, "Le salarié, « lu et approuvé »", `${c.prenom} ${c.nom}`, c.signatureSalarie?.le, c.signatureSalarie?.empreinte);
  y -= 125;
  pdf.getPages().forEach((pg, i, all) => pg.drawText(sûr(`Contrat ${p.code} - ${c.prenom} ${c.nom} - page ${i + 1}/${all.length} - signatures électroniques simulées, sans valeur juridique - entreprise fictive`), { x: M, y: 34, size: 7.5, font: I, color: gris }));
  return pdf.save();
}
