import { and, eq, inArray } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { journalAudit, paiePeriodes, paieRetenues, paieVariablesReg } from "@/db/schema";
import type { Acteur, Resultat } from "./gta-db";
import type { NatureElement } from "./paie-reglementaire";
import { enregistrerVariablesReg, lireVars, personnesPayablesReg } from "./paie-reg-db";
import { creerRetenue } from "./paie-retenues-db";
import { premierJour } from "./paie";

/**
 * Saisie des variables du mois (lot 75), pour un salarié ou en masse : primes, frais, retenues, avantages en nature,
 * heures supplémentaires, absences non rémunérées, acomptes. Les éléments ponctuels remplacent une ligne de même libellé
 * (pas de doublon en cas de nouvelle saisie) ; les heures et jours remplacent la valeur du mois ; l'acompte crée une retenue
 * « acompte » prélevée sur le net du mois.
 */
export const TYPES_SAISIE = {
  prime: { libelle: "Prime (soumise à cotisations)", unite: "€", nature: "gain_soumis" as NatureElement, defaut: "Prime exceptionnelle" },
  frais: { libelle: "Remboursement de frais (non soumis)", unite: "€", nature: "gain_non_soumis" as NatureElement, defaut: "Remboursement de frais" },
  retenue: { libelle: "Retenue sur le brut", unite: "€", nature: "retenue_brute" as NatureElement, defaut: "Retenue" },
  avantage: { libelle: "Avantage en nature", unite: "€", nature: "avantage_nature" as NatureElement, defaut: "Avantage en nature" },
  hs25: { libelle: "Heures supplémentaires à 25 %", unite: "h", nature: null, defaut: "" },
  hs50: { libelle: "Heures supplémentaires à 50 %", unite: "h", nature: null, defaut: "" },
  absence: { libelle: "Absence non rémunérée", unite: "j", nature: null, defaut: "" },
  acompte: { libelle: "Acompte sur salaire", unite: "€", nature: null, defaut: "Acompte sur salaire" },
} as const;
export type TypeSaisie = keyof typeof TYPES_SAISIE;

export async function periodeSaisissable(db: Db, idPeriode: number) {
  const [p] = await db.select().from(paiePeriodes).where(eq(paiePeriodes.id, idPeriode));
  if (!p) return { erreur: "Période introuvable." } as const;
  if (p.moteur !== "complet") return { erreur: "La saisie des variables concerne la paie complète." } as const;
  if (p.statut !== "en_cours") return { erreur: "Cette période est validée : les variables ne sont plus modifiables." } as const;
  return { p } as const;
}

