import { and, desc, eq, inArray, ne } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { affectationsPositions, collaborateurs, contratsEmbauche, emplois, journalAudit, offres, postes } from "@/db/schema";
import type { Acteur, Resultat } from "./gta-db";
import { GRILLE, niveauGrille, codeGrilleDepuisSalaire } from "./entree";
import { bu, csp } from "./organisation";
import { MOTIF_INITIAL, contratFinalise, suggestionOffre, type EtatOnboarding } from "./entree-lot80";
import { getEntreprise } from "./parametres";

const journal = (db: Db, a: Acteur, action: string, objet: string, detail: object = {}) => db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action, objet, detail });
const echec = (erreur: string): { ok: false; erreur: string } => ({ ok: false, erreur });
const rh = (a: Acteur) => a.role === "RH_ADMIN";

/* ───────────── Offre de recrutement créée depuis une position vide ───────────── */

/**
 * Crée une offre (brouillon) qui reprend les éléments de la position : intitulé, service, manager, localisation, type de contrat,
 * fourchette de salaire (grille de l'emploi, ou salaire de référence) et un texte d'offre proposé à partir de la fiche de poste.
 * Si une offre active pourvoit déjà la position, on la renvoie au lieu d'en créer une seconde.
 */
export async function creerOffreDepuisPosition(db: Db, a: Acteur, idPoste: number): Promise<Resultat<{ id: number; existante: boolean }>> {
  if (!rh(a)) return echec("Réservé à la RH.");
  const [p] = await db.select().from(postes).where(eq(postes.id, idPoste));
  if (!p) return echec("Position introuvable.");
  if (p.statut === "ferme") return echec("Cette position est fermée : rouvrez-la avant de recruter.");
  if (p.statut === "pourvu" && p.idTitulaire) {
    const [t] = await db.select({ s: collaborateurs.statut }).from(collaborateurs).where(eq(collaborateurs.idCollaborateur, p.idTitulaire));
    if (t && t.s !== "sorti") return echec("Cette position est occupée : elle n'est pas à pourvoir.");
  }
  const [deja] = await db.select({ id: offres.id }).from(offres).where(and(eq(offres.idPoste, idPoste), inArray(offres.statut, ["Brouillon", "Publiée"])));
  if (deja) return { ok: true, id: deja.id, existante: true };
  const [e] = p.idEmploi ? await db.select().from(emplois).where(eq(emplois.id, p.idEmploi)) : [];
  const [m] = p.idManagerPoste ? await db.select({ p: collaborateurs.prenom, n: collaborateurs.nom }).from(collaborateurs).where(eq(collaborateurs.idCollaborateur, p.idManagerPoste)) : [];
  const g = niveauGrille(e?.codeGrille ?? codeGrilleDepuisSalaire(p.salaireReference ? Number(p.salaireReference) * 12 : null));
  const ref = p.salaireReference ? Math.round(Number(p.salaireReference) * 12) : null;
  const salaireMin = ref ? Math.min(ref, g.min) : g.min, salaireMax = g.max ?? (ref ? Math.round(ref * 1.15) : null);
  const s = suggestionOffre({ intitule: p.intitule, typeContrat: p.typeContrat, localisation: p.etablissement, service: p.codeService, manager: m ? `${m.p} ${m.n}` : null, salaireMin, salaireMax, classification: p.niveauClassification },
    e?.fiche ?? null, p.fichePoste ?? null, (await getEntreprise(db)).nom.replace(/\s*\(.*\)$/, ""));
  const [o] = await db.insert(offres).values({ intitule: p.intitule, codeService: p.codeService, idManager: p.idManagerPoste, typeContrat: ["CDI", "CDD", "Alternance", "Stage", "Freelance"].includes(p.typeContrat) ? p.typeContrat : "CDI",
    nbPostes: 1, description: s.description, competences: s.competences || null, idCreateur: a.idUtilisateur, idPoste, localisation: p.etablissement,
    salaireMin: salaireMin ? String(salaireMin) : null, salaireMax: salaireMax ? String(salaireMax) : null }).returning({ id: offres.id });
  await journal(db, a, "offre_creee_depuis_position", String(o.id), { position: p.code });
  return { ok: true, id: o.id, existante: false };
}

/* ───────────── Affectation d'un salarié à une position (code poste), avec motif ───────────── */

