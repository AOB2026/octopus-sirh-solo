/**
 * Lot 73 : documents déjà générés mis à jour (nom Nereis + logo), une seule fois, tracé au journal.
 * Ne touche qu'aux PDF produits par le SIRH (documents « générés » et copies du coffre-fort) ; les fichiers déposés par les salariés restent intacts.
 */
import { and, eq } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { coffreDocuments, documents, journalAudit } from "@/db/schema";
import { mettreAJourPdfExistant } from "./logo-pdf";

export async function mettreAJourDocumentsNereis(db: Db): Promise<{ documents: number; coffre: number } | null> {
  const [deja] = await db.select({ id: journalAudit.id }).from(journalAudit).where(eq(journalAudit.action, "documents_nereis")).limit(1);
  if (deja) return null;
  let nd = 0, nc = 0;
  const ids = await db.select({ id: documents.id }).from(documents).where(and(eq(documents.genere, true), eq(documents.typeMime, "application/pdf")));
  for (const { id } of ids) {
    const [d] = await db.select({ contenu: documents.contenu }).from(documents).where(eq(documents.id, id));
    const r = d ? await mettreAJourPdfExistant(d.contenu, { logoSiAbsent: true }) : null;
    if (r) { await db.update(documents).set({ contenu: Buffer.from(r), tailleOctets: r.length }).where(eq(documents.id, id)); nd++; }
  }
  const cids = await db.select({ id: coffreDocuments.id, categorie: coffreDocuments.categorie }).from(coffreDocuments).where(eq(coffreDocuments.typeMime, "application/pdf"));
  for (const { id, categorie } of cids) {
    const [d] = await db.select({ contenu: coffreDocuments.contenu }).from(coffreDocuments).where(eq(coffreDocuments.id, id));
    const r = d ? await mettreAJourPdfExistant(d.contenu, { logoSiAbsent: ["bulletin", "attestation", "contrat"].includes(categorie) }) : null;
    if (r) { await db.update(coffreDocuments).set({ contenu: Buffer.from(r) }).where(eq(coffreDocuments.id, id)); nc++; }
  }
  await db.insert(journalAudit).values({ idUtilisateur: null, action: "documents_nereis", objet: "documents", detail: { documents: nd, coffre: nc } });
  return { documents: nd, coffre: nc };
}
