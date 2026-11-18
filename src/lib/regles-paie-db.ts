import { and, asc, desc, eq, inArray, like, sql } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { journalAudit, paieRegles, utilisateurs } from "@/db/schema";
import type { Acteur, Resultat } from "./gta-db";
import { MINIMA_DEMO, verifierRegle, type Regle, type SaisieRegle, type StatutRegle, type CategorieRegle, type Origine } from "./regles-paie";

const echec = (erreur: string) => ({ ok: false as const, erreur });
const rh = (a: Acteur) => a.role === "RH_ADMIN";
const N = (v: unknown) => (v === null || v === undefined ? null : Number(v));

export function versRegle(r: typeof paieRegles.$inferSelect): Regle {
  return {
    id: r.id, code: r.code, nom: r.nom, description: r.description, categorie: r.categorie as CategorieRegle, origine: r.origine as Origine, reference: r.reference, url: r.url,
    datePublication: r.datePublication, dateEffet: r.dateEffet, dateFin: r.dateFin, population: r.population, valeur: N(r.valeur), unite: r.unite, conditions: r.conditions,
    priorite: r.priorite, statut: r.statut as StatutRegle, fictive: r.fictive, version: r.version, idAuteur: r.idAuteur, idValideur: r.idValideur,
  };
}

/** Grille de démonstration (une seule fois, si le référentiel est vide) : minima conventionnels FICTIFS, validés pour la démonstration. */
export async function assurerReglesDefaut(db: Db): Promise<number> {
  const [{ n }] = await db.select({ n: sql<number>`count(*)` }).from(paieRegles);
  if (Number(n) > 0) return 0;
  await db.insert(paieRegles).values(MINIMA_DEMO.map(([population, valeur]) => ({
    code: "MIN_CONV", nom: `Salaire minimum conventionnel - ${population}`, categorie: "minimum_salaire", origine: "idcc",
    description: "VALEUR FICTIVE DE DÉMONSTRATION : à remplacer par la grille de l'avenant salarial en vigueur de la convention IDCC 2216, après validation par un expert paie.",
    reference: "IDCC 2216 - grille des salaires minima (valeur fictive, à vérifier sur Légifrance)", url: "https://www.legifrance.gouv.fr/", dateEffet: "2026-01-01",
    population, valeur: String(valeur), unite: "EUR/mois", statut: "valide", fictive: true, commentaireValidation: "Initialisation de démonstration (valeur fictive)", valideLe: new Date(),
  })));
  return MINIMA_DEMO.length;
}

/** Règles de la GTA (lot 37) : insérées une seule fois, marquées fictives, à valider par un expert. */
export async function assurerReglesGta(db: Db): Promise<number> {
  const { REGLES_GTA_DEMO } = await import("./gta-temps");
  const [{ n }] = await db.select({ n: sql<number>`count(*)` }).from(paieRegles).where(like(paieRegles.code, "GTA_%"));
  if (Number(n) > 0) return 0;
  await db.insert(paieRegles).values(REGLES_GTA_DEMO.map((r) => ({
    code: r.code, nom: r.nom, categorie: "temps", origine: r.origine, reference: r.reference, url: r.url ?? "", dateEffet: "2026-01-01", population: "*",
    valeur: String(r.valeur), unite: r.unite, statut: "valide", fictive: true, valideLe: new Date(), commentaireValidation: "Initialisation de démonstration (valeur à valider)",
    description: "Valeur de démonstration du prototype GTA : à faire valider par les spécialistes RH, GTA, paie et juridiques avant tout usage réel.",
  })));
  return REGLES_GTA_DEMO.length;
}

export type RegleLigne = Regle & { auteur: string | null; valideur: string | null; valideLe: Date | null; commentaireValidation: string | null; idPrecedente: number | null; creeLe: Date };
async function avecNoms(db: Db, rows: (typeof paieRegles.$inferSelect)[]): Promise<RegleLigne[]> {
  const ids = [...new Set(rows.flatMap((r) => [r.idAuteur, r.idValideur]).filter((x): x is number => x !== null))];
  const noms = new Map(ids.length ? (await db.select({ id: utilisateurs.id, email: utilisateurs.email }).from(utilisateurs).where(inArray(utilisateurs.id, ids))).map((u) => [u.id, u.email]) : []);
  return rows.map((r) => ({ ...versRegle(r), auteur: r.idAuteur ? noms.get(r.idAuteur) ?? null : null, valideur: r.idValideur ? noms.get(r.idValideur) ?? null : null, valideLe: r.valideLe, commentaireValidation: r.commentaireValidation, idPrecedente: r.idPrecedente, creeLe: r.creeLe }));
}

