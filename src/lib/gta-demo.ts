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
