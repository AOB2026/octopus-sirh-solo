/**
 * Lot 73 : logo de l'entreprise (Nereis) sur tous les documents PDF, et mise à jour du nom de l'entreprise
 * dans les PDF déjà générés (ancien nom « Octopus Distribution / Logistique »).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { PDFArray, PDFDocument, PDFName, PDFRawStream, PDFRef, decodePDFRawStream, type PDFPage } from "pdf-lib";

let cache: Uint8Array | null | undefined;
/** Octets du logo (public/nereis-logo.png) ; null si absent (le document est alors produit sans logo). */
export function octetsLogo(): Uint8Array | null {
  if (cache !== undefined) return cache;
  try { cache = new Uint8Array(readFileSync(path.join(process.cwd(), "public", "nereis-logo.png"))); } catch { cache = null; }
  return cache;
}

/** Proportions du logo (largeur / hauteur). */
export const RATIO_LOGO = 900 / 468;

/** Place le logo en haut à droite de chaque page (dans la marge haute, sans toucher le contenu). */
export async function ajouterLogo(pdf: PDFDocument, opt: { hauteur?: number; marge?: number; pages?: PDFPage[] } = {}): Promise<void> {
  const o = octetsLogo(); if (!o) return;
  const img = await pdf.embedPng(o);
  const h = opt.hauteur ?? 26, w = h * (img.width / img.height), m = opt.marge ?? 34;
  for (const p of opt.pages ?? pdf.getPages()) {
    const { width, height } = p.getSize();
    p.drawImage(img, { x: width - m - w, y: height - 10 - h, width: w, height: h });
  }
}

const REMPLACEMENTS: [string, string][] = [
  ["Octopus Distribution (société fictive)", "Nereis (société fictive)"],
  ["Octopus Distribution", "Nereis Distribution"], ["Octopus Logistique", "Nereis Logistique"],
  ["OCTOPUS DISTRIBUTION (SOCIÉTÉ FICTIVE)", "NEREIS (SOCIÉTÉ FICTIVE)"], ["OCTOPUS DISTRIBUTION", "NEREIS DISTRIBUTION"], ["OCTOPUS LOGISTIQUE", "NEREIS LOGISTIQUE"],
];
const latin1 = (b: Uint8Array) => Buffer.from(b).toString("latin1");
const remplacerTexte = (s: string) => REMPLACEMENTS.reduce((t, [a, b]) => t.split(a).join(b), s);

/** Remplace l'ancien nom dans les chaînes de texte d'un flux de contenu PDF (chaînes hexadécimales et littérales). */
export function remplacerDansFlux(flux: string): { flux: string; n: number } {
  let n = 0;
  const hex = flux.replace(/<([0-9A-Fa-f\s]+)>/g, (m, h: string) => {
    const brut = h.replace(/\s/g, ""); if (brut.length % 2) return m;
    const t = Buffer.from(brut, "hex").toString("latin1"), r = remplacerTexte(t);
    if (r === t) return m; n++;
    return "<" + Buffer.from(r, "latin1").toString("hex").toUpperCase() + ">";
  });
  const lit = hex.replace(/\((?:\\.|[^\\)])*\)/g, (m) => { const r = remplacerTexte(m); if (r !== m) n++; return r; });
  return { flux: lit, n };
}

/**
 * Met à jour un PDF déjà généré : nouveau nom de l'entreprise dans le texte et les métadonnées, logo ajouté.
 * Renvoie null si le document n'a pas besoin d'être modifié (déjà à jour ou illisible).
 */
export async function mettreAJourPdfExistant(octets: Uint8Array, opt: { logo?: boolean; logoSiAbsent?: boolean } = {}): Promise<Uint8Array | null> {
  let pdf: PDFDocument;
  try { pdf = await PDFDocument.load(octets, { updateMetadata: false }); } catch { return null; }
  let n = 0;
  for (const p of pdf.getPages()) {
    const c = p.node.get(PDFName.of("Contents"));
    const refs: PDFRef[] = c instanceof PDFArray ? c.asArray().filter((x): x is PDFRef => x instanceof PDFRef) : c instanceof PDFRef ? [c] : [];
    for (const ref of refs) {
      const s = pdf.context.lookup(ref);
      if (!(s instanceof PDFRawStream)) continue;
      let texte: string;
      try { texte = latin1(decodePDFRawStream(s).decode()); } catch { continue; }
      const r = remplacerDansFlux(texte);
      if (!r.n) continue;
      n += r.n;
      pdf.context.assign(ref, pdf.context.flateStream(Buffer.from(r.flux, "latin1")));
    }
  }
  for (const [lire, ecrire] of [[() => pdf.getTitle(), (v: string) => pdf.setTitle(v)], [() => pdf.getAuthor(), (v: string) => pdf.setAuthor(v)], [() => pdf.getSubject(), (v: string) => pdf.setSubject(v)]] as const) {
    const v = lire(); if (v && remplacerTexte(v) !== v) { ecrire(remplacerTexte(v)); n++; }
  }
  const ajout = opt.logo !== false && !aDejaLogo(pdf) && (n > 0 || !!opt.logoSiAbsent);
  if (!n && !ajout) return null;
  if (ajout) await ajouterLogo(pdf);
  return pdf.save();
}

/** Le logo est-il déjà présent (image de 900 × 468 pixels sur la première page) ? */
export function aDejaLogo(pdf: PDFDocument): boolean {
  const p = pdf.getPages()[0]; if (!p) return true;
  // Comparaisons « par la forme » (et non instanceof) : le document peut venir d'une autre copie de pdf-lib.
  const xo = p.node.Resources()?.get(PDFName.of("XObject")) as unknown as { values?: () => unknown[] } | undefined;
  const dict = xo && typeof xo.values === "function" ? xo : (xo ? pdf.context.lookup(xo as never) as unknown as { values?: () => unknown[] } : undefined);
  if (!dict || typeof dict.values !== "function") return false;
  return dict.values().some((v) => {
    const o = (v && typeof (v as { objectNumber?: number }).objectNumber === "number" ? pdf.context.lookup(v as never) : v) as { dict?: { get: (n: PDFName) => unknown } } | undefined;
    const d = o?.dict; return !!d && String(d.get(PDFName.of("Width"))) === "900" && String(d.get(PDFName.of("Height"))) === "468";
  });
}
