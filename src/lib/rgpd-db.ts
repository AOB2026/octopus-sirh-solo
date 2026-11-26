import { ajouterLogo } from "./logo-pdf";
import { createHash } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { PDFDocument, StandardFonts, rgb, type PDFPage } from "pdf-lib";
import type { Db } from "@/db/connect";
import * as S from "@/db/schema";
import { collaborateurs, documents, journalAudit, signaturesDocuments, utilisateurs } from "@/db/schema";
import type { Acteur, Resultat } from "./gta-db";
import type { Entreprise } from "./parametres";
import { getEntreprise } from "./parametres";
import { getPdg } from "./reglement-interieur-db";
import { imageSignature, octetsSignature } from "./signature-image";
import { articlesCharte, ENGAGEMENT, VERSION_CHARTE, DPO } from "./rgpd";
import { frDate } from "./gta";
import { notifier, utilisateursDeCollaborateurs } from "./notifications-db";

/** RGPD (lot 56) : signature électronique (simulée) de la charte, PDF versé au dossier, export des données (portabilité), suivi RH. */
const DOC = "charte_rgpd";
const sûr = (s: string) => s.replace(/[\u00a0\u202f\u2009]/g, " ").replace(/[•●]/g, "*").replace(/[’‘]/g, "'").replace(/[“”«»]/g, '"').replace(/[–—]/g, "-").replace(/[^\x20-\x7e¡-ÿœŒŸšŠžŽ€]/g, "?");

export function empreinteCharte(e: Entreprise): string {
  return createHash("sha256").update(JSON.stringify({ e: e.nom, a: e.adresse, v: VERSION_CHARTE, t: articlesCharte(e.nom), g: ENGAGEMENT })).digest("hex");
}
export type Signataire = { nom: string; fonction: string; signeLe: Date; empreinte: string; image?: string } | null;
export async function genererChartePdf(e: Entreprise, pdg: { nom: string; fonction: string }, sig: Signataire): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(sûr(`Charte de protection des données personnelles - ${e.nom}`)); pdf.setProducer("Octopus SIRH"); pdf.setAuthor(sûr(e.nom));
  const N = await pdf.embedFont(StandardFonts.Helvetica), G = await pdf.embedFont(StandardFonts.HelveticaBold), I = await pdf.embedFont(StandardFonts.HelveticaOblique);
  const W = 595.28, H = 841.89, M = 60, L = W - 2 * M, bleu = rgb(0.1, 0.2, 0.45), gris = rgb(0.38, 0.38, 0.38);
  let page: PDFPage = pdf.addPage([W, H]); let y = H - 64;
  const coupe = (t: string, f = N, s = 10, l = L) => { const r: string[] = []; let k = ""; for (const m of sûr(t).split(/\s+/).filter(Boolean)) { const z = k ? `${k} ${m}` : m; if (f.widthOfTextAtSize(z, s) > l && k) { r.push(k); k = m; } else k = z; } if (k) r.push(k); return r; };
  const place = (h: number) => { if (y - h < 70) { page = pdf.addPage([W, H]); y = H - 64; } };
  const para = (t: string, x = M, l = L, f = N) => { for (const z of coupe(t, f, 10, l)) { place(14); page.drawText(z, { x, y, size: 10, font: f }); y -= 13.5; } y -= 4; };
  page.drawText(sûr(e.nom), { x: M, y, size: 14, font: G, color: bleu }); y -= 15;
  page.drawText(sûr(e.adresse), { x: M, y, size: 9.5, font: N, color: gris }); y -= 8;
  page.drawLine({ start: { x: M, y }, end: { x: M + L, y }, thickness: 1, color: bleu }); y -= 36;
  for (const [t, s] of [["CHARTE DE PROTECTION", 18], ["DES DONNÉES PERSONNELLES", 18]] as const) { page.drawText(sûr(t), { x: (W - G.widthOfTextAtSize(sûr(t), s)) / 2, y, size: s, font: G, color: bleu }); y -= 22; }
  const st = `Version ${VERSION_CHARTE.numero} - date d'application : ${frDate(VERSION_CHARTE.dateApplication)} - responsable du document : Direction des ressources humaines et DPO - annexe au règlement intérieur`;
  for (const z of coupe(st, N, 9)) { page.drawText(z, { x: (W - N.widthOfTextAtSize(z, 9)) / 2, y, size: 9, font: N, color: gris }); y -= 12; }
  y -= 14;
  for (const a of articlesCharte(e.nom)) {
    place(40); for (const z of coupe(a.titre, G, 11.5)) { page.drawText(z, { x: M, y, size: 11.5, font: G, color: bleu }); y -= 16; }
    for (const p of a.paragraphes) para(p);
    for (const p of a.puces ?? []) { const l = coupe(p, N, 10, L - 16); l.forEach((z, i) => { place(14); if (i === 0) page.drawText("-", { x: M + 4, y, size: 10, font: N }); page.drawText(z, { x: M + 16, y, size: 10, font: N }); y -= 13.5; }); }
    if (a.puces) y -= 4;
    for (const p of a.suite ?? []) para(p);
    y -= 6;
  }
  place(60); page.drawText(sûr("Article 17 - Engagement du collaborateur"), { x: M, y, size: 11.5, font: G, color: bleu }); y -= 17;
  for (const p of ENGAGEMENT) para(p);
  place(170); y -= 6;
  const img = sig?.image ? await pdf.embedPng(octetsSignature(sig.image)).catch(() => null) : null;
  const bloc = (x: number, titre: string, lignes: string[], signe: boolean, le?: Date, emp?: string, trace?: typeof img) => {
    page.drawRectangle({ x, y: y - 125, width: 228, height: 125, borderColor: bleu, borderWidth: 0.8, color: rgb(0.96, 0.97, 1) });
    page.drawText(sûr(titre), { x: x + 10, y: y - 16, size: 9, font: G, color: bleu });
    lignes.forEach((l, i) => page.drawText(sûr(l), { x: x + 10, y: y - 31 - i * 12, size: 9.5, font: i === 0 ? G : N }));
    if (signe) {
      if (trace) { const k = Math.min(110 / trace.width, 30 / trace.height); page.drawImage(trace, { x: x + 110, y: y - 92, width: trace.width * k, height: trace.height * k }); }
      else page.drawSvgPath("M0 0 C 10 -18, 20 14, 30 -3 S 48 -16, 56 2 C 64 14, 74 -12, 90 -2", { x: x + 80, y: y - 72, borderColor: rgb(0.08, 0.15, 0.5), borderWidth: 1.3 });
      if (le) page.drawText(sûr(`Signé électroniquement le ${le.toLocaleString("fr-FR", { timeZone: "Europe/Paris" })}`), { x: x + 10, y: y - 98, size: 7.5, font: N, color: gris });
      if (emp) page.drawText(sûr(`Empreinte : ${emp.slice(0, 24)}...`), { x: x + 10, y: y - 109, size: 7, font: N, color: gris });
    } else page.drawText(sûr("En attente de signature"), { x: x + 10, y: y - 100, size: 8.5, font: I, color: gris });
  };
  bloc(M, "Pour la Société", [pdg.nom, pdg.fonction], true);
  bloc(M + L - 228, "Le collaborateur", sig ? [sig.nom, `Fonction : ${sig.fonction}`, `Date : ${sig.signeLe.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })}`, "Mention : « Lu et approuvé »"] : ["Nom et prénom : ________", "Fonction : ________", "Date : ________"], !!sig, sig?.signeLe, sig?.empreinte, img);
  y -= 140;
  pdf.getPages().forEach((p, i, all) => {
    p.drawText(sûr(`${e.nom} - Charte RGPD v${VERSION_CHARTE.numero} - page ${i + 1}/${all.length}`), { x: M, y: 40, size: 8, font: N, color: gris });
    p.drawText(sûr(`DPO : ${DPO.email} - signatures électroniques simulées, sans valeur juridique - entreprise fictive`), { x: M, y: 29, size: 7.5, font: I, color: gris });
  });
  await ajouterLogo(pdf);
  return pdf.save();
}

