import { ajouterLogo } from "./logo-pdf";
import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";
import { frDate } from "./gta";
import type { Entreprise } from "./parametres";

export const TYPES_DOCUMENT = {
  attestation_travail: { libelle: "Attestation de travail", contrats: null },
  attestation_salaire: { libelle: "Attestation de salaire", contrats: null },
  fin_essai: { libelle: "Confirmation de fin de période d'essai", contrats: ["CDI"] },
  avenant: { libelle: "Avenant au contrat de travail (modèle)", contrats: null },
  convocation: { libelle: "Convocation à entretien préalable disciplinaire", contrats: ["CDI", "CDD", "Alternance"] },
  fin_contrat: { libelle: "Notification de fin de contrat", contrats: ["CDD", "Stage", "Alternance", "Freelance"] },
} as const;
export type TypeDocument = keyof typeof TYPES_DOCUMENT;

export type DonneesDocument = {
  prenom: string; nom: string; typeContrat: string; intitulePoste: string; niveauClassification: string;
  dateEmbauche: string; dateFinContrat: string | null; salaireBrutMensuel: number; tauxTempsTravail: number;
  finEssai: string | null; dateEdition: string; service?: string;
};

/** Les polices standard PDF ne gèrent que le Latin-1/WinAnsi : on remplace les caractères hors jeu (espaces fines, apostrophe courbe...). */
const sûr = (s: string) => s.replace(/[  ]/g, " ").replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-").replace(/[^\x20-\x7e¡-ÿœŒŸšŠžŽ€]/g, "?");

const euros = (n: number) => `${n.toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, " ")} euros`;

export function contenuDocument(type: TypeDocument, d: DonneesDocument): { objet: string; paragraphes: string[] } {
  const qui = `${d.prenom} ${d.nom.toUpperCase()}`;
  const poste = `${d.intitulePoste} (${d.niveauClassification})`;
  const temps = d.tauxTempsTravail < 1 ? ` à temps partiel (${Math.round(d.tauxTempsTravail * 100)} %)` : " à temps plein";
  switch (type) {
    case "attestation_travail":
      return {
        objet: "ATTESTATION DE TRAVAIL",
        paragraphes: [
          `Nous soussignés certifions que ${qui} est employé(e) dans notre entreprise depuis le ${frDate(d.dateEmbauche)}, en qualité de ${poste}, dans le cadre d'un contrat ${d.typeContrat}${temps}.`,
          ...(d.dateFinContrat ? [`Ce contrat prend fin le ${frDate(d.dateFinContrat)}.`] : []),
          "Cette attestation est délivrée à l'intéressé(e) pour servir et valoir ce que de droit.",
        ],
      };
    case "attestation_salaire":
      return {
        objet: "ATTESTATION DE SALAIRE",
        paragraphes: [
          `Nous soussignés certifions que ${qui}, employé(e) depuis le ${frDate(d.dateEmbauche)} en qualité de ${poste} (contrat ${d.typeContrat}${temps}), perçoit une rémunération brute mensuelle de ${euros(d.salaireBrutMensuel)}.`,
          "Cette attestation est délivrée à la demande de l'intéressé(e), pour servir et valoir ce que de droit.",
        ],
      };
    case "avenant":
      return {
        objet: "AVENANT AU CONTRAT DE TRAVAIL",
        paragraphes: [
          `Entre la société et ${qui}, employé(e) en qualité de ${poste}, au sein du service ${d.service ?? "—"}, dans le cadre d'un contrat ${d.typeContrat} débuté le ${frDate(d.dateEmbauche)}, il est convenu ce qui suit.`,
          "Article 1 - Objet de l'avenant : ______________________________________________________________",
          "Article 2 - Date d'effet : ____ / ____ / ________",
          "Article 3 - Les autres clauses du contrat de travail restent inchangées.",
          "Fait en deux exemplaires. Signature du salarié (précédée de « lu et approuvé ») : ____________________      Signature de l'employeur : ____________________",
        ],
      };
    case "convocation":
      return {
        objet: "CONVOCATION À UN ENTRETIEN PRÉALABLE",
        paragraphes: [
          `${d.prenom} ${d.nom.toUpperCase()},`,
          `Nous envisageons à votre égard une éventuelle sanction disciplinaire. Nous vous convoquons à un entretien préalable, qui se tiendra le ____ / ____ / ________ à ____ h ____, à l'adresse suivante : ______________________________.`,
          `Cet entretien porte sur les faits suivants : ______________________________________________. Vous occupez le poste de ${poste} au sein du service ${d.service ?? "—"}.`,
          "Vous pouvez vous faire assister par une personne de votre choix appartenant au personnel de l'entreprise. L'entretien ne peut avoir lieu moins de cinq jours ouvrables après la réception de cette lettre.",
          "Modèle à compléter avant envoi : faits, date, heure et lieu.",
        ],
      };
    case "fin_essai":
      return {
        objet: "CONFIRMATION DE FIN DE PÉRIODE D'ESSAI",
        paragraphes: [
          `${d.prenom} ${d.nom.toUpperCase()},`,
          `Nous vous confirmons que votre période d'essai, débutée le ${frDate(d.dateEmbauche)} sur le poste de ${poste}, prend fin le ${frDate(d.finEssai)}.`,
          "Nous avons le plaisir de vous confirmer votre engagement définitif à l'issue de cette période, aux conditions prévues à votre contrat de travail.",
        ],
      };
    case "fin_contrat":
      return {
        objet: "NOTIFICATION DE FIN DE CONTRAT",
        paragraphes: [
          `${d.prenom} ${d.nom.toUpperCase()},`,
          `Nous vous informons que votre contrat ${d.typeContrat}, débuté le ${frDate(d.dateEmbauche)} sur le poste de ${poste}, arrive à son terme le ${frDate(d.dateFinContrat)}.`,
          "Vos documents de fin de contrat vous seront remis à cette date. Pour toute question, rapprochez-vous de la Direction des Ressources Humaines.",
        ],
      };
  }
}

