import { ajouterLogo } from "./logo-pdf";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import type { Entreprise } from "./parametres";
import type { Ligne } from "./paie";
import { frDate } from "./gta";

export type DonneesBulletin = {
  libellePeriode: string; debut: string; fin: string;
  idCollaborateur: number; prenom: string; nom: string; poste: string; classification: string; typeContrat: string; service: string; dateEmbauche: string;
  lignes: Ligne[]; brutTotal: number; netAPayer: number; cotisationsPatronales: number; coutEmployeur: number;
};

export const sûr = (s: string) => s.replace(/[\u00a0\u202f\u2009]/g, " ").replace(/[•●]/g, "*").replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-").replace(/…/g, "...").replace(/[^\x20-\x7e¡-ÿœŒŸšŠžŽ€]/g, "?");
export const euros = (n: number | null) => (n === null ? "" : n.toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, " "));
const nb = (n: number | null) => (n === null ? "" : String(Math.round(n * 100) / 100).replace(".", ","));

export async function genererBulletinPdf(d: DonneesBulletin, e: Entreprise): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(sûr(`Bulletin de paie ${d.libellePeriode} - ${d.prenom} ${d.nom}`)); pdf.setProducer("Octopus SIRH");
  const page = pdf.addPage([595.28, 841.89]);
  const N = await pdf.embedFont(StandardFonts.Helvetica), G = await pdf.embedFont(StandardFonts.HelveticaBold);
  const bleu = rgb(0.1, 0.2, 0.45), gris = rgb(0.4, 0.4, 0.4);
  const M = 40, W = 595.28 - 2 * M;
  const txt = (t: string, x: number, y: number, o: { size?: number; bold?: boolean; color?: ReturnType<typeof rgb>; droite?: boolean } = {}) => {
    const f = o.bold ? G : N, size = o.size ?? 9.5, s = sûr(t);
    page.drawText(s, { x: o.droite ? x - f.widthOfTextAtSize(s, size) : x, y, size, font: f, color: o.color });
  };
  let y = 841.89 - 50;
  txt(e.nom, M, y, { size: 14, bold: true, color: bleu }); txt("BULLETIN DE PAIE", M + W, y, { size: 14, bold: true, droite: true });
  y -= 14; txt(e.adresse, M, y, { size: 8.5, color: gris }); txt(`Période : ${d.libellePeriode} (du ${frDate(d.debut)} au ${frDate(d.fin)})`, M + W, y, { size: 9, droite: true });
  y -= 8; page.drawLine({ start: { x: M, y }, end: { x: M + W, y }, thickness: 1, color: bleu });

  // Bloc salarié
  y -= 18;
  page.drawRectangle({ x: M, y: y - 62, width: W, height: 70, borderColor: rgb(0.75, 0.78, 0.85), borderWidth: 0.8 });
  const g = (l: string, v: string, x: number, yy: number) => { txt(l, x, yy, { size: 8, color: gris }); txt(v, x, yy - 11, { bold: true }); };
  g("Salarié", `${d.prenom} ${d.nom.toUpperCase()}`, M + 10, y - 2); g("Matricule", String(d.idCollaborateur), M + 230, y - 2); g("Date d'embauche", frDate(d.dateEmbauche), M + 360, y - 2);
  g("Emploi", d.poste, M + 10, y - 34); g("Classification", d.classification, M + 230, y - 34); g("Contrat · Service", `${d.typeContrat} · ${d.service}`, M + 360, y - 34);
  y -= 88;

  // Tableau des rubriques
  const col = { lib: M + 6, base: M + 285, taux: M + 345, gain: M + 425, ret: M + W - 6 };
  page.drawRectangle({ x: M, y: y - 4, width: W, height: 18, color: rgb(0.9, 0.92, 0.97) });
  txt("Libellé", col.lib, y, { bold: true, size: 8.5 }); txt("Base", col.base, y, { bold: true, size: 8.5, droite: true }); txt("Taux", col.taux, y, { bold: true, size: 8.5, droite: true });
  txt("Gains", col.gain, y, { bold: true, size: 8.5, droite: true }); txt("Retenues", col.ret, y, { bold: true, size: 8.5, droite: true });
  y -= 18;
  for (const l of d.lignes) {
    const info = l.sens === "info";
    const libelle = sûr(l.libelle);
    const maxW = 270; let t = libelle;
    while (N.widthOfTextAtSize(t, 9) > maxW && t.length > 4) t = t.slice(0, -2);
    if (t !== libelle) t = t.trimEnd() + "...";
    txt(t, col.lib, y, { size: 9, color: info ? gris : undefined });
    txt(nb(l.base), col.base, y, { size: 9, droite: true, color: info ? gris : undefined });
    txt(l.taux === null ? "" : nb(l.taux), col.taux, y, { size: 9, droite: true, color: info ? gris : undefined });
    if (info) { /* montant porté dans le bloc « pour information » : il n'entre ni dans le brut ni dans le net */ }
    else if (l.montant >= 0 && l.sens === "gain") txt(euros(l.montant), col.gain, y, { size: 9, droite: true });
    else txt(euros(Math.abs(l.montant)), col.ret, y, { size: 9, droite: true });
    y -= 15;
    page.drawLine({ start: { x: M, y: y + 10 }, end: { x: M + W, y: y + 10 }, thickness: 0.3, color: rgb(0.85, 0.85, 0.88) });
  }
  y -= 8;
  txt("Total brut", col.lib, y, { bold: true }); txt(euros(d.brutTotal), col.gain, y, { bold: true, droite: true });
  y -= 34;
  page.drawRectangle({ x: M, y: y - 8, width: W, height: 30, color: rgb(0.1, 0.2, 0.45) });
  page.drawText("NET À PAYER", { x: M + 10, y: y + 2, size: 13, font: G, color: rgb(1, 1, 1) });
  const sn = sûr(`${euros(d.netAPayer)} EUR`); page.drawText(sn, { x: M + W - 10 - G.widthOfTextAtSize(sn, 14), y: y + 2, size: 14, font: G, color: rgb(1, 1, 1) });
  y -= 36;
  txt("Pour information (charge employeur)", M, y, { bold: true, size: 8.5, color: gris });
  y -= 13; txt(`Cotisations patronales (forfait) : ${euros(d.cotisationsPatronales)} EUR`, M, y, { size: 8.5, color: gris });
  for (const l of d.lignes.filter((x) => x.sens === "info")) {
    y -= 12; txt(`Part employeur des tickets restaurant : ${euros(l.montant)} EUR (${nb(l.base)} tickets de ${euros(l.taux)} EUR, hors net)`, M, y, { size: 8.5, color: gris });
  }
  y -= 12; txt(`Coût total employeur : ${euros(d.coutEmployeur)} EUR`, M, y, { size: 8.5, color: gris });

  txt("Bulletin simplifié établi à titre pédagogique : simulation, cotisations forfaitaires non conformes à la législation.", M, 58, { size: 7.5, color: gris });
  txt("Document généré par Octopus SIRH, entreprise fictive. À conserver sans limitation de durée.", M, 47, { size: 7.5, color: gris });
  await ajouterLogo(pdf);
  return pdf.save();
}