/** Règles courantes (dernière version de chaque chaîne) pour l'écran de paramétrage. */
export async function listerRegles(db: Db, a: Acteur): Promise<RegleLigne[]> {
  if (!rh(a)) return [];
  const toutes = await db.select().from(paieRegles).orderBy(asc(paieRegles.code), asc(paieRegles.population), desc(paieRegles.version));
  const remplacees = new Set(toutes.map((r) => r.idPrecedente).filter((x): x is number => x !== null));
  return avecNoms(db, toutes.filter((r) => !remplacees.has(r.id)));
}
/** Historique des versions d'une règle (de la plus récente à la plus ancienne). */
export async function historiqueRegle(db: Db, a: Acteur, id: number): Promise<RegleLigne[]> {
  if (!rh(a)) return [];
  const chaine: (typeof paieRegles.$inferSelect)[] = [];
  let cur: number | null = id;
  while (cur !== null && chaine.length < 100) {
    const [r] = await db.select().from(paieRegles).where(eq(paieRegles.id, cur));
    if (!r) break;
    chaine.push(r); cur = r.idPrecedente;
  }
  return avecNoms(db, chaine);
}
/** Règles validées (tous codes) : utilisées par le calcul de paie. */
export async function reglesValidees(db: Db): Promise<Regle[]> {
  return (await db.select().from(paieRegles).where(eq(paieRegles.statut, "valide"))).map(versRegle);
}

const journal = (db: Db, a: Acteur, action: string, id: number, detail: object) => db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action, objet: `regle:${id}`, detail });
const valeurs = (s: SaisieRegle) => ({
  code: s.code, nom: s.nom.trim(), description: s.description.trim(), categorie: s.categorie, origine: s.origine, reference: s.reference.trim(), url: s.url.trim(),
  datePublication: s.datePublication || null, dateEffet: s.dateEffet, dateFin: s.dateFin || null, population: s.population.trim() || "*",
  valeur: s.valeur === null ? null : String(s.valeur), unite: s.unite.trim() || "EUR/mois", conditions: s.conditions.trim(), priorite: s.priorite, fictive: s.fictive,
});

/** Création (brouillon) ou nouvelle version d'une règle existante (la version précédente reste intacte). */
export async function enregistrerRegle(db: Db, a: Acteur, s: SaisieRegle, idPrecedente: number | null = null): Promise<Resultat<{ id: number }>> {
  if (!rh(a)) return echec("Seuls les RH peuvent paramétrer les règles de paie.");
  const e = verifierRegle(s);
  if (e.length) return echec(e.join(" "));
  let version = 1;
  if (idPrecedente !== null) {
    const [p] = await db.select().from(paieRegles).where(eq(paieRegles.id, idPrecedente));
    if (!p) return echec("Règle d'origine introuvable.");
    const [suite] = await db.select({ id: paieRegles.id }).from(paieRegles).where(eq(paieRegles.idPrecedente, idPrecedente));
    if (suite) return echec("Une version plus récente existe déjà : modifiez la dernière version.");
    if (p.statut === "brouillon") { // un brouillon se corrige sur place
      await db.update(paieRegles).set({ ...valeurs(s), modifieLe: new Date() }).where(eq(paieRegles.id, p.id));
      await journal(db, a, "regle_modifiee", p.id, { code: s.code });
      return { ok: true, id: p.id };
    }
    version = p.version + 1;
  }
  const [r] = await db.insert(paieRegles).values({ ...valeurs(s), statut: "brouillon", idAuteur: a.idUtilisateur, version, idPrecedente }).returning({ id: paieRegles.id });
  await journal(db, a, idPrecedente ? "regle_nouvelle_version" : "regle_creee", r.id, { code: s.code, version });
  return { ok: true, id: r.id };
}

/**
 * Cycle de validation : brouillon → à valider → validée (par une autre personne que l'auteur) ; rejet avec commentaire obligatoire ;
 * suspension ou expiration d'une règle validée. À la validation d'une nouvelle version, la précédente prend fin la veille de la nouvelle date d'effet.
 */