function coupeLignes(texte: string, police: PDFFont, taille: number, largeur: number): string[] {
  const lignes: string[] = []; let cour = "";
  for (const mot of texte.split(/\s+/)) {
    const essai = cour ? `${cour} ${mot}` : mot;
    if (police.widthOfTextAtSize(essai, taille) > largeur && cour) { lignes.push(cour); cour = mot; } else cour = essai;
  }
  if (cour) lignes.push(cour);
  return lignes;
}

export async function genererPdf(type: TypeDocument, d: DonneesDocument, e: Entreprise): Promise<Uint8Array> {
  const { objet, paragraphes } = contenuDocument(type, d);
  const pdf = await PDFDocument.create();
  pdf.setTitle(sûr(`${TYPES_DOCUMENT[type].libelle} - ${d.prenom} ${d.nom}`));
  pdf.setProducer("Octopus SIRH");
  const page = pdf.addPage([595.28, 841.89]); // A4
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const gras = await pdf.embedFont(StandardFonts.HelveticaBold);
  const M = 64, L = 595.28 - 2 * M;
  let y = 841.89 - 70;

  page.drawText(sûr(e.nom), { x: M, y, size: 15, font: gras, color: rgb(0.1, 0.2, 0.45) });
  y -= 16; page.drawText(sûr(e.adresse), { x: M, y, size: 9.5, font: normal, color: rgb(0.35, 0.35, 0.35) });
  y -= 8; page.drawLine({ start: { x: M, y }, end: { x: M + L, y }, thickness: 1, color: rgb(0.1, 0.2, 0.45) });
  y -= 70;
  const wObj = gras.widthOfTextAtSize(sûr(objet), 14);
  page.drawText(sûr(objet), { x: (595.28 - wObj) / 2, y, size: 14, font: gras });
  y -= 50;
  for (const p of paragraphes) {
    for (const l of coupeLignes(sûr(p), normal, 11.5, L)) { page.drawText(l, { x: M, y, size: 11.5, font: normal }); y -= 18; }
    y -= 10;
  }
  y -= 20;
  page.drawText(sûr(`Fait le ${frDate(d.dateEdition)}`), { x: M, y, size: 11.5, font: normal });
  y -= 36;
  page.drawText(sûr(e.signataire), { x: M + L - 220, y, size: 11.5, font: gras });
  y -= 15; page.drawText(sûr(e.fonctionSignataire), { x: M + L - 220, y, size: 10, font: normal, color: rgb(0.35, 0.35, 0.35) });
  page.drawText(sûr("Document généré par Octopus SIRH - projet pédagogique, entreprise fictive."), { x: M, y: 40, size: 8, font: normal, color: rgb(0.5, 0.5, 0.5) });
  await ajouterLogo(pdf);
  return pdf.save();
}
