import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { collaborateurs, journalAudit, paieAnomalies, paiePeriodes, utilisateurs } from "@/db/schema";
import type { Acteur, Resultat } from "./gta-db";
import { calculerPeriode, type LigneAgent } from "./paie-reg-db";

/**
 * Centre d'anomalies de paie (lot 35).
 * Les contrôles du calcul (bibliothèque de la paie complète) sont enregistrés par période et par salarié ; chaque anomalie
 * suit un cycle : ouverte → prise en charge → corrigée (disparaît au contrôle suivant) ou justifiée (alerte acceptée avec décision motivée).
 * Une anomalie bloquante ne peut pas être « justifiée » : elle doit être corrigée. Toutes les actions sont journalisées.
 */
const echec = (erreur: string) => ({ ok: false as const, erreur });
const rh = (a: Acteur) => a.role === "RH_ADMIN";
export const STATUTS_ANOMALIE = { ouverte: "Ouverte", en_cours: "Prise en charge", corrigee: "Corrigée (à recontrôler)", justifiee: "Justifiée", disparue: "Résolue (plus détectée)" } as const;
export type StatutAnomalie = keyof typeof STATUTS_ANOMALIE;

/** Enregistre le résultat des contrôles d'un calcul de période (appelé par le bouton « Exécuter les contrôles » et à la validation). */
export async function enregistrerAnomalies(db: Db, idPeriode: number, lignes: Pick<LigneAgent, "c" | "controles">[], idUtilisateur: number | null): Promise<{ nouvelles: number; disparues: number; ouvertes: number }> {
  const existantes = await db.select().from(paieAnomalies).where(eq(paieAnomalies.idPeriode, idPeriode));
  const cle = (c: number, k: string) => `${c}|${k}`;
  const parCle = new Map(existantes.map((x) => [cle(x.idCollaborateur, x.controle), x]));
  const vues = new Set<string>();
  let nouvelles = 0, disparues = 0;
  const maintenant = new Date();
  for (const l of lignes) {
    const deja = new Set<string>();
    for (const c of l.controles) {
      const code = c.code ?? "AUTRE";
      if (deja.has(code)) continue; // un code par salarié et par période
      deja.add(code);
      const k = cle(l.c.idCollaborateur, code); vues.add(k);
      const v = { libelle: c.message, priorite: c.niveau === "erreur" ? "bloquant" : "alerte", valeurDetectee: c.detecte ?? "", valeurAttendue: c.attendu ?? "", vueLe: maintenant };
      const x = parCle.get(k);
      if (!x) { await db.insert(paieAnomalies).values({ idPeriode, idCollaborateur: l.c.idCollaborateur, controle: code, ...v }); nouvelles++; }
      else {
        // réapparition après correction ou disparition : l'anomalie est rouverte ; une justification reste valable
        const reouvrir = x.statut === "disparue" || x.statut === "corrigee" || (x.statut === "justifiee" && v.priorite === "bloquant");
        await db.update(paieAnomalies).set({ ...v, ...(reouvrir ? { statut: "ouverte", resoluLe: null, idResolveur: null } : {}) }).where(eq(paieAnomalies.id, x.id));
      }
    }
  }
  for (const x of existantes) {
    if (vues.has(cle(x.idCollaborateur, x.controle)) || x.statut === "disparue" || x.statut === "justifiee") continue;
    await db.update(paieAnomalies).set({ statut: "disparue", resoluLe: maintenant, idResolveur: idUtilisateur }).where(eq(paieAnomalies.id, x.id));
    disparues++;
  }
  const [{ n }] = await db.select({ n: sql<number>`count(*)` }).from(paieAnomalies).where(and(eq(paieAnomalies.idPeriode, idPeriode), inArray(paieAnomalies.statut, ["ouverte", "en_cours", "corrigee"])));
  return { nouvelles, disparues, ouvertes: Number(n) };
}

export async function synchroniserAnomalies(db: Db, a: Acteur, idPeriode: number): Promise<Resultat<{ nouvelles: number; disparues: number; ouvertes: number }>> {
  if (!rh(a)) return echec("Seuls les RH peuvent exécuter les contrôles de paie.");
  const [p] = await db.select().from(paiePeriodes).where(eq(paiePeriodes.id, idPeriode));
  if (!p) return echec("Période introuvable.");
  if (p.moteur !== "complet") return echec("Le centre d'anomalies concerne la paie complète.");
  if (p.statut !== "en_cours") return echec("Période validée : les anomalies sont figées à la date de validation.");
  const calc = await calculerPeriode(db, idPeriode);
  if (!calc) return echec("Période introuvable.");
  const r = await enregistrerAnomalies(db, idPeriode, calc.lignes, a.idUtilisateur);
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "paie_controles_executes", objet: String(idPeriode), detail: r });
  return { ok: true, ...r };
}

