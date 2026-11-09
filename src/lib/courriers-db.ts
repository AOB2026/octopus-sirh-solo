import { and, asc, count, desc, eq, ilike, inArray, or, type SQL } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { collaborateurs, documents, journalAudit, modelesCourrier } from "@/db/schema";
import type { Acteur } from "./gta-db";
import { getEntreprise } from "./parametres";
import { MODELES_DEFAUT, rendre, validerModele, valeursCollaborateur, type Libres } from "./courriers";
import { genererCourrierPdf } from "./courriers-pdf";

type Res<T = object> = ({ ok: true } & T) | { ok: false; erreur: string };
const echec = (erreur: string): { ok: false; erreur: string } => ({ ok: false, erreur });
const rh = (a: Acteur) => a.role === "RH_ADMIN";
export const MAX_PAR_LOT = 200;

/** Crée les modèles fournis s'ils n'existent pas (idempotent ; ne touche jamais un modèle déjà modifié). */
export async function assurerModelesDefaut(db: Db): Promise<number> {
  const r = await db.insert(modelesCourrier).values(MODELES_DEFAUT.map((m) => ({ ...m, systeme: true }))).onConflictDoNothing({ target: modelesCourrier.code }).returning({ id: modelesCourrier.id });
  return r.length;
}

export async function listerModeles(db: Db, a: Acteur) {
  if (!rh(a)) return [];
  return db.select().from(modelesCourrier).orderBy(desc(modelesCourrier.systeme), asc(modelesCourrier.libelle));
}
export async function getModele(db: Db, a: Acteur, id: number) {
  if (!rh(a)) return null;
  const [m] = await db.select().from(modelesCourrier).where(eq(modelesCourrier.id, id));
  return m ?? null;
}

export async function enregistrerModele(db: Db, a: Acteur, d: { id?: number; libelle: string; objet: string; corps: string }): Promise<Res<{ id: number }>> {
  if (!rh(a)) return echec("Action non autorisée.");
  const err = validerModele(d); if (err) return echec(err);
  const v = { libelle: d.libelle.trim(), objet: d.objet.trim(), corps: d.corps.replace(/\r\n/g, "\n").trim(), modifieLe: new Date() };
  if (d.id) {
    const r = await db.update(modelesCourrier).set(v).where(eq(modelesCourrier.id, d.id)).returning({ id: modelesCourrier.id });
    if (!r.length) return echec("Modèle introuvable.");
    await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "modele_courrier_modifie", objet: String(d.id) });
    return { ok: true, id: d.id };
  }
  const [c] = await db.insert(modelesCourrier).values({ ...v, code: `perso-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}` }).returning({ id: modelesCourrier.id });
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "modele_courrier_cree", objet: String(c.id) });
  return { ok: true, id: c.id };
}

export async function supprimerModele(db: Db, a: Acteur, id: number): Promise<Res> {
  if (!rh(a)) return echec("Action non autorisée.");
  const m = await getModele(db, a, id);
  if (!m) return echec("Modèle introuvable.");
  if (m.systeme) return echec("Un modèle fourni par défaut ne peut pas être supprimé ; vous pouvez le modifier.");
  await db.delete(modelesCourrier).where(eq(modelesCourrier.id, id));
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "modele_courrier_supprime", objet: String(id) });
  return { ok: true };
}

async function rendu(db: Db, idModele: number, c: typeof collaborateurs.$inferSelect, libres: Libres, ref: string) {
  const [m] = await db.select().from(modelesCourrier).where(eq(modelesCourrier.id, idModele));
  if (!m) return null;
  const e = await getEntreprise(db);
  const val = valeursCollaborateur(c, e, libres, ref);
  const objet = rendre(m.objet, val), corps = rendre(m.corps, val);
  return { m, e, objet, pdf: await genererCourrierPdf({ objet, corps, destinataire: val.nom_complet, ref }, e) };
}

