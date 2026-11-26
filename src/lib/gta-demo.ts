import { and, eq, gte, lte, sql } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { collaborateurs, demandesAbsence, gtaBadgeages } from "@/db/schema";
import { ajouterJours, joursFeries } from "./gta";
import { enMinutes } from "./cycles";
import { planningPrevu } from "./gta-temps-db";

/**
 * Badgeages FICTIFS de démonstration (lot 37), générés une seule fois si la table est vide :
 * 45 jours avant la date de référence, d'après le planning prévu ; quelques écarts volontaires (retards, dépassements,
 * oublis de sortie, pauses courtes, journées sans badgeage) pour alimenter les anomalies. Tirage déterministe.
 */
const hasard = (a: number, b: number) => { let x = (a * 2654435761 + b * 40503) >>> 0; x ^= x >>> 13; x = Math.imul(x, 1274126177) >>> 0; return (x % 10000) / 10000; };
const hh = (m: number) => { const x = ((m % 1440) + 1440) % 1440; return `${String(Math.floor(x / 60)).padStart(2, "0")}:${String(x % 60).padStart(2, "0")}`; };

export async function genererBadgeagesDemo(db: Db, dateRef: string, jours = 45): Promise<number> {
  const [{ n }] = await db.select({ n: sql<number>`count(*)` }).from(gtaBadgeages);
  if (Number(n) > 0) return 0;
  const cs = (await db.select().from(collaborateurs)).filter((c) => c.typeContrat !== "Freelance" && (!c.dateSortie || c.dateSortie >= ajouterJours(dateRef, -jours)));
  const ids = cs.map((c) => c.idCollaborateur), debut = ajouterJours(dateRef, -jours), fin = ajouterJours(dateRef, -1);
  const plan = await planningPrevu(db, ids, debut, fin);
  const abs = await db.select().from(demandesAbsence).where(and(eq(demandesAbsence.statut, "validee"), lte(demandesAbsence.dateDebut, fin), gte(demandesAbsence.dateFin, debut)));
  const feries = new Set([...joursFeries(Number(debut.slice(0, 4))), ...joursFeries(Number(fin.slice(0, 4)))]);
  const lignes: (typeof gtaBadgeages.$inferInsert)[] = [];
  for (const c of cs) {
    for (let d = debut; d <= fin; d = ajouterJours(d, 1)) {
      if (d < c.dateEmbauche || (c.dateSortie && d > c.dateSortie) || feries.has(d)) continue;
      const p = plan.get(c.idCollaborateur)?.get(d)?.plage;
      if (!p || abs.some((x) => x.idCollaborateur === c.idCollaborateur && x.dateDebut <= d && x.dateFin >= d)) continue;
      const k = Number(d.replaceAll("-", "")), t = hasard(c.idCollaborateur, k), u = hasard(k, c.idCollaborateur);
      if (t < 0.01) continue; // journée sans badgeage
      let a = enMinutes(p.debut) - Math.round(u * 4), f = enMinutes(p.fin) + Math.round(u * 3);
      if (f <= a) f += 1440;
      if (t > 0.95) a += 10 + Math.round(u * 15);         // retard
      else if (t > 0.92) f -= 15 + Math.round(u * 30);    // départ anticipé
      else if (t > 0.85) f += 30 + Math.round(u * 60);    // dépassement : heures supplémentaires
      const terminal = `BADGEUSE-${c.codeService}`;
      const base = { idCollaborateur: c.idCollaborateur, date: d, terminal, origine: "badgeuse" };
      lignes.push({ ...base, heure: hh(a), sens: "E" });
      if (p.pause > 0 && f - a > 6 * 60) {
        const milieu = Math.round((a + f) / 2 / 5) * 5, pause = t > 0.83 && t <= 0.85 ? 10 : p.pause;
        lignes.push({ ...base, heure: hh(milieu - Math.round(pause / 2)), sens: "S" }, { ...base, heure: hh(milieu + Math.round(pause / 2)), sens: "E" });
      }
      if (!(t > 0.81 && t <= 0.83)) lignes.push({ ...base, heure: hh(f), sens: "S" }); // sinon : oubli de la sortie
    }
  }
  for (let i = 0; i < lignes.length; i += 1000) await db.insert(gtaBadgeages).values(lignes.slice(i, i + 1000));
  return lignes.length;
}

/**
 * Badgeages FICTIFS de toute l'année (lot 76), à la demande de l'équipe projet : du 1er janvier à la veille de la date de
 * référence, pour chaque salarié (hors freelances), d'après son planning. Une seule fois (tracé au journal), sans jamais
 * toucher une journée qui a déjà des badgeages. Chaque salarié a un « profil » qui varie ses données :
 *  ponctuel, heures supplémentaires fréquentes, retards, arrivée matinale, pauses courtes, badgeage sur mobile.
 * Les journées sans badgeage et les oublis de sortie (anomalies bloquantes) ne concernent que le mois en cours :
 * les mois passés peuvent être validés et envoyés en paie d'un clic, le mois en cours garde des anomalies à traiter.
 */
export const PROFILS_BADGEAGE = ["ponctuel", "heures_sup", "retards", "matinal", "pause_courte", "mobile"] as const;
export type ProfilBadgeage = (typeof PROFILS_BADGEAGE)[number];
export function profilBadgeage(id: number): ProfilBadgeage {
  const t = hasard(id, 2026);
  return t < 0.38 ? "ponctuel" : t < 0.58 ? "heures_sup" : t < 0.7 ? "retards" : t < 0.82 ? "matinal" : t < 0.9 ? "pause_courte" : "mobile";
}

