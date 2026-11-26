import { ajouterLogo } from "./logo-pdf";
import { AlignmentType, BorderStyle, Document, Header, HeadingLevel, ImageRun, Packer, Paragraph, TextRun } from "docx";
import { octetsLogo, RATIO_LOGO } from "./logo-pdf";
import { PDFDocument, StandardFonts, rgb, type PDFPage } from "pdf-lib";
import { SECTIONS } from "./entretien";

/** Documents du compte-rendu d'entretien (lot 58) : Word modifiable (.docx) et PDF final. */
export type Entete = { entreprise: string; titre: string; date: string; modalite: string; organisateur: string; participants: string[] };

export async function genererWord(e: Entete, f: Record<string, string>, mentions: string[]): Promise<Buffer> {
  const F = "Calibri";
  const p = (t: string, o: { gras?: boolean; ital?: boolean; taille?: number } = {}) => new Paragraph({ spacing: { after: 80 }, children: [new TextRun({ text: t, bold: o.gras, italics: o.ital, font: F, size: o.taille ?? 22 })] });
  const enfants: Paragraph[] = [
    new Paragraph({ heading: HeadingLevel.TITLE, alignment: AlignmentType.CENTER, children: [new TextRun({ text: "Compte-rendu d'entretien", font: F, bold: true, size: 36, color: "1F3864" })] }),
    p(`${e.entreprise} · ${e.titre}`, { gras: true }), p(`Date : ${e.date} · Modalité : ${e.modalite}`), p(`Organisateur : ${e.organisateur}`), p(`Participants : ${e.participants.join(", ")}`),
  ];
  for (const s of SECTIONS) {
    enfants.push(new Paragraph({ heading: HeadingLevel.HEADING_2, spacing: { before: 240, after: 80 }, border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: "8EA9DB", space: 2 } }, children: [new TextRun({ text: s.titre, font: F, bold: true, size: 26, color: "1F3864" })] }));
    const lignes = (f[s.cle] ?? "").split("\n").filter((x) => x.trim());
    if (!lignes.length) enfants.push(p("(à compléter)", { ital: true }));
    for (const l of lignes) enfants.push(p(l));
  }
  enfants.push(new Paragraph({ heading: HeadingLevel.HEADING_2, spacing: { before: 240, after: 80 }, children: [new TextRun({ text: "Mentions", font: F, bold: true, size: 26, color: "1F3864" })] }));
  for (const m of mentions) enfants.push(p(m, { taille: 18, ital: true }));
  const doc = new Document({ creator: "Octopus SIRH", title: `Compte-rendu - ${e.titre}`, sections: [{ properties: { page: { margin: { top: 1200, bottom: 1200, left: 1200, right: 1200 } } },
    headers: octetsLogo() ? { default: new Header({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new ImageRun({ type: "png", data: octetsLogo()!, transformation: { width: 110, height: Math.round(110 / RATIO_LOGO) } })] })] }) } : undefined,
    children: enfants }] });
  return Packer.toBuffer(doc);
}

const sûr = (s: string) => s.replace(/[\u00a0\u202f\u2009]/g, " ").replace(/[•●]/g, "*").replace(/[’‘]/g, "'").replace(/[“”«»]/g, '"').replace(/[–—]/g, "-").replace(/[^\x20-\x7e¡-ÿœŒŸšŠžŽ€]/g, "?");
export async function genererPdfEntretien(e: Entete, f: Record<string, string>, mentions: string[]): Promise<Uint8Array> {
  const pdf = await PDFDocument.create(); pdf.setTitle(sûr(`Compte-rendu d'entretien - ${e.titre}`)); pdf.setProducer("Octopus SIRH");
  const N = await pdf.embedFont(StandardFonts.Helvetica), G = await pdf.embedFont(StandardFonts.HelveticaBold), I = await pdf.embedFont(StandardFonts.HelveticaOblique);
  const W = 595.28, H = 841.89, M = 56, L = W - 2 * M, bleu = rgb(0.1, 0.2, 0.45), gris = rgb(0.38, 0.38, 0.38);
  let page: PDFPage = pdf.addPage([W, H]); let y = H - 60;
  const coupe = (t: string, f = N, s = 10) => { const r: string[] = []; let k = ""; for (const m of sûr(t).split(/\s+/).filter(Boolean)) { const z = k ? `${k} ${m}` : m; if (f.widthOfTextAtSize(z, s) > L && k) { r.push(k); k = m; } else k = z; } if (k) r.push(k); return r; };
  const place = (h: number) => { if (y - h < 64) { page = pdf.addPage([W, H]); y = H - 60; } };
  const ligne = (t: string, f = N, s = 10, c = rgb(0, 0, 0)) => { for (const z of coupe(t, f, s)) { place(14); page.drawText(z, { x: M, y, size: s, font: f, color: c }); y -= s + 4; } };
  page.drawText(sûr(e.entreprise), { x: M, y, size: 12, font: G, color: bleu }); y -= 26;
  page.drawText(sûr("COMPTE-RENDU D'ENTRETIEN"), { x: M, y, size: 17, font: G, color: bleu }); y -= 22;
  ligne(e.titre, G, 11); ligne(`Date : ${e.date} - Modalité : ${e.modalite}`); ligne(`Organisateur : ${e.organisateur}`); ligne(`Participants : ${e.participants.join(", ")}`); y -= 6;
  for (const s of SECTIONS) {
    place(36); y -= 6; page.drawText(sûr(s.titre), { x: M, y, size: 11.5, font: G, color: bleu }); y -= 4; page.drawLine({ start: { x: M, y }, end: { x: M + L, y }, thickness: 0.5, color: rgb(0.55, 0.66, 0.86) }); y -= 14;
    const lignes = (f[s.cle] ?? "").split("\n").filter((x) => x.trim());
    if (!lignes.length) ligne("(non renseigné)", I, 9.5, gris); else for (const l of lignes) ligne(l);
  }
  place(40); y -= 10; page.drawText(sûr("Mentions"), { x: M, y, size: 11.5, font: G, color: bleu }); y -= 16;
  for (const m of mentions) { ligne(m, I, 8.5, gris); y -= 2; }
  pdf.getPages().forEach((pg, i, all) => pg.drawText(sûr(`${e.entreprise} - compte-rendu d'entretien - page ${i + 1}/${all.length} - document confidentiel`), { x: M, y: 32, size: 7.5, font: I, color: gris }));
  await ajouterLogo(pdf);
  return pdf.save();
}
