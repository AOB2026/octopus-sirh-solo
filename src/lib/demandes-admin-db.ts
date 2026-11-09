import { and, asc, count, desc, eq } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { collaborateurs, demandesAdmin, journalAudit } from "@/db/schema";
import type { Acteur } from "./gta-db";
import { genererDocument } from "./adp-db";
import { notifier, utilisateursDeCollaborateurs, utilisateursRH } from "./notifications-db";
import { MAX_EN_ATTENTE_PAR_TYPE, TYPES_DEMANDE, estType, validerDemande, validerTraitement } from "./demandes-admin";

type Res<T = object> = ({ ok: true } & T) | { ok: false; erreur: string };
const echec = (erreur: string): { ok: false; erreur: string } => ({ ok: false, erreur });

export async function creerDemandeAdmin(db: Db, a: Acteur, d: { type: string; commentaire: string }): Promise<Res<{ id: number }>> {
  if (a.idCollaborateur === null) return echec("Votre compte n'est rattaché à aucun collaborateur.");
  const err = validerDemande(d.type, d.commentaire); if (err) return echec(err);
  const [{ n }] = await db.select({ n: count() }).from(demandesAdmin).where(and(eq(demandesAdmin.idCollaborateur, a.idCollaborateur), eq(demandesAdmin.type, d.type), eq(demandesAdmin.statut, "soumise")));
  if (n >= MAX_EN_ATTENTE_PAR_TYPE) return echec("Vous avez déjà des demandes de ce type en attente de traitement.");
  const [c] = await db.insert(demandesAdmin).values({ idCollaborateur: a.idCollaborateur, type: d.type, commentaire: d.commentaire.trim() || null }).returning({ id: demandesAdmin.id });
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "demande_admin_creee", objet: String(c.id), detail: { type: d.type } });
  const [moi] = await db.select({ nom: collaborateurs.nom, prenom: collaborateurs.prenom }).from(collaborateurs).where(eq(collaborateurs.idCollaborateur, a.idCollaborateur));
  await notifier(db, await utilisateursRH(db), { titre: "Nouvelle démarche RH à traiter", message: `${moi.prenom} ${moi.nom} : ${TYPES_DEMANDE[d.type as keyof typeof TYPES_DEMANDE].libelle}`, lien: "/demandes" });
  return { ok: true, id: c.id };
}

const colonnes = { d: demandesAdmin, nom: collaborateurs.nom, prenom: collaborateurs.prenom, service: collaborateurs.codeService };
const jointure = (db: Db) => db.select(colonnes).from(demandesAdmin).innerJoin(collaborateurs, eq(collaborateurs.idCollaborateur, demandesAdmin.idCollaborateur));

/** Mes demandes (tous les profils) — jamais celles des autres. */
export async function mesDemandesAdmin(db: Db, a: Acteur) {
  if (a.idCollaborateur === null) return [];
  return jointure(db).where(eq(demandesAdmin.idCollaborateur, a.idCollaborateur)).orderBy(desc(demandesAdmin.creeLe), desc(demandesAdmin.id));
}

/** File de traitement : toutes les demandes (RH uniquement), en attente d'abord. */
export async function fileDemandesAdmin(db: Db, a: Acteur, statut?: string) {
  if (a.role !== "RH_ADMIN") return null;
  const l = await jointure(db).where(statut ? eq(demandesAdmin.statut, statut) : undefined).orderBy(asc(demandesAdmin.creeLe));
  return statut ? l : [...l.filter((x) => x.d.statut === "soumise"), ...l.filter((x) => x.d.statut !== "soumise").reverse()];
}

export async function compterDemandesATraiter(db: Db, a: Acteur): Promise<number> {
  if (a.role !== "RH_ADMIN") return 0;
  const [{ n }] = await db.select({ n: count() }).from(demandesAdmin).where(eq(demandesAdmin.statut, "soumise"));
  return n;
}

export async function traiterDemandeAdmin(db: Db, a: Acteur, id: number, decision: string, reponse: string, ref: string): Promise<Res> {
  if (a.role !== "RH_ADMIN") return echec("Action non autorisée.");
  const [d] = await db.select().from(demandesAdmin).where(eq(demandesAdmin.id, id));
  if (!d) return echec("Demande introuvable.");
  if (d.statut !== "soumise") return echec("Cette demande a déjà été traitée.");
  if (!estType(d.type)) return echec("Type de demande inconnu.");
  const err = validerTraitement(decision, reponse, d.type); if (err) return echec(err);
  let idDocument: number | null = null;
  if (decision === "traitee" && TYPES_DEMANDE[d.type].auto) {
    const g = await genererDocument(db, a, d.idCollaborateur, d.type, ref);
    if (!g.ok) return echec(g.erreur);
    idDocument = g.id;
  }
  const r = await db.update(demandesAdmin).set({ statut: decision, reponse: reponse.trim() || null, idDocument, idTraitant: a.idUtilisateur, traiteLe: new Date() })
    .where(and(eq(demandesAdmin.id, id), eq(demandesAdmin.statut, "soumise"))).returning({ id: demandesAdmin.id });
  if (!r.length) return echec("Cette demande a déjà été traitée.");
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: decision === "traitee" ? "demande_admin_traitee" : "demande_admin_refusee", objet: String(id), detail: { type: d.type, idDocument } });
  await notifier(db, await utilisateursDeCollaborateurs(db, [d.idCollaborateur]), {
    titre: decision === "traitee" ? "Votre démarche RH a été traitée" : "Votre démarche RH a été refusée",
    message: `${TYPES_DEMANDE[d.type].libelle}${decision === "refusee" ? ` — motif : ${reponse.trim()}` : idDocument ? " — le document est dans votre dossier." : ""}`, lien: "/demandes",
  });
  return { ok: true };
}

export async function annulerDemandeAdmin(db: Db, a: Acteur, id: number): Promise<Res> {
  if (a.idCollaborateur === null) return echec("Action non autorisée.");
  const r = await db.update(demandesAdmin).set({ statut: "annulee", traiteLe: new Date() })
    .where(and(eq(demandesAdmin.id, id), eq(demandesAdmin.idCollaborateur, a.idCollaborateur), eq(demandesAdmin.statut, "soumise"))).returning({ id: demandesAdmin.id });
  if (!r.length) return echec("Demande introuvable ou déjà traitée.");
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "demande_admin_annulee", objet: String(id) });
  return { ok: true };
}