export async function genererBadgeagesAnnee(db: Db, dateRef: string, annee = Number(dateRef.slice(0, 4))): Promise<number> {
  const { journalAudit } = await import("@/db/schema");
  const cle = `badgeages_annee_${annee}`;
  const [fait] = await db.select({ id: journalAudit.id }).from(journalAudit).where(and(eq(journalAudit.action, "gta_badgeages_annee"), eq(journalAudit.objet, cle))).limit(1);
  if (fait) return 0;
  const debutAn = `${annee}-01-01`, fin = ajouterJours(dateRef, -1) < `${annee}-12-31` ? ajouterJours(dateRef, -1) : `${annee}-12-31`;
  if (fin < debutAn) return 0;
  const moisCourant = dateRef.slice(0, 7);
  const cs = (await db.select().from(collaborateurs)).filter((c) => c.typeContrat !== "Freelance" && c.dateEmbauche <= fin && (!c.dateSortie || c.dateSortie >= debutAn));
  const ids = cs.map((c) => c.idCollaborateur);
  const existants = new Set((await db.select({ id: gtaBadgeages.idCollaborateur, d: gtaBadgeages.date }).from(gtaBadgeages).where(and(gte(gtaBadgeages.date, debutAn), lte(gtaBadgeages.date, fin)))).map((x) => `${x.id}:${x.d}`));
  const abs = await db.select().from(demandesAbsence).where(and(eq(demandesAbsence.statut, "validee"), lte(demandesAbsence.dateDebut, fin), gte(demandesAbsence.dateFin, debutAn)));
  const absPar = new Map<number, { d: string; f: string }[]>();
  for (const x of abs) absPar.set(x.idCollaborateur, [...(absPar.get(x.idCollaborateur) ?? []), { d: x.dateDebut, f: x.dateFin }]);
  const feries = new Set(joursFeries(annee));
  let total = 0;
  // mois par mois : planning prévu calculé sur une période raisonnable
  for (let m = 1; m <= 12; m++) {
    const dm = `${annee}-${String(m).padStart(2, "0")}-01`;
    if (dm > fin) break;
    const fm0 = new Date(Date.UTC(annee, m, 0)).toISOString().slice(0, 10), fm = fm0 < fin ? fm0 : fin;
    const plan = await planningPrevu(db, ids, dm, fm);
    const lignes: (typeof gtaBadgeages.$inferInsert)[] = [];
    for (const c of cs) {
      const profil = profilBadgeage(c.idCollaborateur), courant = (d: string) => d.slice(0, 7) === moisCourant;
      for (let d = dm; d <= fm; d = ajouterJours(d, 1)) {
        if (d < c.dateEmbauche || (c.dateSortie && d > c.dateSortie) || feries.has(d) || existants.has(`${c.idCollaborateur}:${d}`)) continue;
        const p = plan.get(c.idCollaborateur)?.get(d)?.plage;
        if (!p || (absPar.get(c.idCollaborateur) ?? []).some((x) => x.d <= d && x.f >= d)) continue;
        const k = Number(d.replaceAll("-", "")), t = hasard(c.idCollaborateur, k), u = hasard(k, c.idCollaborateur);
        if (courant(d) && t < 0.015) continue; // journée sans badgeage (mois en cours seulement)
        let a = enMinutes(p.debut) - Math.round(u * 4), f = enMinutes(p.fin) + Math.round(u * 4);
        if (f <= a) f += 1440;
        let pause = p.pause;
        if (profil === "heures_sup" && t < 0.4) f += 30 + Math.round(u * 75);
        else if (profil === "retards" && t < 0.18) a += 8 + Math.round(u * 20);
        else if (profil === "matinal") a -= 12 + Math.round(u * 20);
        else if (profil === "pause_courte" && t < 0.25 && pause > 20) pause = 15;
        else if (t > 0.94) f += 20 + Math.round(u * 40);        // dépassement ponctuel pour tout le monde
        else if (t > 0.91 && t <= 0.94) f -= 10 + Math.round(u * 20); // départ un peu anticipé
        const mobile = profil === "mobile" && u < 0.7;
        const base = { idCollaborateur: c.idCollaborateur, date: d, terminal: mobile ? "MOBILE" : `BADGEUSE-${c.codeService}`, origine: mobile ? "mobile" : "badgeuse" };
        lignes.push({ ...base, heure: hh(a), sens: "E" });
        if (pause > 0 && f - a > 6 * 60) {
          const milieu = Math.round((a + f) / 2 / 5) * 5;
          lignes.push({ ...base, heure: hh(milieu - Math.round(pause / 2)), sens: "S" }, { ...base, heure: hh(milieu + Math.round(pause / 2)), sens: "E" });
        }
        if (!(courant(d) && t > 0.985)) lignes.push({ ...base, heure: hh(f), sens: "S" }); // oubli de sortie : mois en cours seulement
      }
    }
    for (let i = 0; i < lignes.length; i += 1000) await db.insert(gtaBadgeages).values(lignes.slice(i, i + 1000));
    total += lignes.length;
  }
  await db.insert(journalAudit).values({ idUtilisateur: null, action: "gta_badgeages_annee", objet: cle, detail: { badgeages: total, du: debutAn, au: fin, profils: Object.fromEntries(PROFILS_BADGEAGE.map((p) => [p, cs.filter((c) => profilBadgeage(c.idCollaborateur) === p).length])) } });
  return total;
}