/** Position actuelle d'un salarié (position pourvue dont il est titulaire). */
export async function positionDe(db: Db, idCollaborateur: number) {
  const [p] = await db.select().from(postes).where(and(eq(postes.idTitulaire, idCollaborateur), eq(postes.statut, "pourvu")));
  return p ?? null;
}
export async function historiqueAffectations(db: Db, idCollaborateur: number) {
  return db.select().from(affectationsPositions).where(eq(affectationsPositions.idCollaborateur, idCollaborateur)).orderBy(desc(affectationsPositions.dateEffet), desc(affectationsPositions.id));
}

/**
 * Rattache un salarié à une position. S'il occupait déjà une position, c'est un changement : le motif est obligatoire
 * (promotion, mobilité interne…), l'ancienne position redevient à pourvoir et le dossier reprend l'intitulé, le service,
 * la classification et le manager de la nouvelle position. Tout est historisé (affectations) et tracé au journal.
 */
export async function affecterPosition(db: Db, a: Acteur, idCollaborateur: number, idPoste: number, motif: string, commentaire: string, dateEffet: string): Promise<Resultat<{ liberee: string | null }>> {
  if (!rh(a)) return echec("Réservé à la RH.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateEffet)) return echec("Date d'effet invalide.");
  const [c] = await db.select().from(collaborateurs).where(eq(collaborateurs.idCollaborateur, idCollaborateur));
  if (!c || c.statut === "sorti") return echec("Salarié introuvable ou sorti.");
  const [p] = await db.select().from(postes).where(eq(postes.id, idPoste));
  if (!p) return echec("Position introuvable.");
  if (p.statut === "ferme") return echec("Cette position est fermée.");
  if (p.idTitulaire && p.idTitulaire !== idCollaborateur) {
    const [t] = await db.select({ s: collaborateurs.statut, n: collaborateurs.nom, pr: collaborateurs.prenom }).from(collaborateurs).where(eq(collaborateurs.idCollaborateur, p.idTitulaire));
    if (t && t.s !== "sorti" && p.statut === "pourvu") return echec(`Cette position est déjà occupée par ${t.pr} ${t.n}.`);
  }
  const ancienne = await positionDe(db, idCollaborateur);
  if (ancienne?.id === idPoste) return echec("Le salarié occupe déjà cette position.");
  const m = motif.trim() || (ancienne ? "" : MOTIF_INITIAL);
  if (ancienne && m.length < 3) return echec("Indiquez le motif du changement de position (promotion, mobilité interne…).");
  if (ancienne) await db.update(postes).set({ statut: "ouvert", idTitulaire: null }).where(eq(postes.id, ancienne.id));
  await db.update(postes).set({ statut: "pourvu", idTitulaire: idCollaborateur }).where(eq(postes.id, idPoste));
  await db.update(collaborateurs).set({ intitulePoste: p.intitule, codeService: p.codeService, niveauClassification: p.niveauClassification, ...(p.idManagerPoste && p.idManagerPoste !== idCollaborateur ? { idManager: p.idManagerPoste } : {}) })
    .where(eq(collaborateurs.idCollaborateur, idCollaborateur));
  await db.insert(affectationsPositions).values({ idCollaborateur, idPoste, codePoste: p.code, idPosteAncien: ancienne?.id ?? null, codeAncien: ancienne?.code ?? null, motif: m.slice(0, 80), commentaire: commentaire.trim().slice(0, 300) || null, dateEffet, idUtilisateur: a.idUtilisateur });
  await journal(db, a, "position_affectee", p.code, { idCollaborateur, motif: m, ancienne: ancienne?.code ?? null, dateEffet });
  return { ok: true, liberee: ancienne?.code ?? null };
}

/** Positions qu'un salarié peut rejoindre : à pourvoir (ouvertes sans titulaire en poste). */
export async function positionsDisponibles(db: Db) {
  const l = await db.select().from(postes).where(ne(postes.statut, "ferme"));
  const ids = l.map((p) => p.idTitulaire).filter((x): x is number => x !== null);
  const sortis = new Set(ids.length ? (await db.select({ id: collaborateurs.idCollaborateur }).from(collaborateurs).where(and(inArray(collaborateurs.idCollaborateur, ids), eq(collaborateurs.statut, "sorti")))).map((x) => x.id) : []);
  return l.filter((p) => !p.idTitulaire || sortis.has(p.idTitulaire)).sort((x, y) => x.code.localeCompare(y.code));
}

/* ───────────── Modification des éléments clés : codes emploi et positions ───────────── */

export type MajEmploi = { intitule: string; codeService: string; niveauClassification: string; typeContrat: string; dateFinPrevue: string | null; codeGrille: number; idEmploiManager: number | null };
export async function modifierEmploi(db: Db, a: Acteur, id: number, d: MajEmploi): Promise<Resultat> {
  if (!rh(a)) return echec("Réservé à la RH.");
  if (d.intitule.trim().length < 3) return echec("Intitulé de l'emploi obligatoire.");
  if (!/^[A-Z]{2,10}$/.test(d.codeService)) return echec("Service invalide.");
  if (d.niveauClassification.trim().length < 3) return echec("Classification obligatoire.");
  if (!GRILLE.some((g) => g.code === d.codeGrille)) return echec("Code grille invalide (1 à 10).");
  if (d.typeContrat === "CDI" && d.dateFinPrevue) return echec("Un emploi en CDI n'a pas de date de fin.");
  if (d.idEmploiManager === id) return echec("Un emploi ne peut pas être son propre emploi manager.");
  const r = await db.update(emplois).set({ intitule: d.intitule.trim().slice(0, 100), codeService: d.codeService, bu: bu(d.codeService), csp: csp(d.niveauClassification), niveauClassification: d.niveauClassification.trim(),
    typeContrat: d.typeContrat, dateFinPrevue: d.typeContrat === "CDI" ? null : d.dateFinPrevue || null, codeGrille: d.codeGrille, idEmploiManager: d.idEmploiManager }).where(eq(emplois.id, id)).returning({ code: emplois.code });
  if (!r.length) return echec("Emploi introuvable.");
  await journal(db, a, "emploi_modifie", r[0].code, d);
  return { ok: true };
}

export type MajPosition = { intitule: string; etablissement: string; idManagerPoste: number | null; typeContrat: string; salaireReference: number | null; niveauClassification: string };
export async function modifierPosition(db: Db, a: Acteur, id: number, d: MajPosition): Promise<Resultat> {
  if (!rh(a)) return echec("Réservé à la RH.");
  if (d.intitule.trim().length < 3) return echec("Intitulé obligatoire.");
  if (d.etablissement.trim().length < 3) return echec("Établissement obligatoire.");
  if (d.niveauClassification.trim().length < 3) return echec("Classification obligatoire.");
  if (d.idManagerPoste) { const [m] = await db.select({ id: collaborateurs.idCollaborateur }).from(collaborateurs).where(eq(collaborateurs.idCollaborateur, d.idManagerPoste)); if (!m) return echec("Manager introuvable."); }
  const r = await db.update(postes).set({ intitule: d.intitule.trim().slice(0, 100), etablissement: d.etablissement.trim(), idManagerPoste: d.idManagerPoste, typeContrat: d.typeContrat,
    salaireReference: d.salaireReference ? String(d.salaireReference) : null, niveauClassification: d.niveauClassification.trim(), csp: csp(d.niveauClassification) }).where(eq(postes.id, id)).returning({ code: postes.code });
  if (!r.length) return echec("Position introuvable.");
  await journal(db, a, "position_modifiee", r[0].code, d);
  return { ok: true };
}

/* ───────────── Onboarding ───────────── */

/** Coche ou décoche un élément de la checklist d'onboarding (RH, ou manager de la position). */
export async function basculerOnboarding(db: Db, a: Acteur, idContrat: number, cle: string, fait: boolean, nom: string): Promise<Resultat> {
  const [c] = await db.select().from(contratsEmbauche).where(eq(contratsEmbauche.id, idContrat));
  if (!c) return echec("Contrat introuvable.");
  if (!rh(a)) {
    const [p] = await db.select({ m: postes.idManagerPoste }).from(postes).where(eq(postes.id, c.idPoste));
    if (a.role !== "MANAGER" || !p || p.m !== a.idCollaborateur) return echec("Action non autorisée.");
  }
  if (!contratFinalise(c.statut)) return echec("L'onboarding s'ouvre une fois le contrat signé par le salarié.");
  const { CHECKLIST_ONBOARDING } = await import("./entree-lot80");
  if (!CHECKLIST_ONBOARDING.some((t) => t.cle === cle)) return echec("Élément inconnu.");
  const etat: EtatOnboarding[] = [...(c.onboarding ?? []).filter((x) => x.cle !== cle), { cle, fait, ...(fait ? { le: new Date().toISOString(), par: nom } : {}) }];
  await db.update(contratsEmbauche).set({ onboarding: etat }).where(eq(contratsEmbauche.id, idContrat));
  await journal(db, a, "onboarding_maj", String(idContrat), { cle, fait });
  return { ok: true };
}
