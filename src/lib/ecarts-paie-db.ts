import { and, eq } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { collaborateurs, journalAudit, paieBulletins, paiePeriodes, parametres } from "@/db/schema";
import type { Acteur, Resultat } from "./gta-db";
import type { ResultatReg } from "./paie-reglementaire";
import { calculerPeriode } from "./paie-reg-db";
import { comparer, depuisResultat, syntheseEcarts, type BulletinComparable, type LigneEcart } from "./ecarts-paie";

const N = (x: unknown) => Number(x ?? 0);
const rh = (a: Acteur) => a.role === "RH_ADMIN";
const cleCommentaires = (idPeriode: number) => `paie_ecarts_commentaires:${idPeriode}`;
export type Commentaire = { texte: string; par: string; le: string };

/** Bulletins validés d'une période, sous forme comparable (moteur complet : rubriques détaillées ; simplifié : totaux). */
async function bulletinsValides(db: Db, idPeriode: number): Promise<BulletinComparable[]> {
  const l = await db.select({ b: paieBulletins, prenom: collaborateurs.prenom, nom: collaborateurs.nom }).from(paieBulletins)
    .innerJoin(collaborateurs, eq(collaborateurs.idCollaborateur, paieBulletins.idCollaborateur)).where(eq(paieBulletins.idPeriode, idPeriode));
  return l.map(({ b, prenom, nom }) => b.moteur === "complet" && b.detail
    ? depuisResultat(b.idCollaborateur, `${prenom} ${nom}`, b.codeService ?? "", b.detail as ResultatReg)
    : { id: b.idCollaborateur, nom: `${prenom} ${nom}`, service: b.codeService ?? "", brut: N(b.brutTotal), net: N(b.netAPayer), cotisSal: N(b.cotisationsSalariales), cout: N(b.coutEmployeur), pas: 0, tauxPas: null, rubriques: [] });
}

/** Bulletins du mois : validés si la période l'est, sinon calcul provisoire du moteur complet. */
async function bulletinsDuMois(db: Db, p: typeof paiePeriodes.$inferSelect): Promise<BulletinComparable[]> {
  if (p.statut === "validee") return bulletinsValides(db, p.id);
  if (p.moteur !== "complet") return [];
  // Lot 81 : résultats du calcul lancé (source unique du cycle) ; à défaut, calcul provisoire du moteur
  const { resultatsPeriode } = await import("./paie-cycle-db");
  const res = await resultatsPeriode(db, p.id);
  if (res && res.source === "calcul") return res.bulletins.map((b) => depuisResultat(b.idCollaborateur, `${b.prenom} ${b.nom}`, b.service, b.resultat));
  const calc = await calculerPeriode(db, p.id);
  return (calc?.lignes ?? []).map((l) => depuisResultat(l.c.idCollaborateur, `${l.c.prenom} ${l.c.nom}`, l.c.codeService, l.resultat));
}

export async function ecartsPeriode(db: Db, a: Acteur, idPeriode: number): Promise<{
  periode: typeof paiePeriodes.$inferSelect; precedente: typeof paiePeriodes.$inferSelect | null; lignes: LigneEcart[]; synthese: ReturnType<typeof syntheseEcarts>; commentaires: Record<string, Commentaire>;
} | null> {
  if (!rh(a)) return null;
  const [p] = await db.select().from(paiePeriodes).where(eq(paiePeriodes.id, idPeriode));
  if (!p) return null;
  const am = p.mois === 1 ? p.annee - 1 : p.annee, mm = p.mois === 1 ? 12 : p.mois - 1;
  const [prec] = await db.select().from(paiePeriodes).where(and(eq(paiePeriodes.annee, am), eq(paiePeriodes.mois, mm)));
  const m = await bulletinsDuMois(db, p);
  const m1 = prec ? (prec.statut === "validee" ? await bulletinsValides(db, prec.id) : await bulletinsDuMois(db, prec)) : [];
  const lignes = comparer(m, m1);
  return { periode: p, precedente: prec ?? null, lignes, synthese: syntheseEcarts(lignes), commentaires: await commentairesEcarts(db, idPeriode) };
}

export async function commentairesEcarts(db: Db, idPeriode: number): Promise<Record<string, Commentaire>> {
  const [x] = await db.select().from(parametres).where(eq(parametres.cle, cleCommentaires(idPeriode)));
  try { return x ? JSON.parse(x.valeur) : {}; } catch { return {}; }
}

/** Commentaire du gestionnaire de paie sur l'écart d'un salarié (vide = suppression). Tracé au journal. */
export async function commenterEcart(db: Db, a: Acteur & { email?: string }, idPeriode: number, idCollaborateur: number, texte: string): Promise<Resultat> {
  if (!rh(a)) return { ok: false, erreur: "Action non autorisée." };
  const [p] = await db.select().from(paiePeriodes).where(eq(paiePeriodes.id, idPeriode));
  if (!p) return { ok: false, erreur: "Période introuvable." };
  const t = texte.trim().slice(0, 300);
  const c = await commentairesEcarts(db, idPeriode);
  if (t) c[String(idCollaborateur)] = { texte: t, par: a.email ?? `utilisateur ${a.idUtilisateur}`, le: new Date().toISOString() }; else delete c[String(idCollaborateur)];
  const valeur = JSON.stringify(c);
  await db.insert(parametres).values({ cle: cleCommentaires(idPeriode), valeur, description: "Commentaires des écarts de paie M / M-1" }).onConflictDoUpdate({ target: parametres.cle, set: { valeur } });
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "paie_ecart_commente", objet: String(idCollaborateur), detail: { idPeriode } });
  return { ok: true };
}
