import { and, eq, inArray, sql } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { collaborateurs, documents, journalAudit, parametres, signaturesDocuments, utilisateurs } from "@/db/schema";
import { createHash } from "node:crypto";
import { getEntreprise } from "./parametres";
import { imageSignature } from "./signature-image";
import type { Resultat } from "./gta-db";
import type { Acteur } from "./gta-db";
import { genererReglementPdf, PDG_DEFAUT, VERSION_RI } from "./reglement-interieur";

/** Signataire du règlement intérieur : paramètres « entreprise_pdg » et « entreprise_pdg_fonction », sinon valeur fictive par défaut. */
export async function getPdg(db: Db): Promise<{ nom: string; fonction: string }> {
  const l = await db.select().from(parametres).where(inArray(parametres.cle, ["entreprise_pdg", "entreprise_pdg_fonction"]));
  const m = new Map(l.map((x) => [x.cle, x.valeur]));
  return { nom: m.get("entreprise_pdg") || PDG_DEFAUT.nom, fonction: m.get("entreprise_pdg_fonction") || PDG_DEFAUT.fonction };
}
const OBJ = `RI-${VERSION_RI.numero}`;
/** Accusé de prise de connaissance, tracé dans le journal (une fois par version). */
export async function aPrisConnaissance(db: Db, a: Acteur): Promise<Date | null> {
  const [r] = await db.select({ le: journalAudit.creeLe }).from(journalAudit).where(and(eq(journalAudit.action, "ri_pris_connaissance"), eq(journalAudit.objet, OBJ), eq(journalAudit.idUtilisateur, a.idUtilisateur))).limit(1);
  return r?.le ?? null;
}
export async function prendreConnaissance(db: Db, a: Acteur): Promise<void> {
  if (await aPrisConnaissance(db, a)) return;
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "ri_pris_connaissance", objet: OBJ, detail: { version: VERSION_RI.numero } });
}
export async function tauxPriseConnaissance(db: Db): Promise<{ lus: number; total: number }> {
  const [l] = await db.select({ n: sql<number>`count(distinct ${journalAudit.idUtilisateur})` }).from(journalAudit).where(and(eq(journalAudit.action, "ri_pris_connaissance"), eq(journalAudit.objet, OBJ)));
  const [t] = await db.select({ n: sql<number>`count(*)` }).from(utilisateurs).where(eq(utilisateurs.actif, true));
  return { lus: Number(l.n), total: Number(t.n) };
}

/** Lot 71 : signature manuscrite du règlement intérieur (souris ou doigt) ; l'exemplaire signé est classé dans le dossier du salarié. */
export async function signatureReglement(db: Db, idCollaborateur: number) {
  const [s] = await db.select().from(signaturesDocuments).where(and(eq(signaturesDocuments.document, "reglement_interieur"), eq(signaturesDocuments.version, VERSION_RI.numero), eq(signaturesDocuments.idCollaborateur, idCollaborateur)));
  return s ?? null;
}
export async function signerReglement(db: Db, a: Acteur, image: unknown, lu: boolean): Promise<Resultat<{ idDocument: number }>> {
  if (a.idCollaborateur === null) return { ok: false, erreur: "Compte sans dossier salarié." };
  if (await signatureReglement(db, a.idCollaborateur)) return { ok: false, erreur: "Vous avez déjà signé cette version du règlement intérieur." };
  const img = imageSignature(image);
  if (!img) return { ok: false, erreur: "Signez dans le cadre (souris ou doigt)." };
  if (!lu) return { ok: false, erreur: "Cochez « Lu et pris connaissance » pour signer." };
  const [c] = await db.select().from(collaborateurs).where(eq(collaborateurs.idCollaborateur, a.idCollaborateur));
  const e = await getEntreprise(db), le = new Date();
  const pdf = await genererReglementPdf(e, await getPdg(db), `${c.prenom} ${c.nom}`, le, { nom: `${c.prenom} ${c.nom}`, fonction: c.intitulePoste, le, image: img });
  const [doc] = await db.insert(documents).values({ idCollaborateur: c.idCollaborateur, categorie: "Charte", nomFichier: `reglement-interieur-${VERSION_RI.numero}-signe.pdf`, typeMime: "application/pdf", tailleOctets: pdf.length, contenu: Buffer.from(pdf), dateDocument: le.toISOString().slice(0, 10), genere: true, idDeposant: a.idUtilisateur }).returning({ id: documents.id });
  const empreinte = createHash("sha256").update(img).digest("hex");
  await db.insert(signaturesDocuments).values({ document: "reglement_interieur", version: VERSION_RI.numero, idCollaborateur: c.idCollaborateur, idUtilisateur: a.idUtilisateur, nomSaisi: `${c.prenom} ${c.nom}`, empreinte, image: img, idDocument: doc.id, signeLe: le });
  await prendreConnaissance(db, a);
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "ri_signe", objet: OBJ, detail: { idDocument: doc.id } });
  return { ok: true, idDocument: doc.id };
}

/**
 * Lot 80 : régénère les exemplaires signés déjà classés (encarts de signature qui débordaient), avec la signature, la date et
 * le nom d'origine. Le document du dossier et sa copie dans le coffre-fort sont mis à jour. Une seule fois, tracé au journal.
 */
export async function regenererReglementsSignes(db: Db): Promise<number> {
  const [fait] = await db.select({ id: journalAudit.id }).from(journalAudit).where(eq(journalAudit.action, "ri_signes_regeneres_lot80")).limit(1);
  if (fait) return 0;
  const { coffreDocuments } = await import("@/db/schema");
  const sigs = await db.select().from(signaturesDocuments).where(eq(signaturesDocuments.document, "reglement_interieur"));
  const e = await getEntreprise(db), pdg = await getPdg(db);
  let n = 0;
  for (const s of sigs) {
    if (!s.idDocument || s.version !== VERSION_RI.numero) continue;
    const [c] = await db.select().from(collaborateurs).where(eq(collaborateurs.idCollaborateur, s.idCollaborateur));
    if (!c) continue;
    const pdf = Buffer.from(await genererReglementPdf(e, pdg, s.nomSaisi, s.signeLe, { nom: s.nomSaisi, fonction: c.intitulePoste, le: s.signeLe, image: s.image ?? undefined }));
    await db.update(documents).set({ contenu: pdf, tailleOctets: pdf.length }).where(eq(documents.id, s.idDocument));
    await db.update(coffreDocuments).set({ contenu: pdf }).where(eq(coffreDocuments.source, `document:${s.idDocument}`));
    n++;
  }
  await db.insert(journalAudit).values({ idUtilisateur: null, action: "ri_signes_regeneres_lot80", objet: String(n) });
  return n;
}