export type AnomalieLigne = typeof paieAnomalies.$inferSelect & { nom: string; prenom: string; service: string; proprietaire: string | null; resolveur: string | null };
export type FiltresAnomalies = { idPeriode: number; statut?: string; priorite?: string; controle?: string; q?: string; aTraiter?: boolean };
export async function listerAnomalies(db: Db, a: Acteur, f: FiltresAnomalies): Promise<AnomalieLigne[]> {
  if (!rh(a)) return [];
  const conds = [eq(paieAnomalies.idPeriode, f.idPeriode)];
  if (f.statut) conds.push(eq(paieAnomalies.statut, f.statut));
  if (f.aTraiter) conds.push(inArray(paieAnomalies.statut, ["ouverte", "en_cours", "corrigee"]));
  if (f.priorite) conds.push(eq(paieAnomalies.priorite, f.priorite));
  if (f.controle) conds.push(eq(paieAnomalies.controle, f.controle));
  const rows = await db.select({ x: paieAnomalies, nom: collaborateurs.nom, prenom: collaborateurs.prenom, service: collaborateurs.codeService }).from(paieAnomalies)
    .innerJoin(collaborateurs, eq(collaborateurs.idCollaborateur, paieAnomalies.idCollaborateur)).where(and(...conds))
    .orderBy(sql`case ${paieAnomalies.priorite} when 'bloquant' then 0 else 1 end`, asc(paieAnomalies.controle), asc(collaborateurs.nom));
  const ids = [...new Set(rows.flatMap((r) => [r.x.idProprietaire, r.x.idResolveur]).filter((x): x is number => x !== null))];
  const noms = new Map(ids.length ? (await db.select({ id: utilisateurs.id, email: utilisateurs.email }).from(utilisateurs).where(inArray(utilisateurs.id, ids))).map((u) => [u.id, u.email]) : []);
  const q = (f.q ?? "").trim().toLowerCase();
  return rows.map((r) => ({ ...r.x, nom: r.nom, prenom: r.prenom, service: r.service, proprietaire: r.x.idProprietaire ? noms.get(r.x.idProprietaire) ?? null : null, resolveur: r.x.idResolveur ? noms.get(r.x.idResolveur) ?? null : null }))
    .filter((r) => !q || `${r.nom} ${r.prenom} ${r.libelle} ${r.idCollaborateur}`.toLowerCase().includes(q));
}

export async function mettreAJourAnomalie(db: Db, a: Acteur, id: number, o: { action: "prendre" | "justifier" | "corriger" | "rouvrir" | "commenter"; commentaire?: string; decision?: string; justificatif?: string }): Promise<Resultat> {
  if (!rh(a)) return echec("Seuls les RH peuvent traiter les anomalies de paie.");
  const [x] = await db.select().from(paieAnomalies).where(eq(paieAnomalies.id, id));
  if (!x) return echec("Anomalie introuvable.");
  const [p] = await db.select({ statut: paiePeriodes.statut }).from(paiePeriodes).where(eq(paiePeriodes.id, x.idPeriode));
  if (p?.statut !== "en_cours") return echec("Période validée : les anomalies ne peuvent plus être modifiées.");
  const com = (o.commentaire ?? "").trim(), dec = (o.decision ?? "").trim(), just = (o.justificatif ?? "").trim();
  let maj: Partial<typeof paieAnomalies.$inferInsert>;
  switch (o.action) {
    case "prendre": maj = { statut: "en_cours", idProprietaire: a.idUtilisateur }; break;
    case "commenter":
      if (com.length < 3) return echec("Commentaire vide.");
      maj = { commentaire: com }; break;
    case "justifier":
      if (x.priorite === "bloquant") return echec("Une anomalie bloquante ne peut pas être justifiée : elle doit être corrigée (variables, dossier ou règles), puis recontrôlée.");
      if (dec.length < 5) return echec("Indiquez la décision prise (5 caractères au moins) : c'est la preuve de validation.");
      maj = { statut: "justifiee", decision: dec, justificatif: just || null, commentaire: com || x.commentaire, idResolveur: a.idUtilisateur, resoluLe: new Date(), idProprietaire: x.idProprietaire ?? a.idUtilisateur }; break;
    case "corriger":
      if (com.length < 5) return echec("Décrivez la correction effectuée (5 caractères au moins).");
      maj = { statut: "corrigee", commentaire: com, idProprietaire: x.idProprietaire ?? a.idUtilisateur }; break;
    case "rouvrir":
      if (x.statut !== "justifiee" && x.statut !== "corrigee") return echec("Seule une anomalie justifiée ou corrigée peut être rouverte.");
      maj = { statut: "ouverte", resoluLe: null, idResolveur: null }; break;
    default: return echec("Action inconnue.");
  }
  await db.update(paieAnomalies).set(maj).where(eq(paieAnomalies.id, id));
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: `paie_anomalie_${o.action}`, objet: String(id), detail: { controle: x.controle, collaborateur: x.idCollaborateur, decision: dec || undefined, commentaire: com || undefined } });
  return { ok: true };
}

/** Synthèse pour le tableau de bord : nombre d'anomalies à traiter par priorité. */
export async function syntheseAnomalies(db: Db, idPeriode: number): Promise<{ bloquant: number; alerte: number; justifiee: number }> {
  const rows = await db.select({ priorite: paieAnomalies.priorite, statut: paieAnomalies.statut, n: sql<number>`count(*)` }).from(paieAnomalies).where(eq(paieAnomalies.idPeriode, idPeriode)).groupBy(paieAnomalies.priorite, paieAnomalies.statut);
  const s = { bloquant: 0, alerte: 0, justifiee: 0 };
  for (const r of rows) {
    if (r.statut === "justifiee") s.justifiee += Number(r.n);
    else if (["ouverte", "en_cours", "corrigee"].includes(r.statut)) s[r.priorite === "bloquant" ? "bloquant" : "alerte"] += Number(r.n);
  }
  return s;
}
