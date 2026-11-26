import { ajouterLogo } from "./logo-pdf";
import { PDFDocument, StandardFonts, degrees, rgb, type PDFPage } from "pdf-lib";
import type { contratsEmbauche, postes } from "@/db/schema";
import type { Entreprise } from "./parametres";
import { articlesContrat } from "./entree";

const sûr = (s: string) => s.replace(/[\u00a0\u202f\u2009]/g, " ").replace(/[•●]/g, "*").replace(/[’‘]/g, "'").replace(/[“”«»]/g, '"').replace(/[–—]/g, "-").replace(/[^\x20-\x7e¡-ÿœŒŸšŠžŽ€]/g, "?");

/** Contrat de travail (modèle simplifié, entreprise fictive) avec le circuit de signature : RRH puis salarié (signatures électroniques simulées). */
/** `apercu` : filigrane « projet » tant que le contrat n'est pas signé. */
export async function genererContratPdf(c: typeof contratsEmbauche.$inferSelect, p: typeof postes.$inferSelect & { managerNom?: string }, e: Entreprise, apercu = false): Promise<Uint8Array> {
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
  const titre = articlesContrat(c, p, e).titre;
  page.drawText(sûr(titre), { x: (W - G.widthOfTextAtSize(sûr(titre), 15)) / 2, y, size: 15, font: G, color: bleu }); y -= 30;
  const t = articlesContrat(c, p, e);
  para(t.preambule);
  for (const a of t.articles) { place(40); page.drawText(sûr(a.titre), { x: M, y, size: 11.5, font: G, color: bleu }); y -= 17; para(a.texte); }
  // Signatures
  place(150); y -= 6;
  const rrh = [...c.etapes].reverse().find((x) => x.decision === "signé (RRH)");
  const imgSal = c.signatureSalarie?.image ? await pdf.embedPng(Buffer.from(c.signatureSalarie.image.split(",")[1], "base64")).catch(() => null) : null;
  const bloc = (x: number, titreB: string, nom: string, le: string | undefined, empreinte?: string, img?: Awaited<ReturnType<typeof pdf.embedPng>> | null) => {
    page.drawRectangle({ x, y: y - 105, width: 225, height: 105, borderColor: bleu, borderWidth: 0.8, color: rgb(0.96, 0.97, 1) });
    page.drawText(sûr(titreB), { x: x + 10, y: y - 16, size: 9, font: G, color: bleu });
    page.drawText(sûr(nom), { x: x + 10, y: y - 31, size: 10.5, font: G });
    if (le) {
      if (img) { const k = Math.min(150 / img.width, 38 / img.height); page.drawImage(img, { x: x + 10, y: y - 72, width: img.width * k, height: img.height * k }); }
      else page.drawSvgPath("M0 0 C 10 -18, 20 14, 30 -3 S 48 -16, 56 2 C 64 14, 74 -12, 90 -2", { x: x + 70, y: y - 50, borderColor: rgb(0.08, 0.15, 0.5), borderWidth: 1.3 });
      page.drawText(sûr(`Signé électroniquement le ${new Date(le).toLocaleString("fr-FR", { timeZone: "Europe/Paris" })}`), { x: x + 10, y: y - 80, size: 7.5, font: N, color: gris });
      if (empreinte) page.drawText(sûr(`Empreinte : ${empreinte.slice(0, 20)}...`), { x: x + 10, y: y - 90, size: 7, font: N, color: gris });
    } else page.drawText(sûr("En attente de signature"), { x: x + 10, y: y - 80, size: 8, font: I, color: gris });
  };
  bloc(M, "Pour l'employeur (RRH)", rrh?.nom ?? "", rrh?.le);
  bloc(M + L - 225, "Le salarié, « lu et approuvé »", `${c.prenom} ${c.nom}`, c.signatureSalarie?.le, c.signatureSalarie?.empreinte, imgSal);
  y -= 125;
  if (apercu) pdf.getPages().forEach((pg) => pg.drawText("PROJET", { x: 150, y: 380, size: 110, font: G, color: rgb(0.85, 0.88, 0.95), rotate: degrees(35), opacity: 0.6 }));
  pdf.getPages().forEach((pg, i, all) => pg.drawText(sûr(`Contrat ${p.code} - ${c.prenom} ${c.nom} - page ${i + 1}/${all.length} - signatures électroniques simulées, sans valeur juridique - entreprise fictive`), { x: M, y: 34, size: 7.5, font: I, color: gris }));
  await ajouterLogo(pdf);
  return pdf.save();
}