export async function signatureCharte(db: Db, idCollaborateur: number) {
  const [s] = await db.select().from(signaturesDocuments).where(and(eq(signaturesDocuments.document, DOC), eq(signaturesDocuments.version, VERSION_CHARTE.numero), eq(signaturesDocuments.idCollaborateur, idCollaborateur)));
  return s ?? null;
}

/** Signature électronique : nom et prénom saisis à l'identique + case « lu et approuvé ». Le PDF signé est versé au dossier (catégorie Charte). */
export async function signerCharte(db: Db, a: Acteur, saisie: string | { nom?: string; image?: string }, luEtApprouve: boolean): Promise<Resultat<{ idDocument: number }>> {
  const nomSaisi = typeof saisie === "string" ? saisie : saisie.nom ?? "", image = typeof saisie === "string" ? undefined : imageSignature(saisie.image);
  if (a.idCollaborateur === null) return { ok: false, erreur: "Compte sans dossier salarié." };
  if (await signatureCharte(db, a.idCollaborateur)) return { ok: false, erreur: "Vous avez déjà signé cette version de la charte." };
  const [c] = await db.select().from(collaborateurs).where(eq(collaborateurs.idCollaborateur, a.idCollaborateur));
  const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
  if (!image && norm(nomSaisi) !== norm(`${c.prenom} ${c.nom}`) && norm(nomSaisi) !== norm(`${c.nom} ${c.prenom}`)) return { ok: false, erreur: typeof saisie === "string" ? "Saisissez vos prénom et nom tels qu'ils figurent dans votre dossier." : "Signez dans le cadre (souris ou doigt)." };
  if (!luEtApprouve) return { ok: false, erreur: "Cochez « Lu et approuvé » pour signer." };
  const e = await getEntreprise(db), signeLe = new Date(), empreinte = empreinteCharte(e);
  const pdf = await genererChartePdf(e, await getPdg(db), { nom: `${c.prenom} ${c.nom}`, fonction: c.intitulePoste, signeLe, empreinte, image });
  const [doc] = await db.insert(documents).values({ idCollaborateur: c.idCollaborateur, categorie: "Charte", nomFichier: `charte-rgpd-${VERSION_CHARTE.numero}-signee.pdf`, typeMime: "application/pdf", tailleOctets: pdf.length, contenu: Buffer.from(pdf), dateDocument: signeLe.toISOString().slice(0, 10), genere: true, idDeposant: a.idUtilisateur }).returning({ id: documents.id });
  await db.insert(signaturesDocuments).values({ document: DOC, version: VERSION_CHARTE.numero, idCollaborateur: c.idCollaborateur, idUtilisateur: a.idUtilisateur, nomSaisi: (nomSaisi.trim() || `${c.prenom} ${c.nom}`).slice(0, 120), empreinte, image: image ?? null, idDocument: doc.id, signeLe });
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "charte_rgpd_signee", objet: VERSION_CHARTE.numero, detail: { empreinte: empreinte.slice(0, 16) } });
  return { ok: true, idDocument: doc.id };
}