export async function changerStatutRegle(db: Db, a: Acteur, id: number, action: "soumettre" | "valider" | "rejeter" | "suspendre" | "reactiver" | "expirer", commentaire = ""): Promise<Resultat> {
  if (!rh(a)) return echec("Seuls les RH peuvent valider les règles de paie.");
  const [r] = await db.select().from(paieRegles).where(eq(paieRegles.id, id));
  if (!r) return echec("Règle introuvable.");
  const c = commentaire.trim();
  const maj = async (statut: StatutRegle, extra: Partial<typeof paieRegles.$inferInsert> = {}) => {
    const ok = await db.update(paieRegles).set({ statut, modifieLe: new Date(), ...extra }).where(and(eq(paieRegles.id, id), eq(paieRegles.statut, r.statut))).returning({ id: paieRegles.id });
    if (!ok.length) return echec("La règle a été modifiée entre-temps : rechargez la page.");
    await journal(db, a, `regle_${action}`, id, { code: r.code, de: r.statut, vers: statut, commentaire: c || undefined });
    return { ok: true as const };
  };
  switch (action) {
    case "soumettre":
      if (r.statut !== "brouillon") return echec("Seul un brouillon peut être soumis à validation.");
      return maj("a_valider");
    case "valider": {
      if (r.statut !== "a_valider") return echec("Seule une règle « à valider » peut être validée.");
      if (r.idAuteur === a.idUtilisateur) return echec("Séparation des fonctions : l'auteur d'une règle ne peut pas la valider lui-même. Demandez à un autre membre des RH.");
      const res = await maj("valide", { idValideur: a.idUtilisateur, valideLe: new Date(), commentaireValidation: c || null });
      if (res.ok && r.idPrecedente) {
        const veille = new Date(Date.parse(r.dateEffet + "T00:00:00Z") - 86400000).toISOString().slice(0, 10);
        const [p] = await db.select().from(paieRegles).where(eq(paieRegles.id, r.idPrecedente));
        if (p && p.statut === "valide") await db.update(paieRegles).set(veille < p.dateEffet ? { statut: "expire", modifieLe: new Date() } : { dateFin: p.dateFin && p.dateFin < veille ? p.dateFin : veille, modifieLe: new Date() }).where(eq(paieRegles.id, p.id));
      }
      return res;
    }
    case "rejeter":
      if (r.statut !== "a_valider") return echec("Seule une règle « à valider » peut être rejetée.");
      if (c.length < 5) return echec("Un commentaire (5 caractères au moins) est obligatoire pour rejeter une règle.");
      return maj("brouillon", { commentaireValidation: `Rejet : ${c}` });
    case "suspendre":
      if (r.statut !== "valide") return echec("Seule une règle validée peut être suspendue.");
      if (c.length < 5) return echec("Indiquez le motif de la suspension (5 caractères au moins).");
      return maj("suspendu");
    case "reactiver":
      if (r.statut !== "suspendu") return echec("Seule une règle suspendue peut être réactivée.");
      if (r.idAuteur === a.idUtilisateur) return echec("Séparation des fonctions : la réactivation doit être faite par une autre personne que l'auteur.");
      return maj("valide", { idValideur: a.idUtilisateur, valideLe: new Date() });
    case "expirer":
      if (r.statut !== "valide" && r.statut !== "suspendu") return echec("Seule une règle validée ou suspendue peut être déclarée expirée.");
      return maj("expire");
  }
}

// ───────────── Comparaison des minima (lot 34) ─────────────
export type LigneMinima = { id: number; nom: string; prenom: string; service: string; classification: string; typeContrat: string; tauxTemps: number; c: import("./regles-paie").ComparaisonMinima };
/** Pour chaque salarié payé du mois : minimum légal, conventionnel, d'entreprise, salaire contractuel et salaire de base du dernier bulletin validé. */
export async function tableauMinima(db: Db, a: Acteur, annee: number, mois: number): Promise<LigneMinima[]> {
  if (!rh(a)) return [];
  const { personnesPayablesReg, getParamReg } = await import("./paie-reg-db");
  const { categorieDe } = await import("./paie-reglementaire");
  const { comparerMinima } = await import("./regles-paie");
  const { dernierJour } = await import("./paie");
  const { paieBulletins, paiePeriodes } = await import("@/db/schema");
  const [p, regles, personnes] = [await getParamReg(db), await reglesValidees(db), await personnesPayablesReg(db, annee, mois)];
  const date = dernierJour(annee, mois);
  const derniers = new Map<number, number>();
  const ids = personnes.map((x) => x.idCollaborateur);
  if (ids.length) {
    const bs = await db.select({ id: paieBulletins.idCollaborateur, detail: paieBulletins.detail }).from(paieBulletins).innerJoin(paiePeriodes, eq(paiePeriodes.id, paieBulletins.idPeriode))
      .where(and(inArray(paieBulletins.idCollaborateur, ids), eq(paieBulletins.moteur, "complet"), eq(paiePeriodes.statut, "validee"))).orderBy(asc(paiePeriodes.annee), asc(paiePeriodes.mois));
    for (const b of bs) { const base = (b.detail as { remuneration?: { code: string; taux: number | null }[] } | null)?.remuneration?.find((x) => x.code === "BASE"); if (base?.taux) derniers.set(b.id, Math.round(base.taux * p.heuresLegales * 100) / 100); }
  }
  return personnes.map((x) => {
    const cat = categorieDe(x.typeContrat, x.niveauClassification);
    return {
      id: x.idCollaborateur, nom: x.nom, prenom: x.prenom, service: x.codeService, classification: x.niveauClassification, typeContrat: x.typeContrat, tauxTemps: Number(x.tauxTempsTravail),
      c: comparerMinima({ regles, date, classification: x.niveauClassification, tauxTemps: Number(x.tauxTempsTravail), salaireContractuel: Number(x.salaireBrutMensuel), salaireVerse: cat === "stagiaire" ? null : derniers.get(x.idCollaborateur) ?? null, smicMensuelTempsPlein: Math.round(p.smicHoraire * p.heuresLegales * 100) / 100, eligibleSmic: cat !== "stagiaire" && cat !== "apprenti" }),
    };
  });
}