/** Aperçu PDF d'un modèle pour un collaborateur, sans archivage. */
export async function apercuCourrier(db: Db, a: Acteur, idModele: number, idCollaborateur: number, libres: Libres, ref: string): Promise<Uint8Array | null> {
  if (!rh(a)) return null;
  const [c] = await db.select().from(collaborateurs).where(eq(collaborateurs.idCollaborateur, idCollaborateur));
  if (!c) return null;
  return (await rendu(db, idModele, c, libres, ref))?.pdf ?? null;
}

/** Génère le courrier pour chaque collaborateur choisi et l'archive dans son dossier (catégorie « Courrier »). */
export async function genererCourriers(db: Db, a: Acteur, idModele: number, ids: number[], libres: Libres, ref: string): Promise<Res<{ crees: number }>> {
  if (!rh(a)) return echec("Action non autorisée.");
  const uniques = [...new Set(ids)].filter((x) => Number.isInteger(x));
  if (!uniques.length) return echec("Sélectionnez au moins un collaborateur.");
  if (uniques.length > MAX_PAR_LOT) return echec(`Maximum ${MAX_PAR_LOT} courriers par génération.`);
  const [m] = await db.select().from(modelesCourrier).where(eq(modelesCourrier.id, idModele));
  if (!m) return echec("Modèle introuvable.");
  const cs = await db.select().from(collaborateurs).where(inArray(collaborateurs.idCollaborateur, uniques));
  if (!cs.length) return echec("Aucun collaborateur trouvé.");
  let crees = 0;
  for (const c of cs) {
    const r = await rendu(db, idModele, c, libres, ref);
    if (!r) continue;
    const nom = `${m.libelle} - ${c.prenom} ${c.nom} - ${ref}.pdf`.replace(/[\\/"\r\n]/g, "_");
    const contenu = Buffer.from(r.pdf);
    const [d] = await db.insert(documents).values({ idCollaborateur: c.idCollaborateur, categorie: "Courrier", nomFichier: nom, typeMime: "application/pdf", tailleOctets: contenu.length, contenu, dateDocument: ref, genere: true, idDeposant: a.idUtilisateur }).returning({ id: documents.id });
    await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "courrier_genere", objet: String(d.id), detail: { modele: m.code, idCollaborateur: c.idCollaborateur } });
    crees++;
  }
  return { ok: true, crees };
}

export const PAR_PAGE_BIBLIOTHEQUE = 25;
/** Bibliothèque : tous les documents de l'entreprise (sans leur contenu), filtrables. Réservée aux RH. */
export async function bibliotheque(db: Db, a: Acteur, f: { q?: string; categorie?: string; service?: string; genere?: boolean; page?: number }) {
  if (!rh(a)) return null;
  const motif = f.q?.trim() ? `%${f.q.trim().replace(/[%_]/g, "")}%` : null;
  const cond: (SQL | undefined)[] = [
    f.categorie ? eq(documents.categorie, f.categorie) : undefined, f.service ? eq(collaborateurs.codeService, f.service) : undefined,
    f.genere === undefined ? undefined : eq(documents.genere, f.genere),
    motif ? or(ilike(collaborateurs.nom, motif), ilike(collaborateurs.prenom, motif), ilike(documents.nomFichier, motif)) : undefined,
  ];
  const where = and(...cond);
  const [{ total }] = await db.select({ total: count() }).from(documents).innerJoin(collaborateurs, eq(collaborateurs.idCollaborateur, documents.idCollaborateur)).where(where);
  const page = Math.max(1, f.page ?? 1);
  const lignes = await db.select({ id: documents.id, nomFichier: documents.nomFichier, categorie: documents.categorie, genere: documents.genere, taille: documents.tailleOctets, creeLe: documents.creeLe, idCollaborateur: documents.idCollaborateur, nom: collaborateurs.nom, prenom: collaborateurs.prenom, service: collaborateurs.codeService })
    .from(documents).innerJoin(collaborateurs, eq(collaborateurs.idCollaborateur, documents.idCollaborateur)).where(where)
    .orderBy(desc(documents.creeLe), desc(documents.id)).limit(PAR_PAGE_BIBLIOTHEQUE).offset((page - 1) * PAR_PAGE_BIBLIOTHEQUE);
  return { total, page, pages: Math.max(1, Math.ceil(total / PAR_PAGE_BIBLIOTHEQUE)), lignes };
}