export async function suiviSignatures(db: Db, a: Acteur) {
  if (a.role !== "RH_ADMIN") return null;
  const actifs = await db.select({ id: collaborateurs.idCollaborateur, prenom: collaborateurs.prenom, nom: collaborateurs.nom, service: collaborateurs.codeService }).from(collaborateurs).where(eq(collaborateurs.statut, "en_poste"));
  const sig = new Map((await db.select().from(signaturesDocuments).where(and(eq(signaturesDocuments.document, DOC), eq(signaturesDocuments.version, VERSION_CHARTE.numero)))).map((s) => [s.idCollaborateur, s]));
  return { total: actifs.length, signes: actifs.filter((x) => sig.has(x.id)).length, nonSignes: actifs.filter((x) => !sig.has(x.id)), derniers: [...sig.values()].sort((x, y) => +y.signeLe - +x.signeLe).slice(0, 10) };
}

export async function relancerNonSignataires(db: Db, a: Acteur): Promise<Resultat<{ n: number }>> {
  const s = await suiviSignatures(db, a); if (!s) return { ok: false, erreur: "Réservé à la RH." };
  const ids = await utilisateursDeCollaborateurs(db, s.nonSignes.map((x) => x.id));
  await notifier(db, ids, { titre: "Charte RGPD à signer", message: "Merci de prendre connaissance de la charte de protection des données et de la signer.", lien: "/rgpd" });
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "charte_rgpd_relance", objet: VERSION_CHARTE.numero, detail: { n: ids.length } });
  return { ok: true, n: ids.length };
}

/** Portabilité (art. 20) et droit d'accès (art. 15) : export structuré des données de la personne connectée. Les mots de passe ne sont jamais exportés. */
export async function exporterMesDonnees(db: Db, a: Acteur): Promise<Record<string, unknown>> {
  const id = a.idCollaborateur;
  const [u] = await db.select({ email: utilisateurs.email, role: utilisateurs.role, creeLe: utilisateurs.creeLe }).from(utilisateurs).where(eq(utilisateurs.id, a.idUtilisateur));
  const sansContenu = (l: Record<string, unknown>[]) => l.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== "contenu" && k !== "justificatif")));
  const out: Record<string, unknown> = {
    _information: "Export de vos données personnelles (articles 15 et 20 du RGPD). Les fichiers (documents) sont listés sans leur contenu : téléchargez-les depuis votre dossier. Responsable de traitement : l'employeur ; contact : " + DPO.email,
    _genereLe: new Date().toISOString(), compte: u,
  };
  if (id !== null) {
    out.dossier = await db.select().from(S.collaborateurs).where(eq(S.collaborateurs.idCollaborateur, id));
    out.informationsPersonnelles = await db.select().from(S.infosPersonnelles).where(eq(S.infosPersonnelles.idCollaborateur, id));
    out.absences = await db.select().from(S.demandesAbsence).where(eq(S.demandesAbsence.idCollaborateur, id));
    out.documents = sansContenu(await db.select().from(documents).where(eq(documents.idCollaborateur, id)));
    out.declarations = sansContenu(await db.select().from(S.declarations).where(eq(S.declarations.idCollaborateur, id)));
    out.mobilite = await db.select().from(S.mobiliteChoix).where(eq(S.mobiliteChoix.idCollaborateur, id));
    out.formations = await db.select().from(S.formationInscriptions).where(eq(S.formationInscriptions.idCollaborateur, id));
    out.signatures = await db.select().from(signaturesDocuments).where(eq(signaturesDocuments.idCollaborateur, id));
  }
  out.preferences = await db.select().from(S.preferencesUtilisateurs).where(eq(S.preferencesUtilisateurs.idUtilisateur, a.idUtilisateur));
  out.journalDeMesActions = await db.select({ action: journalAudit.action, objet: journalAudit.objet, le: journalAudit.creeLe }).from(journalAudit).where(eq(journalAudit.idUtilisateur, a.idUtilisateur)).orderBy(desc(journalAudit.creeLe)).limit(500);
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "rgpd_export_donnees", objet: String(id ?? ""), detail: {} });
  return out;
}