export async function saisirVariables(db: Db, a: Acteur, idPeriode: number, ids: number[], s: { type: string; libelle: string; valeur: number }): Promise<Resultat<{ n: number }>> {
  if (a.role !== "RH_ADMIN") return { ok: false, erreur: "Action non autorisée." };
  if (!Object.hasOwn(TYPES_SAISIE, s.type)) return { ok: false, erreur: "Type de variable inconnu." };
  const type = s.type as TypeSaisie, def = TYPES_SAISIE[type];
  const uniques = [...new Set(ids.filter((x) => Number.isInteger(x)))];
  if (!uniques.length) return { ok: false, erreur: "Choisissez au moins un salarié." };
  if (uniques.length > 500) return { ok: false, erreur: "500 salariés au plus par saisie." };
  if (!Number.isFinite(s.valeur) || s.valeur < 0 || (def.unite === "€" && s.valeur === 0)) return { ok: false, erreur: def.unite === "€" ? "Indiquez un montant positif." : "Indiquez une valeur positive ou nulle." };
  const ps = await periodeSaisissable(db, idPeriode);
  if ("erreur" in ps) return { ok: false, erreur: ps.erreur! };
  const p = ps.p;
  const payables = new Map((await personnesPayablesReg(db, p.annee, p.mois)).map((c) => [c.idCollaborateur, c]));
  const hors = uniques.filter((x) => !payables.has(x));
  if (hors.length) return { ok: false, erreur: `${hors.length} salarié(s) ne sont pas payés sur cette période (matricule${hors.length > 1 ? "s" : ""} ${hors.slice(0, 5).join(", ")}).` };
  const libelle = (s.libelle.trim() || def.defaut).slice(0, 80);
  const valeur = Math.round(s.valeur * 100) / 100;

  if (type === "acompte") {
    for (const id of uniques) {
      const r = await creerRetenue(db, a, { idCollaborateur: id, type: "acompte", libelle, creancier: "", reference: `Paie ${p.mois}/${p.annee}`, montantTotal: valeur, mensualite: valeur, dateDebut: premierJour(p.annee, p.mois) });
      if (!r.ok) return { ok: false, erreur: `${payables.get(id)!.prenom} ${payables.get(id)!.nom} : ${r.erreur}` };
    }
  } else {
    const existants = new Map((await db.select().from(paieVariablesReg).where(and(eq(paieVariablesReg.idPeriode, idPeriode), inArray(paieVariablesReg.idCollaborateur, uniques)))).map((v) => [v.idCollaborateur, v]));
    class Arret extends Error {}
    let erreur = "";
    try {
      await db.transaction(async (tx) => {
        for (const id of uniques) {
          const v = lireVars(existants.get(id));
          let suite = { ...v, verifie: false };
          if (def.nature) {
            const lignes = [...v.lignes];
            const i = lignes.findIndex((x) => x.nature === def.nature && x.libelle.toLowerCase() === libelle.toLowerCase());
            if (i >= 0) lignes[i] = { nature: def.nature, libelle, montant: valeur }; else lignes.push({ nature: def.nature, libelle, montant: valeur });
            suite = { ...suite, lignes };
          } else if (type === "hs25") suite = { ...suite, hs25: valeur };
          else if (type === "hs50") suite = { ...suite, hs50: valeur };
          else if (type === "absence") suite = { ...suite, absNonRemJours: valeur };
          const r = await enregistrerVariablesReg(tx as unknown as Db, a, idPeriode, id, suite);
          if (!r.ok) { erreur = `${payables.get(id)!.prenom} ${payables.get(id)!.nom} : ${r.erreur}`; throw new Arret(); }
        }
      });
    } catch (e) { if (e instanceof Arret) return { ok: false, erreur }; throw e; }
  }
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "paie_variables_saisies", objet: String(idPeriode), detail: { type, libelle, valeur, salaries: uniques.length } });
  return { ok: true, n: uniques.length };
}

/** Récapitulatif des variables saisies sur la période : une ligne par salarié ayant au moins une variable. */
export async function recapVariables(db: Db, idPeriode: number) {
  const [p] = await db.select().from(paiePeriodes).where(eq(paiePeriodes.id, idPeriode));
  if (!p) return [];
  const payables = await personnesPayablesReg(db, p.annee, p.mois);
  const vars = new Map((await db.select().from(paieVariablesReg).where(eq(paieVariablesReg.idPeriode, idPeriode))).map((v) => [v.idCollaborateur, lireVars(v)]));
  const debut = premierJour(p.annee, p.mois);
  const acomptes = await db.select().from(paieRetenues).where(and(eq(paieRetenues.type, "acompte"), eq(paieRetenues.dateDebut, debut)));
  const ac = new Map<number, number>();
  for (const r of acomptes) if (r.statut !== "annulee") ac.set(r.idCollaborateur, (ac.get(r.idCollaborateur) ?? 0) + Number(r.montantTotal));
  return payables.map((c) => {
    const v = vars.get(c.idCollaborateur);
    return { id: c.idCollaborateur, nom: `${c.prenom} ${c.nom}`, service: c.codeService, hs25: v?.hs25 ?? 0, hs50: v?.hs50 ?? 0, absence: v?.absNonRemJours ?? 0, lignes: v?.lignes ?? [], acompte: ac.get(c.idCollaborateur) ?? 0, verifie: v?.verifie ?? false };
  }).filter((x) => x.hs25 || x.hs50 || x.absence || x.lignes.length || x.acompte);
}
