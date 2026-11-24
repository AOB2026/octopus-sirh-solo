import { and, asc, eq, inArray, isNotNull } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { collaborateurs, journalAudit, offboardingTaches } from "@/db/schema";
import type { Acteur } from "./gta-db";
import { avancement, procedureSortie, tachesDepart, tachesProcedure } from "./offboarding";
import { ancienneteEnMois } from "./gta";
import { csp } from "./organisation";

type Res<T = object> = ({ ok: true } & T) | { ok: false; erreur: string };
const echec = (erreur: string): { ok: false; erreur: string } => ({ ok: false, erreur });

/** Crée la checklist de départ (une seule fois par collaborateur). */
/** Lot 70 : la checklist dépend du motif (tâches légales, administratives, paie, matériel, accès, humaines). */
export async function creerChecklistDepart(db: Db, idCollaborateur: number, dateSortie: string, motif?: string): Promise<number> {
  const deja = await db.select({ id: offboardingTaches.id }).from(offboardingTaches).where(eq(offboardingTaches.idCollaborateur, idCollaborateur)).limit(1);
  if (deja.length) return 0;
  const [c] = motif ? await db.select().from(collaborateurs).where(eq(collaborateurs.idCollaborateur, idCollaborateur)) : [];
  const l: { libelle: string; responsable: string; echeance: string; categorie?: string }[] = c && motif
    ? tachesProcedure(procedureSortie(motif, csp(c.niveauClassification), ancienneteEnMois(c.dateEmbauche, dateSortie)), dateSortie) : tachesDepart(dateSortie);
  await db.insert(offboardingTaches).values(l.map((t) => ({ idCollaborateur, ...t })));
  return l.length;
}
export async function supprimerChecklistDepart(db: Db, idCollaborateur: number): Promise<void> {
  await db.delete(offboardingTaches).where(eq(offboardingTaches.idCollaborateur, idCollaborateur));
}

async function estManagerDe(db: Db, a: Acteur, idCollaborateur: number) {
  if (a.role !== "MANAGER" || a.idCollaborateur === null || a.idCollaborateur === idCollaborateur) return false;
  const [c] = await db.select({ m: collaborateurs.idManager }).from(collaborateurs).where(eq(collaborateurs.idCollaborateur, idCollaborateur));
  return c?.m === a.idCollaborateur;
}

/** Checklist d'un départ : RH et manager direct. */
export async function checklistDepart(db: Db, a: Acteur, idCollaborateur: number) {
  if (a.role !== "RH_ADMIN" && !(await estManagerDe(db, a, idCollaborateur))) return [];
  return db.select().from(offboardingTaches).where(eq(offboardingTaches.idCollaborateur, idCollaborateur)).orderBy(asc(offboardingTaches.id));
}

/** Coche ou décoche une tâche : les RH toutes, le manager direct celles qui lui sont attribuées. */
export async function cocherTache(db: Db, a: Acteur, id: number, fait: boolean, ref: string): Promise<Res> {
  const [t] = await db.select().from(offboardingTaches).where(eq(offboardingTaches.id, id));
  if (!t) return echec("Tâche introuvable.");
  const droit = a.role === "RH_ADMIN" || (t.responsable === "Manager" && (await estManagerDe(db, a, t.idCollaborateur)));
  if (!droit) return echec("Action non autorisée.");
  await db.update(offboardingTaches).set({ fait, faitLe: fait ? ref : null }).where(eq(offboardingTaches.id, id));
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "offboarding_tache", objet: String(id), detail: { fait, libelle: t.libelle } });
  return { ok: true };
}

/** Suivi des départs (RH) : sorties déclarées, avec avancement de la checklist, et contrats échus non traités. */
export async function suiviSorties(db: Db, a: Acteur, ref: string) {
  if (a.role !== "RH_ADMIN") return null;
  const partants = await db.select().from(collaborateurs).where(isNotNull(collaborateurs.dateSortie)).orderBy(asc(collaborateurs.dateSortie));
  const taches = partants.length ? await db.select().from(offboardingTaches).where(inArray(offboardingTaches.idCollaborateur, partants.map((p) => p.idCollaborateur))) : [];
  const lignes = partants.map((p) => ({ id: p.idCollaborateur, nom: p.nom, prenom: p.prenom, service: p.codeService, poste: p.intitulePoste, contrat: p.typeContrat, dateFinContrat: p.dateFinContrat, dateSortie: p.dateSortie!, motif: p.motifSortie ?? "", ...avancement(taches.filter((t) => t.idCollaborateur === p.idCollaborateur), ref) }));
  const echus = await db.select({ id: collaborateurs.idCollaborateur, nom: collaborateurs.nom, prenom: collaborateurs.prenom, service: collaborateurs.codeService, type: collaborateurs.typeContrat, fin: collaborateurs.dateFinContrat })
    .from(collaborateurs).where(and(isNotNull(collaborateurs.dateFinContrat), eq(collaborateurs.statut, "en_poste")));
  const contratsEchus = echus.filter((e) => e.fin !== null && e.fin <= ref && ["CDD", "Stage", "Alternance", "Freelance"].includes(e.type)).sort((x, y) => (x.fin! < y.fin! ? 1 : -1)).filter((e) => !partants.some((p) => p.idCollaborateur === e.id));
  return { aVenir: lignes.filter((l) => l.dateSortie > ref), effectues: lignes.filter((l) => l.dateSortie <= ref).reverse(), contratsEchus };
}
