import { and, desc, eq } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { journalAudit, recetteCampagnes, recetteResultats, utilisateurs } from "@/db/schema";
import type { Acteur, Resultat } from "./gta-db";
import { casParCode, STATUTS_RECETTE, synthese } from "./cahiers-recette";
import { estRecette } from "./environnement";

const rh = (a: Acteur) => a.role === "RH_ADMIN";

export async function creerCampagneRecette(db: Db, a: Acteur, nom: string): Promise<Resultat<{ id: number }>> {
  if (!rh(a)) return { ok: false, erreur: "Réservé à la RH (MOA)." };
  const n = nom.trim().slice(0, 120);
  if (n.length < 3) return { ok: false, erreur: "Nom de campagne obligatoire (3 caractères au moins)." };
  const [c] = await db.insert(recetteCampagnes).values({ nom: n, environnement: estRecette() ? "recette" : "production", idCreateur: a.idUtilisateur }).returning({ id: recetteCampagnes.id });
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "recette_campagne_creee", objet: String(c.id), detail: { nom: n } });
  return { ok: true, id: c.id };
}

export async function listerCampagnesRecette(db: Db) {
  const l = await db.select().from(recetteCampagnes).orderBy(desc(recetteCampagnes.id));
  const out = [];
  for (const c of l) out.push({ ...c, synthese: synthese(await db.select().from(recetteResultats).where(eq(recetteResultats.idCampagne, c.id))) });
  return out;
}

export async function campagneRecette(db: Db, id: number) {
  const [c] = await db.select().from(recetteCampagnes).where(eq(recetteCampagnes.id, id));
  if (!c) return null;
  const res = await db.select({ r: recetteResultats, email: utilisateurs.email }).from(recetteResultats).leftJoin(utilisateurs, eq(utilisateurs.id, recetteResultats.idTesteur)).where(eq(recetteResultats.idCampagne, id));
  return { campagne: c, resultats: res.map((x) => ({ ...x.r, testeur: x.email })), synthese: synthese(res.map((x) => x.r)) };
}

/** Enregistre les statuts d'un cas de test (OK, KO, non testé). Un KO exige un commentaire (constat de l'anomalie). */
export async function noterCas(db: Db, a: Acteur, idCampagne: number, cas: string, etapes: { etape: number; statut: string; commentaire: string }[]): Promise<Resultat<{ reussies: number; echecs: number }>> {
  if (!rh(a)) return { ok: false, erreur: "Réservé à la RH (MOA)." };
  const c = casParCode(cas);
  if (!c) return { ok: false, erreur: "Cas de test inconnu." };
  const [camp] = await db.select().from(recetteCampagnes).where(eq(recetteCampagnes.id, idCampagne));
  if (!camp) return { ok: false, erreur: "Campagne introuvable." };
  if (camp.statut === "close") return { ok: false, erreur: "Campagne close : les résultats ne sont plus modifiables." };
  for (const e of etapes) {
    if (!Number.isInteger(e.etape) || e.etape < 1 || e.etape > c.etapes.length) return { ok: false, erreur: "Étape inconnue." };
    if (!Object.hasOwn(STATUTS_RECETTE, e.statut)) return { ok: false, erreur: "Statut invalide." };
    if (e.statut === "KO" && e.commentaire.trim().length < 3) return { ok: false, erreur: `Étape ${e.etape} en KO : décrivez l'anomalie constatée.` };
  }
  for (const e of etapes) {
    const v = { idCampagne, cas, etape: e.etape, statut: e.statut, commentaire: e.commentaire.trim().slice(0, 500) || null, idTesteur: a.idUtilisateur, majLe: new Date() };
    await db.insert(recetteResultats).values(v).onConflictDoUpdate({ target: [recetteResultats.idCampagne, recetteResultats.cas, recetteResultats.etape], set: v });
  }
  const reussies = etapes.filter((e) => e.statut === "OK").length, echecs = etapes.filter((e) => e.statut === "KO").length;
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "recette_cas_note", objet: `${idCampagne}:${cas}`, detail: { ok: reussies, ko: echecs } });
  return { ok: true, reussies, echecs };
}

export async function cloreCampagneRecette(db: Db, a: Acteur, id: number): Promise<Resultat> {
  if (!rh(a)) return { ok: false, erreur: "Réservé à la RH (MOA)." };
  const r = await db.update(recetteCampagnes).set({ statut: "close", closeLe: new Date() }).where(and(eq(recetteCampagnes.id, id), eq(recetteCampagnes.statut, "en_cours"))).returning();
  if (!r.length) return { ok: false, erreur: "Campagne introuvable ou déjà close." };
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "recette_campagne_close", objet: String(id) });
  return { ok: true };
}
