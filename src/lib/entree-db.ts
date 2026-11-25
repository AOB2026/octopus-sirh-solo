import { createHash, randomBytes } from "node:crypto";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { candidats, collaborateurs, contratsEmbauche, contratsPieces, documents, emplois, infosPersonnelles, journalAudit, offres, postes, utilisateurs } from "@/db/schema";
import type { Acteur, Resultat } from "./gta-db";
import { nirValide, articlesGeneres, codePositionSuivant, contactUrgenceTexte, FORMAT_POSITION, REFERENTIEL_EMPLOIS, CIRCUIT, codeGrilleDepuisSalaire, type TexteModifie, codeSuivant, ficheEmploiDefaut, ficheEnTexte, GRILLE, type FicheEmploi, controlerContrat, controlerInfos, emailPro, etapeSuivante, periodeEssai, STATUTS_CONTRAT, type SaisieContrat, type StatutContrat } from "./entree";
import { TAILLE_MAX_OCTETS, typeReel } from "./adp-db";
import { bu, csp, etablissement, societe } from "./organisation";
import { PARAM_REG_DEFAUT } from "./paie-reglementaire";
import { getEntreprise } from "./parametres";
import { genererContratPdf } from "./entree-pdf";
import { notifier, utilisateursDeCollaborateurs, utilisateursRH } from "./notifications-db";

/**
 * Module Entrée (lot 51). Circuit d'un contrat : validation RH → validation du manager du poste → signature du RRH →
 * envoi au salarié d'un lien de signature électronique (simulée, valable 14 jours) → création du profil salarié.
 * Chaque étape est horodatée dans le contrat et tracée au journal ; rien n'est écrasé.
 */
const SMIC_MENSUEL = Math.round(PARAM_REG_DEFAUT.smicHoraire * PARAM_REG_DEFAUT.heuresLegales * 100) / 100;
const journal = (db: Db, a: Acteur | null, action: string, objet: string, detail: object = {}) => db.insert(journalAudit).values({ idUtilisateur: a?.idUtilisateur ?? null, action, objet, detail });

async function nomActeur(db: Db, a: Acteur) {
  if (a.idCollaborateur === null) return "Administrateur";
  const [c] = await db.select({ p: collaborateurs.prenom, n: collaborateurs.nom }).from(collaborateurs).where(eq(collaborateurs.idCollaborateur, a.idCollaborateur));
  return c ? `${c.p} ${c.n}` : "Administrateur";
}

/* ───────────── Postes ───────────── */
export async function assurerPostesDepuisCollaborateurs(db: Db): Promise<number> {
  const [{ n }] = await db.select({ n: sql<number>`count(*)` }).from(postes);
  if (Number(n) > 0) return 0;
  const l = await db.select().from(collaborateurs).where(eq(collaborateurs.statut, "en_poste")).orderBy(asc(collaborateurs.idCollaborateur));
  const codes: string[] = [];
  for (const c of l) {
    const code = codePositionSuivant(codes); codes.push(code);
    await db.insert(postes).values({ code, intitule: c.intitulePoste, codeService: c.codeService, bu: bu(c.codeService), etablissement: etablissement(c.codeService, c.idCollaborateur), csp: csp(c.niveauClassification),
      niveauClassification: c.niveauClassification, typeContrat: c.typeContrat, salaireReference: c.salaireBrutMensuel, idManagerPoste: c.idManager, statut: "pourvu", idTitulaire: c.idCollaborateur });
  }
  // Trois postes ouverts (fictifs) pour la démonstration
  const mgr = (s: string) => l.find((c) => c.codeService === s && l.some((x) => x.idManager === c.idCollaborateur))?.idCollaborateur ?? null;
  for (const [s, i, cl, e] of [["VENTES", "Conseiller de vente", "Employé N2", "Magasin de Montreuil"], ["LOG", "Préparateur de commandes", "Employé N1", "Entrepôt de Gonesse"], ["RH", "Chargé de recrutement", "TAM N2", "Siège (Paris 8e)"]] as const) {
    const code = codePositionSuivant(codes); codes.push(code);
    await db.insert(postes).values({ code, intitule: i, codeService: s, bu: bu(s), etablissement: e, csp: csp(cl), niveauClassification: cl, typeContrat: "CDI", salaireReference: cl.startsWith("TAM") ? "2350" : "1950", idManagerPoste: mgr(s), statut: "ouvert" });
  }
  return l.length + 3;
}

export type SaisiePoste = { intitule: string; codeService: string; etablissement: string; niveauClassification: string; typeContrat: string; salaireReference: number | null; idManagerPoste: number | null; code?: string; idEmploi?: number | null };
export async function creerPoste(db: Db, a: Acteur, d: SaisiePoste, idOrigine: number | null = null): Promise<Resultat<{ id: number; code: string }>> {
  if (a.role !== "RH_ADMIN") return { ok: false, erreur: "Réservé à la RH." };
  if (d.intitule.trim().length < 3) return { ok: false, erreur: "Intitulé du poste obligatoire." };
  if (!/^[A-Z]{2,10}$/.test(d.codeService)) return { ok: false, erreur: "Service invalide." };
  if (d.niveauClassification.trim().length < 3) return { ok: false, erreur: "Classification obligatoire." };
  if (d.idManagerPoste) { const [m] = await db.select().from(collaborateurs).where(eq(collaborateurs.idCollaborateur, d.idManagerPoste)); if (!m) return { ok: false, erreur: "Manager du poste introuvable." }; }
  const existants = (await db.select({ c: postes.code }).from(postes)).map((x) => x.c);
  const code = d.code?.trim().toUpperCase() || codePositionSuivant(existants);
  if (!/^[A-Z0-9-]{3,20}$/.test(code)) return { ok: false, erreur: "Code position : lettres, chiffres et tirets (3 à 20)." };
  if (code.startsWith("EMP-")) return { ok: false, erreur: "Un code position ne commence pas par « EMP- » (réservé aux codes emploi)." };
  if (existants.includes(code)) return { ok: false, erreur: `Le code ${code} existe déjà.` };
  const [r] = await db.insert(postes).values({ code, intitule: d.intitule.trim().slice(0, 100), codeService: d.codeService, bu: bu(d.codeService), etablissement: d.etablissement, csp: csp(d.niveauClassification),
    niveauClassification: d.niveauClassification.trim(), typeContrat: d.typeContrat, salaireReference: d.salaireReference ? String(d.salaireReference) : null, idManagerPoste: d.idManagerPoste, statut: "ouvert", idOrigine, idEmploi: d.idEmploi ?? null }).returning({ id: postes.id });
  await journal(db, a, idOrigine ? "poste_duplique" : "poste_cree", code, { idOrigine });
  return { ok: true, id: r.id, code };
}
export async function dupliquerPoste(db: Db, a: Acteur, id: number) {
  const [p] = await db.select().from(postes).where(eq(postes.id, id));
  if (!p) return { ok: false as const, erreur: "Poste introuvable." };
  return creerPoste(db, a, { intitule: p.intitule, codeService: p.codeService, etablissement: p.etablissement, niveauClassification: p.niveauClassification, typeContrat: p.typeContrat, salaireReference: p.salaireReference ? Number(p.salaireReference) : null, idManagerPoste: p.idManagerPoste, idEmploi: p.idEmploi }, p.id);
}
export async function changerStatutPoste(db: Db, a: Acteur, id: number, statut: "ouvert" | "ferme"): Promise<Resultat> {
  if (a.role !== "RH_ADMIN") return { ok: false, erreur: "Réservé à la RH." };
  const [p] = await db.select().from(postes).where(eq(postes.id, id));
  if (!p || p.statut === "pourvu") return { ok: false, erreur: "Un poste pourvu ne peut pas être fermé ici (déclarez d'abord la sortie du titulaire)." };
  await db.update(postes).set({ statut }).where(eq(postes.id, id));
  await journal(db, a, "poste_statut", p.code, { statut });
  return { ok: true };
}
export async function listerPostes(db: Db, f: { statut?: string; service?: string; q?: string } = {}) {
  const l = await db.select({ p: postes, mPrenom: collaborateurs.prenom, mNom: collaborateurs.nom, eCode: emplois.code, eId: emplois.id }).from(postes).leftJoin(collaborateurs, eq(collaborateurs.idCollaborateur, postes.idManagerPoste)).leftJoin(emplois, eq(emplois.id, postes.idEmploi)).orderBy(asc(postes.code));
  const q = (f.q ?? "").toLowerCase();
  return l.filter((x) => (!f.statut || x.p.statut === f.statut) && (!f.service || x.p.codeService === f.service) && (!q || `${x.p.code} ${x.p.intitule}`.toLowerCase().includes(q)));
}

/* ───────────── Lot 65 : codes emploi, positions, grille ───────────── */
/** Rattache chaque position (poste) sans emploi à un code emploi (même intitulé et même service), en le créant au besoin ; puis renseigne l'emploi du manager. Idempotent, n'écrase rien. */
/** Lot 69 : codes position au format « POS-00001 », distincts des codes emploi (une seule fois, dans l'ordre de création). */
export async function recoderPositions(db: Db): Promise<number> {
  const l = await db.select({ id: postes.id, code: postes.code }).from(postes).orderBy(asc(postes.id));
  const aRecoder = l.filter((p) => !FORMAT_POSITION.test(p.code));
  if (!aRecoder.length) return 0;
  const codes = l.map((p) => p.code);
  for (const p of aRecoder) {
    const code = codePositionSuivant(codes); codes.push(code);
    await db.update(postes).set({ code }).where(eq(postes.id, p.id));
  }
  await journal(db, null, "positions_recodees", String(aRecoder.length), { exemple: `${aRecoder[0].code} → POS-…` });
  return aRecoder.length;
}
/** Lot 69 : applique une fois le référentiel des codes emploi validé par la RH (intitulés et codes grille), positions comprises. */
export async function appliquerReferentielEmplois(db: Db): Promise<number> {
  const [deja] = await db.select({ id: journalAudit.id }).from(journalAudit).where(eq(journalAudit.action, "referentiel_emplois")).limit(1);
  if (deja) return 0;
  let n = 0;
  for (const [code, intitule, grille] of REFERENTIEL_EMPLOIS) {
    const r = await db.update(emplois).set({ intitule, codeGrille: grille }).where(eq(emplois.code, code)).returning({ id: emplois.id });
    if (r.length) { n++; await db.update(postes).set({ intitule }).where(eq(postes.idEmploi, r[0].id)); }
  }
  if (n) await journal(db, null, "referentiel_emplois", String(n), { version: 1 });
  return n;
}
export async function assurerEmplois(db: Db): Promise<number> {
  await recoderPositions(db);
  const sans = await db.select().from(postes).where(sql`${postes.idEmploi} is null`).orderBy(asc(postes.id));
  if (!sans.length) return 0;
  const existants = await db.select().from(emplois);
  const codes = existants.map((e) => e.code);
  const cle = (i: string, s: string) => `${i.trim().toLowerCase()}|${s}`;
  const parCle = new Map(existants.map((e) => [cle(e.intitule, e.codeService), e.id]));
  const groupes = new Map<string, typeof sans>();
  for (const p of sans) { const k = cle(p.intitule, p.codeService); groupes.set(k, [...(groupes.get(k) ?? []), p]); }
  let crees = 0;
  for (const [k, l] of groupes) {
    let id = parCle.get(k);
    if (!id) {
      const p = l[0], max = Math.max(0, ...l.map((x) => Number(x.salaireReference ?? 0) * 12));
      const code = codeSuivant(`EMP-${p.codeService}`, codes); codes.push(code);
      [{ id }] = await db.insert(emplois).values({ code, intitule: p.intitule, codeService: p.codeService, bu: p.bu, csp: p.csp, niveauClassification: p.niveauClassification, typeContrat: p.typeContrat,
        codeGrille: codeGrilleDepuisSalaire(max), fiche: p.fichePoste ? null : ficheEmploiDefaut(p.intitule, p.etablissement) }).returning({ id: emplois.id });
      parCle.set(k, id); crees++;
    }
    await db.update(postes).set({ idEmploi: id }).where(inArray(postes.id, l.map((x) => x.id)));
  }
  // Emploi du manager : celui de la position occupée par le manager le plus fréquent des positions de l'emploi
  const tous = await db.select({ id: postes.id, idEmploi: postes.idEmploi, idManager: postes.idManagerPoste, idTitulaire: postes.idTitulaire, statut: postes.statut }).from(postes);
  const emploiDe = new Map(tous.filter((p) => p.idTitulaire && p.statut === "pourvu").map((p) => [p.idTitulaire!, p.idEmploi]));
  for (const e of await db.select().from(emplois).where(sql`${emplois.idEmploiManager} is null`)) {
    const freq = new Map<number, number>();
    for (const p of tous) if (p.idEmploi === e.id && p.idManager) freq.set(p.idManager, (freq.get(p.idManager) ?? 0) + 1);
    const m = [...freq].sort((x, y) => y[1] - x[1])[0]?.[0];
    const em = m ? emploiDe.get(m) : null;
    if (em && em !== e.id) await db.update(emplois).set({ idEmploiManager: em }).where(eq(emplois.id, e.id));
  }
  return crees;
}

export async function listerEmplois(db: Db, f: { q?: string; service?: string; grille?: string } = {}) {
  await assurerEmplois(db);
  await appliquerReferentielEmplois(db);
  const l = await db.select().from(emplois).orderBy(asc(emplois.code));
  const pos = await db.select({ idEmploi: postes.idEmploi, statut: postes.statut, idTitulaire: postes.idTitulaire }).from(postes);
  const parId = new Map(l.map((e) => [e.id, e]));
  const q = (f.q ?? "").toLowerCase();
  return l.filter((e) => (!f.service || e.codeService === f.service) && (!f.grille || String(e.codeGrille) === f.grille) && (!q || `${e.code} ${e.intitule}`.toLowerCase().includes(q)))
    .map((e) => {
      const mine = pos.filter((p) => p.idEmploi === e.id && p.statut !== "ferme");
      const m = e.idEmploiManager ? parId.get(e.idEmploiManager) : undefined;
      return { e, positions: mine.length, occupees: mine.filter((p) => p.statut === "pourvu").length, aPourvoir: mine.filter((p) => p.statut === "ouvert").length, manager: m ? { id: m.id, code: m.code, intitule: m.intitule } : null };
    });
}

export type SaisieEmploi = { intitule: string; codeService: string; niveauClassification: string; typeContrat: string; dateFinPrevue: string | null; codeGrille: number; idEmploiManager: number | null; fiche: FicheEmploi; code?: string };
export async function creerEmploi(db: Db, a: Acteur, d: SaisieEmploi, idOrigine: number | null = null): Promise<Resultat<{ id: number; code: string }>> {
  if (a.role !== "RH_ADMIN") return { ok: false, erreur: "Réservé à la RH." };
  if (d.intitule.trim().length < 3) return { ok: false, erreur: "Intitulé de l'emploi obligatoire." };
  if (!/^[A-Z]{2,10}$/.test(d.codeService)) return { ok: false, erreur: "Service invalide." };
  if (d.niveauClassification.trim().length < 3) return { ok: false, erreur: "Classification obligatoire." };
  if (!GRILLE.some((g) => g.code === d.codeGrille)) return { ok: false, erreur: "Code grille invalide (1 à 10)." };
  if (d.typeContrat === "CDI" && d.dateFinPrevue) return { ok: false, erreur: "Un emploi en CDI n'a pas de date de fin." };
  if (d.dateFinPrevue && !/^\d{4}-\d{2}-\d{2}$/.test(d.dateFinPrevue)) return { ok: false, erreur: "Date de fin invalide." };
  if (d.idEmploiManager) { const [m] = await db.select({ id: emplois.id }).from(emplois).where(eq(emplois.id, d.idEmploiManager)); if (!m) return { ok: false, erreur: "Emploi du manager introuvable." }; }
  const existants = (await db.select({ c: emplois.code }).from(emplois)).map((x) => x.c);
  const code = d.code?.trim().toUpperCase() || codeSuivant(`EMP-${d.codeService}`, existants);
  if (!/^[A-Z0-9-]{3,24}$/.test(code)) return { ok: false, erreur: "Code emploi : lettres, chiffres et tirets (3 à 24)." };
  if (existants.includes(code)) return { ok: false, erreur: `Le code ${code} existe déjà.` };
  const fiche = Object.fromEntries(Object.entries(d.fiche).map(([k, v]) => [k, String(v).trim().slice(0, 3000)])) as FicheEmploi;
  const [r] = await db.insert(emplois).values({ code, intitule: d.intitule.trim().slice(0, 100), codeService: d.codeService, bu: bu(d.codeService), csp: csp(d.niveauClassification), niveauClassification: d.niveauClassification.trim(),
    typeContrat: d.typeContrat, dateFinPrevue: d.typeContrat === "CDI" ? null : d.dateFinPrevue || null, codeGrille: d.codeGrille, idEmploiManager: d.idEmploiManager, fiche: Object.values(fiche).some((v) => v.length) ? fiche : ficheEmploiDefaut(d.intitule), idOrigine }).returning({ id: emplois.id });
  await journal(db, a, idOrigine ? "emploi_duplique" : "emploi_cree", code, { idOrigine });
  return { ok: true, id: r.id, code };
}

export async function detailEmploi(db: Db, id: number) {
  const [e] = await db.select().from(emplois).where(eq(emplois.id, id));
  if (!e) return null;
  const [m] = e.idEmploiManager ? await db.select().from(emplois).where(eq(emplois.id, e.idEmploiManager)) : [];
  const positions = await listerPositions(db, { emploi: e.code });
  const subordonnes = await db.select({ id: emplois.id, code: emplois.code, intitule: emplois.intitule }).from(emplois).where(eq(emplois.idEmploiManager, id)).orderBy(asc(emplois.code));
  return { e, manager: m ?? null, positions, subordonnes, fiche: e.fiche ?? ficheEmploiDefaut(e.intitule) };
}
export async function majFicheEmploi(db: Db, a: Acteur, id: number, f: FicheEmploi): Promise<Resultat> {
  if (a.role !== "RH_ADMIN") return { ok: false, erreur: "Réservé à la RH." };
  if (f.mission.trim().length < 10) return { ok: false, erreur: "Décrivez la mission principale (10 caractères minimum)." };
  const fiche = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, String(v).trim().slice(0, 3000)])) as FicheEmploi;
  const r = await db.update(emplois).set({ fiche }).where(eq(emplois.id, id)).returning({ code: emplois.code });
  if (!r.length) return { ok: false, erreur: "Emploi introuvable." };
  await journal(db, a, "emploi_fiche", r[0].code);
  return { ok: true };
}

/** Positions (toutes), filtrables par code emploi, société, manager, service, statut, texte. */
export async function listerPositions(db: Db, f: { emploi?: string; societe?: string; manager?: string; service?: string; statut?: string; q?: string } = {}) {
  await assurerEmplois(db);
  const l = await listerPostes(db);
  const ids = [...new Set(l.map((x) => x.p.idTitulaire).filter((v): v is number => v !== null))];
  const tit = new Map((ids.length ? await db.select({ id: collaborateurs.idCollaborateur, prenom: collaborateurs.prenom, nom: collaborateurs.nom, statut: collaborateurs.statut }).from(collaborateurs).where(inArray(collaborateurs.idCollaborateur, ids)) : []).map((c) => [c.id, c]));
  const q = (f.q ?? "").toLowerCase();
  return l.map((x) => { const t = x.p.idTitulaire ? tit.get(x.p.idTitulaire) : undefined; return { ...x, societe: societe(x.p.codeService), titulaire: t && t.statut !== "sorti" ? `${t.prenom} ${t.nom}` : null }; })
    .filter((x) => (!f.emploi || x.eCode === f.emploi) && (!f.societe || x.societe === f.societe) && (!f.manager || String(x.p.idManagerPoste) === f.manager) && (!f.service || x.p.codeService === f.service)
      && (!f.statut || x.p.statut === f.statut) && (!q || `${x.p.code} ${x.p.intitule} ${x.eCode ?? ""} ${x.titulaire ?? ""}`.toLowerCase().includes(q)));
}

export type SaisiePosition = { etablissement: string; idManagerPoste: number | null; typeContrat: string; salaireReference: number | null; idTitulaire: number | null; code?: string };
/** Ajoute une position à un emploi. Sans salarié : elle est à pourvoir. Avec un salarié : elle est pourvue (si le salarié occupait une autre position, celle-ci redevient à pourvoir : mobilité). */
export async function creerPosition(db: Db, a: Acteur, idEmploi: number, d: SaisiePosition): Promise<Resultat<{ id: number; code: string; liberee?: string }>> {
  if (a.role !== "RH_ADMIN") return { ok: false, erreur: "Réservé à la RH." };
  const [e] = await db.select().from(emplois).where(eq(emplois.id, idEmploi));
  if (!e) return { ok: false, erreur: "Emploi introuvable." };
  let ancienne: typeof postes.$inferSelect | undefined;
  if (d.idTitulaire) {
    const [c] = await db.select().from(collaborateurs).where(eq(collaborateurs.idCollaborateur, d.idTitulaire));
    if (!c || c.statut === "sorti") return { ok: false, erreur: "Salarié introuvable ou sorti." };
    [ancienne] = await db.select().from(postes).where(and(eq(postes.idTitulaire, d.idTitulaire), eq(postes.statut, "pourvu")));
  }
  const r = await creerPoste(db, a, { intitule: e.intitule, codeService: e.codeService, etablissement: d.etablissement, niveauClassification: e.niveauClassification, typeContrat: d.typeContrat || e.typeContrat,
    salaireReference: d.salaireReference, idManagerPoste: d.idManagerPoste, code: d.code, idEmploi });
  if (!r.ok) return r;
  if (d.idTitulaire) {
    await db.update(postes).set({ statut: "pourvu", idTitulaire: d.idTitulaire }).where(eq(postes.id, r.id));
    if (ancienne) await db.update(postes).set({ statut: "ouvert", idTitulaire: null }).where(eq(postes.id, ancienne.id));
  }
  await journal(db, a, "position_creee", r.code, { emploi: e.code, titulaire: d.idTitulaire, liberee: ancienne?.code });
  return { ok: true, id: r.id, code: r.code, liberee: ancienne?.code };
}

/** Suppression d'une position à pourvoir (corbeille) : effacée si aucun contrat ne s'y rattache, sinon fermée (historique conservé). */
export async function supprimerPosition(db: Db, a: Acteur, id: number): Promise<Resultat<{ supprimee: boolean }>> {
  if (a.role !== "RH_ADMIN") return { ok: false, erreur: "Réservé à la RH." };
  const [p] = await db.select().from(postes).where(eq(postes.id, id));
  if (!p) return { ok: false, erreur: "Position introuvable." };
  if (p.statut === "pourvu" || p.idTitulaire) return { ok: false, erreur: "Une position occupée ne peut pas être supprimée." };
  const lies = await db.select({ id: contratsEmbauche.id, statut: contratsEmbauche.statut }).from(contratsEmbauche).where(eq(contratsEmbauche.idPoste, id));
  if (lies.some((c) => !["refuse", "annule"].includes(c.statut))) return { ok: false, erreur: "Un contrat en cours porte sur cette position." };
  const [orig] = await db.select({ id: postes.id }).from(postes).where(eq(postes.idOrigine, id)).limit(1);
  if (lies.length || orig) await db.update(postes).set({ statut: "ferme" }).where(eq(postes.id, id));
  else await db.delete(postes).where(eq(postes.id, id));
  await journal(db, a, "position_supprimee", p.code, { fermee: !!(lies.length || orig) });
  return { ok: true, supprimee: !(lies.length || orig) };
}

/** Données des exports Excel (codes emploi, positions). */
export async function feuilleEmplois(db: Db) {
  const l = await listerEmplois(db);
  return { nom: "Codes emploi", colonnes: [{ titre: "Code emploi", cle: "code", largeur: 18 }, { titre: "Intitulé", cle: "intitule", largeur: 32 }, { titre: "Service", cle: "service" }, { titre: "BU", cle: "bu", largeur: 22 }, { titre: "CSP", cle: "csp", largeur: 18 },
    { titre: "Classification", cle: "classification", largeur: 16 }, { titre: "Code grille", cle: "grille", format: "entier" as const }, { titre: "Positions", cle: "positions", format: "entier" as const }, { titre: "Occupées", cle: "occupees", format: "entier" as const },
    { titre: "À pourvoir", cle: "aPourvoir", format: "entier" as const }, { titre: "Emploi du manager", cle: "manager", largeur: 40 }],
    lignes: l.map((x) => ({ code: x.e.code, intitule: x.e.intitule, service: x.e.codeService, bu: x.e.bu, csp: x.e.csp, classification: x.e.niveauClassification, grille: x.e.codeGrille, positions: x.positions, occupees: x.occupees, aPourvoir: x.aPourvoir, manager: x.manager ? `${x.manager.code} · ${x.manager.intitule}` : "" })) };
}
export async function feuillePositions(db: Db, f: Parameters<typeof listerPositions>[1] = {}) {
  const l = await listerPositions(db, f);
  const st: Record<string, string> = { ouvert: "À pourvoir", pourvu: "Pourvue", ferme: "Fermée" };
  return { nom: "Codes positions", colonnes: [{ titre: "Code position", cle: "code", largeur: 16 }, { titre: "Code emploi", cle: "emploi", largeur: 18 }, { titre: "Intitulé", cle: "intitule", largeur: 32 }, { titre: "Société", cle: "societe", largeur: 22 },
    { titre: "Service", cle: "service" }, { titre: "Établissement", cle: "etablissement", largeur: 24 }, { titre: "Manager", cle: "manager", largeur: 24 }, { titre: "Titulaire", cle: "titulaire", largeur: 24 }, { titre: "Statut", cle: "statut", largeur: 12 }],
    lignes: l.map((x) => ({ code: x.p.code, emploi: x.eCode ?? "", intitule: x.p.intitule, societe: x.societe, service: x.p.codeService, etablissement: x.p.etablissement, manager: x.mPrenom ? `${x.mPrenom} ${x.mNom}` : "", titulaire: x.titulaire ?? "", statut: st[x.p.statut] ?? x.p.statut })) };
}

/* ───────────── Contrats ───────────── */
export async function candidatsEligibles(db: Db) {
  return db.select({ id: candidats.id, prenom: candidats.prenom, nom: candidats.nom, email: candidats.email, offre: offres.intitule, etape: candidats.etape })
    .from(candidats).innerJoin(offres, eq(offres.id, candidats.idOffre)).where(inArray(candidats.etape, ["offre_envoyee", "entretien_planifie", "preselectionne"])).orderBy(asc(candidats.nom));
}

export async function creerContrat(db: Db, a: Acteur, idPoste: number, idCandidat: number | null, s: SaisieContrat, ref: string): Promise<Resultat<{ id: number }>> {
  if (a.role !== "RH_ADMIN") return { ok: false, erreur: "Réservé à la RH." };
  const [p] = await db.select().from(postes).where(eq(postes.id, idPoste));
  if (!p || p.statut !== "ouvert") return { ok: false, erreur: "Choisissez un poste ouvert." };
  const err = controlerContrat(s, ref, SMIC_MENSUEL); if (err) return { ok: false, erreur: err };
  const enCours = await db.select({ id: contratsEmbauche.id }).from(contratsEmbauche).where(and(eq(contratsEmbauche.idPoste, idPoste), inArray(contratsEmbauche.statut, CIRCUIT.slice(0, 6))));
  if (enCours.length) return { ok: false, erreur: "Un contrat est déjà en cours pour ce poste." };
  const nom = await nomActeur(db, a);
  const [r] = await db.insert(contratsEmbauche).values({ idPoste, idCandidat, prenom: s.prenom.trim(), nom: s.nom.trim().toUpperCase(), emailPerso: s.emailPerso.trim().toLowerCase(), dateNaissance: s.dateNaissance || null,
    typeContrat: s.typeContrat, dateDebut: s.dateDebut, dateFin: s.dateFin || null, salaireBrut: String(s.salaireBrut), tauxTemps: String(s.tauxTemps), statut: "creation",
    periodeEssai: periodeEssai(s.typeContrat, p.csp, s.dateDebut, s.dateFin || null), idRhEnCharge: a.idUtilisateur,
    etapes: [{ etape: "creation", decision: "créé", par: a.idUtilisateur, nom, le: new Date().toISOString() }], idCreateur: a.idUtilisateur }).returning({ id: contratsEmbauche.id });
  await journal(db, a, "contrat_cree", String(r.id), { poste: p.code });
  return { ok: true, id: r.id };
}

/** Qui peut agir à l'étape courante : RH (validation, signature RRH) ; manager du poste (validation manager ; la RH le supplée si le poste n'a pas de manager). */
export async function peutDecider(db: Db, a: Acteur, c: typeof contratsEmbauche.$inferSelect): Promise<boolean> {
  if (c.statut === "creation") return a.role === "RH_ADMIN";
  if (c.statut === "attente_rh" || c.statut === "attente_rrh") return a.role === "RH_ADMIN";
  if (c.statut === "attente_manager") {
    const [p] = await db.select().from(postes).where(eq(postes.id, c.idPoste));
    return p.idManagerPoste ? a.idCollaborateur === p.idManagerPoste : a.role === "RH_ADMIN";
  }
  return false;
}

export async function deciderContrat(db: Db, a: Acteur, id: number, decision: "valider" | "refuser", motif: string, maintenant = new Date()): Promise<Resultat<{ lien?: string }>> {
  const [c] = await db.select().from(contratsEmbauche).where(eq(contratsEmbauche.id, id));
  if (!c) return { ok: false, erreur: "Contrat introuvable." };
  if (!(await peutDecider(db, a, c))) return { ok: false, erreur: "Vous n'intervenez pas à cette étape." };
  if (decision === "refuser" && motif.trim().length < 3) return { ok: false, erreur: "Indiquez le motif du refus." };
  const nom = await nomActeur(db, a);
  if (c.statut === "creation") return { ok: false, erreur: "Envoyez d'abord le contrat en validation." };
  const suite: StatutContrat = decision === "refuser" ? "creation" : etapeSuivante(c.statut as StatutContrat)!;
  const etape = { etape: c.statut, decision: decision === "refuser" ? "rejeté : retour en création" : c.statut === "attente_rrh" ? "signé (RRH)" : "validé", par: a.idUtilisateur, nom, le: maintenant.toISOString(), ...(motif.trim() ? { motif: motif.trim() } : {}) };
  const maj: Partial<typeof contratsEmbauche.$inferInsert> = { statut: suite, etapes: [...c.etapes, etape] };
  if (suite === "attente_salarie") { maj.jeton = randomBytes(24).toString("hex"); maj.jetonExpire = new Date(maintenant.getTime() + 14 * 86400000); }
  const r = await db.update(contratsEmbauche).set(maj).where(and(eq(contratsEmbauche.id, id), eq(contratsEmbauche.statut, c.statut))).returning({ id: contratsEmbauche.id });
  if (!r.length) return { ok: false, erreur: "Le contrat a changé entre-temps : rechargez la page." };
  await journal(db, a, decision === "refuser" ? "contrat_refuse" : "contrat_etape", String(id), { etape: c.statut });
  if (decision === "refuser") await prevenir(db, nom, id, c.idRhEnCharge ? [c.idRhEnCharge] : await utilisateursRH(db), `Contrat de ${c.prenom} ${c.nom} rejeté`, `Rejeté à l'étape « ${STATUTS_CONTRAT[c.statut as StatutContrat]} » : ${motif.trim()}. Le contrat revient en création pour être corrigé.`);
  else if (suite === "attente_manager" || suite === "attente_rrh") await prevenirEtape(db, nom, { ...c, statut: suite });
  if (suite === "attente_salarie") {
    await journal(db, a, "contrat_envoye_signature", String(id), { destinataire: "e-mail personnel (simulation)" });
    return { ok: true, lien: `/signature/${maj.jeton}` };
  }
  return { ok: true };
}

export async function contratParJeton(db: Db, jeton: string) {
  if (!/^[a-f0-9]{48}$/.test(jeton)) return null;
  const [c] = await db.select().from(contratsEmbauche).where(eq(contratsEmbauche.jeton, jeton));
  if (!c) return null;
  const [p] = await db.select().from(postes).where(eq(postes.id, c.idPoste));
  return { c, p };
}
export const empreinteContrat = (c: typeof contratsEmbauche.$inferSelect, p: typeof postes.$inferSelect) =>
  createHash("sha256").update(JSON.stringify({ id: c.id, prenom: c.prenom, nom: c.nom, type: c.typeContrat, debut: c.dateDebut, fin: c.dateFin, salaire: c.salaireBrut, temps: c.tauxTemps, poste: p.code, classification: p.niveauClassification })).digest("hex");

/** Signature électronique (simulée) par le salarié, depuis le lien reçu par e-mail : nom saisi identique, case d'acceptation, lien non expiré. */
/** Signature du futur salarié : signature manuscrite (souris ou doigt, image PNG) et/ou nom saisi, plus la mention « lu et approuvé ». */
export async function signerContrat(db: Db, jeton: string, saisie: string | { nom?: string; image?: string }, accepte: boolean, maintenant = new Date()): Promise<Resultat> {
  const x = await contratParJeton(db, jeton);
  if (!x || x.c.statut !== "attente_salarie") return { ok: false, erreur: "Lien invalide ou contrat déjà signé." };
  if (!x.c.jetonExpire || x.c.jetonExpire < maintenant) return { ok: false, erreur: "Ce lien a expiré : contactez le service RH." };
  const s = typeof saisie === "string" ? { nom: saisie } : saisie;
  const image = s.image && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(s.image) && s.image.length < 400_000 ? s.image : undefined;
  const norm = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
  if (!image && norm(s.nom ?? "") !== norm(`${x.c.prenom} ${x.c.nom}`)) return { ok: false, erreur: s.image ? "Signature illisible : signez à nouveau dans le cadre." : "Signez dans le cadre (souris ou doigt)." };
  if (!accepte) return { ok: false, erreur: "Cochez la case pour confirmer que vous avez lu et acceptez le contrat." };
  const signature = { nom: `${x.c.prenom} ${x.c.nom}`, le: maintenant.toISOString(), empreinte: empreinteContrat(x.c, x.p), ...(image ? { image } : {}) };
  await db.update(contratsEmbauche).set({ statut: "signe", signatureSalarie: signature, jeton: null, etapes: [...x.c.etapes, { etape: "attente_salarie", decision: "signé (salarié)", par: null, nom: signature.nom, le: signature.le }] }).where(eq(contratsEmbauche.id, x.c.id));
  await journal(db, null, "contrat_signe_salarie", String(x.c.id), { empreinte: signature.empreinte.slice(0, 16) });
  await notifier(db, await utilisateursRH(db), { titre: "Contrat signé par le salarié", message: `${x.c.prenom} ${x.c.nom} : créez son profil`, lien: `/entree/contrats/${x.c.id}` });
  return { ok: true };
}

/** Création du profil salarié à partir du contrat signé (et du candidat) : dossier, infos personnelles, contrat PDF, poste pourvu. */
export async function creerProfil(db: Db, a: Acteur, id: number): Promise<Resultat<{ idCollaborateur: number; compte: { email: string; motDePasse: string } | null }>> {
  if (a.role !== "RH_ADMIN") return { ok: false, erreur: "Réservé à la RH." };
  const [c] = await db.select().from(contratsEmbauche).where(eq(contratsEmbauche.id, id));
  if (!c || c.statut !== "signe") return { ok: false, erreur: "Le contrat doit être signé par le salarié." };
  const [p] = await db.select().from(postes).where(eq(postes.id, c.idPoste));
  const [{ max }] = await db.select({ max: sql<number>`coalesce(max(${collaborateurs.idCollaborateur}), 1000)` }).from(collaborateurs);
  const idc = Number(max) + 1;
  const pris = new Set([...(await db.select({ e: collaborateurs.email }).from(collaborateurs)).map((x) => x.e), ...(await db.select({ e: utilisateurs.email }).from(utilisateurs)).map((x) => x.e)]);
  const email = emailPro(c.prenom, c.nom, pris);
  if (!c.dateNaissance) return { ok: false, erreur: "Date de naissance manquante." };
  await db.insert(collaborateurs).values({ idCollaborateur: idc, nom: c.nom, prenom: c.prenom, email, dateNaissance: c.dateNaissance, dateEmbauche: c.dateDebut, typeContrat: c.typeContrat, codeService: p.codeService,
    intitulePoste: p.intitule, niveauClassification: p.niveauClassification, salaireBrutMensuel: c.salaireBrut, tauxTempsTravail: c.tauxTemps, soldeCp: "0", soldeRtt: "0", idManager: p.idManagerPoste,
    profilAcces: "COLLABORATEUR", dateFinContrat: c.dateFin });
  const i = c.infosSalarie ?? {};
  await db.insert(infosPersonnelles).values({ idCollaborateur: idc, emailPerso: c.emailPerso, adresse: i.adresse || null, codePostal: i.codePostal || null, ville: i.ville || null, telephone: i.telephone || null,
    situationFamiliale: i.situationFamiliale || null, contactUrgence: i.contactUrgence || null }).onConflictDoNothing();
  for (const x of await db.select().from(contratsPieces).where(eq(contratsPieces.idContrat, c.id)))
    await db.insert(documents).values({ idCollaborateur: idc, categorie: x.nature === "photo" ? "Autre" : "Pièce d'identité", nomFichier: x.nature === "photo" ? `photo.${x.nomFichier.split(".").pop()}` : x.nomFichier, typeMime: x.typeMime, tailleOctets: x.tailleOctets, contenu: x.contenu, dateDocument: c.dateDebut, idDeposant: a.idUtilisateur });
  const pdf = await genererContratPdf(c, p, await getEntreprise(db));
  const [doc] = await db.insert(documents).values({ idCollaborateur: idc, categorie: "Contrat", nomFichier: `contrat-${p.code}-${c.nom}.pdf`.replace(/[^\w.-]/g, "_"), typeMime: "application/pdf", tailleOctets: pdf.length, contenu: Buffer.from(pdf), dateDocument: c.dateDebut, genere: true, idDeposant: a.idUtilisateur }).returning({ id: documents.id });
  await db.update(postes).set({ statut: "pourvu", idTitulaire: idc }).where(eq(postes.id, p.id));
  if (c.idCandidat) await db.update(candidats).set({ etape: "integre", dateIntegration: c.dateDebut, majLe: new Date() }).where(eq(candidats.id, c.idCandidat));
  await db.update(contratsEmbauche).set({ statut: "profil_cree", idCollaborateurCree: idc, idDocument: doc.id, etapes: [...c.etapes, { etape: "signe", decision: "profil créé", par: a.idUtilisateur, nom: await nomActeur(db, a), le: new Date().toISOString() }] }).where(eq(contratsEmbauche.id, id));
  try { const { assurerAffectationsInitiales } = await import("./cycles-db"); await assurerAffectationsInitiales(db); } catch { /* cycle à affecter manuellement */ }
  await journal(db, a, "profil_cree_depuis_contrat", String(idc), { contrat: id, poste: p.code });
  // Lot 72 : compte de connexion créé avec le profil (retrouvable dans « Comptes », mot de passe provisoire à changer)
  const { creerCompteCollaborateur } = await import("./compte-db");
  const cpt = await creerCompteCollaborateur(db, { idUtilisateur: a.idUtilisateur, role: "RH_ADMIN" }, idc);
  if (p.idManagerPoste) await notifier(db, await utilisateursDeCollaborateurs(db, [p.idManagerPoste]), { titre: "Nouvel arrivant dans votre équipe", message: `${c.prenom} ${c.nom}, à partir du ${c.dateDebut.split("-").reverse().join("/")}`, lien: `/collaborateurs/${idc}` });
  return { ok: true, idCollaborateur: idc, compte: cpt.ok ? { email: cpt.email, motDePasse: cpt.motDePasse } : null };
}

export async function listerContrats(db: Db, a: Acteur) {
  const l = await db.select({ c: contratsEmbauche, code: postes.code, intitule: postes.intitule, idManagerPoste: postes.idManagerPoste }).from(contratsEmbauche).innerJoin(postes, eq(postes.id, contratsEmbauche.idPoste)).orderBy(desc(contratsEmbauche.creeLe));
  return a.role === "RH_ADMIN" ? l : l.filter((x) => (a.idCollaborateur !== null && x.idManagerPoste === a.idCollaborateur) || x.c.redacteurs.includes(a.idUtilisateur));
}
export { STATUTS_CONTRAT };

/* ───────────── Lot 63 : création, co-rédaction, lien du futur salarié, commentaires, alertes et courriels ───────────── */
type Contrat = typeof contratsEmbauche.$inferSelect;
const LIEN_INFOS_JOURS = 30;

/** Alerte (cloche) + courriel (simulé : tracé dans le contrat et au journal, aucun envoi réel). */
async function prevenir(db: Db, par: string, id: number, idsUtilisateurs: number[], objet: string, corps: string) {
  const ids = [...new Set(idsUtilisateurs)];
  if (!ids.length) return;
  await notifier(db, ids, { titre: objet, message: corps.slice(0, 200), lien: `/entree/contrats/${id}` });
  const mails = (await db.select({ e: utilisateurs.email }).from(utilisateurs).where(inArray(utilisateurs.id, ids))).map((x) => x.e);
  const [c] = await db.select({ courriels: contratsEmbauche.courriels }).from(contratsEmbauche).where(eq(contratsEmbauche.id, id));
  await db.update(contratsEmbauche).set({ courriels: [...(c?.courriels ?? []), { a: mails.join(", "), objet, corps, le: new Date().toISOString(), par }] }).where(eq(contratsEmbauche.id, id));
}
/** Une seule personne nommée par étape (lot 66) : la RH en charge (création, validation RH, signé), le manager de la position, le RRH, le futur salarié. */
const RRH = /\b(DRH|RRH)\b|responsable (des )?ressources humaines|directeur des ressources humaines|directrice des ressources humaines/i;
export async function interlocuteursRh(db: Db, idRhEnCharge: number | null) {
  const rh = await db.select({ id: utilisateurs.id, email: utilisateurs.email, p: collaborateurs.prenom, n: collaborateurs.nom, poste: collaborateurs.intitulePoste }).from(utilisateurs)
    .leftJoin(collaborateurs, eq(collaborateurs.idCollaborateur, utilisateurs.idCollaborateur)).where(and(eq(utilisateurs.role, "RH_ADMIN"), eq(utilisateurs.actif, true))).orderBy(asc(utilisateurs.id));
  const nom = (x?: (typeof rh)[number]) => (x ? (x.n ? `${x.p} ${x.n}` : "Administrateur RH") : "Service RH");
  const enCharge = rh.find((y) => y.id === idRhEnCharge) ?? rh.find((y) => y.n) ?? rh[0];
  const rrh = rh.find((y) => y.poste && RRH.test(y.poste)) ?? enCharge;
  return { enCharge: enCharge ? { id: enCharge.id, nom: nom(enCharge), email: enCharge.email } : null, rrh: rrh ? { id: rrh.id, nom: nom(rrh), email: rrh.email } : null };
}
export async function responsables(db: Db, c: Pick<Contrat, "statut" | "idPoste" | "idRhEnCharge"> & { prenom?: string; nom?: string }): Promise<{ ids: number[]; noms: string }> {
  const { enCharge, rrh } = await interlocuteursRh(db, c.idRhEnCharge);
  const rh = { ids: enCharge ? [enCharge.id] : [], noms: enCharge?.nom ?? "Service RH" };
  if (c.statut === "attente_manager") {
    const [p] = await db.select({ m: postes.idManagerPoste }).from(postes).where(eq(postes.id, c.idPoste));
    if (p?.m) {
      const [m] = await db.select({ p: collaborateurs.prenom, n: collaborateurs.nom }).from(collaborateurs).where(eq(collaborateurs.idCollaborateur, p.m));
      return { ids: (await utilisateursDeCollaborateurs(db, [p.m])).slice(0, 1), noms: m ? `${m.p} ${m.n}` : "Manager de la position" };
    }
    return rh;
  }
  if (c.statut === "attente_rrh") return { ids: rrh ? [rrh.id] : [], noms: rrh ? `${rrh.nom} (RRH)` : "RRH" };
  if (c.statut === "attente_salarie") return { ids: [], noms: c.prenom ? `${c.prenom} ${c.nom}` : "Futur salarié" };
  if (["creation", "attente_rh", "signe", "profil_cree"].includes(c.statut)) return rh;
  return { ids: [], noms: "" };
}
async function prevenirEtape(db: Db, par: string, c: Contrat) {
  const r = await responsables(db, c);
  const quoi = c.statut === "attente_rrh" ? "à signer (RRH)" : "à valider";
  await prevenir(db, par, c.id, r.ids, `Contrat d'embauche ${quoi} : ${c.prenom} ${c.nom}`, `Étape « ${STATUTS_CONTRAT[c.statut as StatutContrat]} ». Le contrat est consultable en lecture et peut être commenté.`);
}

/** Qui voit le contrat : RH, manager du poste, rédacteurs invités. */
export async function lireContrat(db: Db, a: Acteur, id: number) {
  const [c] = await db.select().from(contratsEmbauche).where(eq(contratsEmbauche.id, id));
  if (!c) return null;
  const [p] = await db.select({ p: postes, mP: collaborateurs.prenom, mN: collaborateurs.nom }).from(postes).leftJoin(collaborateurs, eq(collaborateurs.idCollaborateur, postes.idManagerPoste)).where(eq(postes.id, c.idPoste));
  const estManager = a.idCollaborateur !== null && p.p.idManagerPoste === a.idCollaborateur;
  const redacteur = c.redacteurs.includes(a.idUtilisateur);
  if (a.role !== "RH_ADMIN" && !estManager && !redacteur) return null;
  const pieces = await db.select({ id: contratsPieces.id, nature: contratsPieces.nature, nomFichier: contratsPieces.nomFichier, typeMime: contratsPieces.typeMime }).from(contratsPieces).where(eq(contratsPieces.idContrat, id));
  return { c, p: { ...p.p, managerNom: p.mP ? `${p.mP} ${p.mN}` : undefined }, estManager, redacteur, peutModifier: c.statut === "creation" && (a.role === "RH_ADMIN" || redacteur), peutCommenter: !["profil_cree", "annule", "refuse"].includes(c.statut), pieces };
}

export async function modifierContrat(db: Db, a: Acteur, id: number, s: SaisieContrat, ref: string): Promise<Resultat> {
  const l = await lireContrat(db, a, id);
  if (!l?.peutModifier) return { ok: false, erreur: "Le contrat n'est modifiable qu'à l'étape « Création du contrat », par la RH ou les rédacteurs invités." };
  const err = controlerContrat(s, ref, SMIC_MENSUEL); if (err) return { ok: false, erreur: err };
  await db.update(contratsEmbauche).set({ prenom: s.prenom.trim(), nom: s.nom.trim().toUpperCase(), emailPerso: s.emailPerso.trim().toLowerCase(), dateNaissance: s.dateNaissance || l.c.dateNaissance,
    typeContrat: s.typeContrat, dateDebut: s.dateDebut, dateFin: s.dateFin || null, salaireBrut: String(s.salaireBrut), tauxTemps: String(s.tauxTemps), periodeEssai: periodeEssai(s.typeContrat, l.p.csp, s.dateDebut, s.dateFin || null) }).where(eq(contratsEmbauche.id, id));
  await journal(db, a, "contrat_modifie", String(id));
  return { ok: true };
}

/** Invitation à la rédaction : d'autres RH ou le manager du poste. */
export async function inviterRedacteurs(db: Db, a: Acteur, id: number, ids: number[]): Promise<Resultat> {
  const l = await lireContrat(db, a, id);
  if (!l || a.role !== "RH_ADMIN" || l.c.statut !== "creation") return { ok: false, erreur: "Invitation possible par la RH, pendant la création du contrat." };
  const possibles = new Set([...(await db.select({ id: utilisateurs.id }).from(utilisateurs).where(and(eq(utilisateurs.role, "RH_ADMIN"), eq(utilisateurs.actif, true)))).map((x) => x.id),
    ...(l.p.idManagerPoste ? await utilisateursDeCollaborateurs(db, [l.p.idManagerPoste]) : [])]);
  const nouveaux = [...new Set(ids)].filter((x) => possibles.has(x) && x !== a.idUtilisateur && !l.c.redacteurs.includes(x));
  if (!nouveaux.length) return { ok: false, erreur: "Choisissez au moins une personne (RH ou manager du poste)." };
  await db.update(contratsEmbauche).set({ redacteurs: [...l.c.redacteurs, ...nouveaux] }).where(eq(contratsEmbauche.id, id));
  const nom = await nomActeur(db, a);
  await prevenir(db, nom, id, nouveaux, `Invitation à rédiger le contrat de ${l.c.prenom} ${l.c.nom}`, `${nom} vous invite à compléter et relire le projet de contrat (${l.p.code} · ${l.p.intitule}).`);
  await journal(db, a, "contrat_redacteurs", String(id), { n: nouveaux.length });
  return { ok: true };
}

/** Lien pour le futur salarié (30 jours) ; option : envoi par courriel (simulé) avec un message modifiable. */
export async function genererLienInfos(db: Db, a: Acteur, id: number, envoyer: boolean, message: string, maintenant = new Date(), origine = ""): Promise<Resultat<{ lien: string }>> {
  const l = await lireContrat(db, a, id);
  if (!l?.peutModifier) return { ok: false, erreur: "Lien disponible pendant la création du contrat." };
  const jeton = l.c.jetonInfos && l.c.jetonInfosExpire && l.c.jetonInfosExpire > maintenant ? l.c.jetonInfos : randomBytes(24).toString("hex");
  await db.update(contratsEmbauche).set({ jetonInfos: jeton, jetonInfosExpire: new Date(maintenant.getTime() + LIEN_INFOS_JOURS * 86400000) }).where(eq(contratsEmbauche.id, id));
  const lien = `/embauche/${jeton}`;
  if (envoyer) {
    const nom = await nomActeur(db, a);
    const [c] = await db.select({ courriels: contratsEmbauche.courriels }).from(contratsEmbauche).where(eq(contratsEmbauche.id, id));
    const complet = `${origine}${lien}`, m = message.trim().slice(0, 3000);
    const corps = m.includes("{lien}") ? m.replaceAll("{lien}", complet) : `${m}\n\nVotre lien personnel (valable ${LIEN_INFOS_JOURS} jours) : ${complet}`;
    await db.update(contratsEmbauche).set({ courriels: [...c.courriels, { a: l.c.emailPerso, objet: "Votre arrivée : informations à compléter", corps, le: maintenant.toISOString(), par: nom }] }).where(eq(contratsEmbauche.id, id));
    await journal(db, a, "contrat_lien_infos_envoye", String(id), { destinataire: "e-mail personnel (simulation)" });
  }
  return { ok: true, lien };
}
/** Lot 66 : rédaction directe du contrat à l'étape « Création » ; seuls les passages différents du texte généré sont conservés. */
export async function redigerContrat(db: Db, a: Acteur, id: number, saisie: { preambule: string; articles: Record<string, string>; clauses: string; clausesSup?: { titre: string; texte: string }[] }): Promise<Resultat<{ n: number }>> {
  const l = await lireContrat(db, a, id);
  if (!l?.peutModifier) return { ok: false, erreur: "Le contrat n'est rédigeable qu'à l'étape « Création du contrat », par la RH ou les rédacteurs invités." };
  const g = articlesGeneres(l.c, l.p, await getEntreprise(db));
  const net = (t: string) => t.replace(/\r/g, "").trim().slice(0, 4000);
  const articles: Record<string, string> = {};
  for (const x of g.articles) { const t = net(saisie.articles[x.titre] ?? ""); if (t && t !== x.texte) articles[x.titre] = t; }
  const preambule = net(saisie.preambule), clauses = net(saisie.clauses);
  if (g.articles.some((x) => !net(saisie.articles[x.titre] ?? ""))) return { ok: false, erreur: "Un article ne peut pas être vide (utilisez « Rétablir le texte automatique » pour revenir au modèle)." };
  const sup = (saisie.clausesSup ?? []).map((k) => ({ titre: net(k.titre).slice(0, 120), texte: net(k.texte) })).filter((k) => k.titre || k.texte);
  if (sup.some((k) => !k.titre || !k.texte)) return { ok: false, erreur: "Chaque clause supplémentaire doit avoir un titre et un texte." };
  if (sup.length > 12) return { ok: false, erreur: "12 clauses supplémentaires au maximum." };
  const t: TexteModifie = { ...(preambule && preambule !== g.preambule ? { preambule } : {}), ...(Object.keys(articles).length ? { articles } : {}), ...(clauses ? { clauses } : {}), ...(sup.length ? { clausesSup: sup } : {}) };
  const n = Object.keys(articles).length + (t.preambule ? 1 : 0) + (clauses ? 1 : 0) + sup.length;
  await db.update(contratsEmbauche).set({ texteModifie: n ? t : null }).where(eq(contratsEmbauche.id, id));
  await journal(db, a, "contrat_redige", String(id), { passages: n });
  return { ok: true, n };
}
export async function retablirTexteContrat(db: Db, a: Acteur, id: number): Promise<Resultat> {
  const l = await lireContrat(db, a, id);
  if (!l?.peutModifier) return { ok: false, erreur: "Contrat non modifiable." };
  // Lot 72 : seuls le préambule et les articles reviennent au texte automatique ; les clauses ajoutées sont conservées,
  // et la version rédigée est gardée pour pouvoir annuler le rétablissement.
  const m = l.c.texteModifie;
  if (!m) return { ok: true };
  const { precedent: _p, ...version } = m; void _p;
  const garde: TexteModifie = { ...(m.clauses ? { clauses: m.clauses } : {}), ...(m.clausesSup?.length ? { clausesSup: m.clausesSup } : {}), precedent: version };
  await db.update(contratsEmbauche).set({ texteModifie: garde }).where(eq(contratsEmbauche.id, id));
  await journal(db, a, "contrat_redige", String(id), { passages: 0, retabli: true });
  return { ok: true };
}
/** Annule le dernier rétablissement : la version rédigée à la main revient. */
export async function annulerRetablissement(db: Db, a: Acteur, id: number): Promise<Resultat> {
  const l = await lireContrat(db, a, id);
  if (!l?.peutModifier) return { ok: false, erreur: "Contrat non modifiable." };
  const prec = l.c.texteModifie?.precedent;
  if (!prec) return { ok: false, erreur: "Aucune version à restaurer." };
  await db.update(contratsEmbauche).set({ texteModifie: prec }).where(eq(contratsEmbauche.id, id));
  await journal(db, a, "contrat_redige", String(id), { restaure: true });
  return { ok: true };
}
export async function contratParJetonInfos(db: Db, jeton: string, maintenant = new Date()) {
  if (!/^[a-f0-9]{48}$/.test(jeton)) return null;
  const [c] = await db.select().from(contratsEmbauche).where(eq(contratsEmbauche.jetonInfos, jeton));
  if (!c || c.statut !== "creation" || !c.jetonInfosExpire || c.jetonInfosExpire < maintenant) return null;
  const [p] = await db.select().from(postes).where(eq(postes.id, c.idPoste));
  return { c, p };
}
export type Piece = { nature: "identite" | "titre_sejour" | "photo"; nom: string; contenu: Buffer };
/** Saisie par le futur salarié (sans compte) : contrôles, pièces vérifiées sur leur contenu ; la RH en charge est prévenue. */
export async function soumettreInfos(db: Db, jeton: string, infos: Record<string, string>, pieces: Piece[], ref: string, maintenant = new Date()): Promise<Resultat<{ contact: { nom: string; email: string } | null }>> {
  const x = await contratParJetonInfos(db, jeton, maintenant);
  if (!x) return { ok: false, erreur: "Lien invalide ou expiré : contactez le service RH." };
  const i = Object.fromEntries(Object.entries(infos).map(([k, v]) => [k, String(v).trim().slice(0, 300)]));
  const francais = /^fran[cç]ais/i.test(i.nationalite ?? "");
  const pj = pieces.filter((p) => p.contenu.length);
  const err = controlerInfos(i, ref, francais, pj.some((p) => p.nature !== "photo")); if (err) return { ok: false, erreur: err };
  const lignes = [];
  for (const p of pj) {
    if (p.contenu.length > TAILLE_MAX_OCTETS) return { ok: false, erreur: `« ${p.nom} » dépasse 5 Mo.` };
    const t = typeReel(p.contenu);
    if (!t || (p.nature === "photo" && !t.mime.startsWith("image/"))) return { ok: false, erreur: p.nature === "photo" ? "Photo : PNG ou JPEG." : `« ${p.nom} » : PDF, PNG ou JPEG.` };
    lignes.push({ idContrat: x.c.id, nature: p.nature, nomFichier: `${p.nature}.${t.ext}`, typeMime: t.mime, tailleOctets: p.contenu.length, contenu: p.contenu });
  }
  if (lignes.length) { await db.delete(contratsPieces).where(and(eq(contratsPieces.idContrat, x.c.id), inArray(contratsPieces.nature, [...new Set(lignes.map((l) => l.nature))]))); await db.insert(contratsPieces).values(lignes); }
  if (!(i.nir ?? "").trim() && x.c.infosSalarie?.nir) i.nir = x.c.infosSalarie.nir; // laissé vide : le numéro déjà transmis est conservé
  i.nir = (i.nir ?? "").replace(/\s/g, "").toUpperCase();
  i.nirAVerifier = nirValide(i.nir) ? "" : "1";
  i.contactUrgence = contactUrgenceTexte(i);
  // Les informations mettent le contrat à jour : le préambule (identité) est régénéré même s'il avait été rédigé à la main
  const texteModifie = x.c.texteModifie ? { ...x.c.texteModifie, preambule: undefined } : null;
  await db.update(contratsEmbauche).set({ infosSalarie: i, dateNaissance: i.dateNaissance, infosSoumisesLe: maintenant, texteModifie }).where(eq(contratsEmbauche.id, x.c.id));
  await journal(db, null, "contrat_infos_salarie", String(x.c.id), { pieces: lignes.length });
  await prevenir(db, `${x.c.prenom} ${x.c.nom}`, x.c.id, x.c.idRhEnCharge ? [x.c.idRhEnCharge] : await utilisateursRH(db), `Informations reçues : ${x.c.prenom} ${x.c.nom}`, "Le futur salarié a complété ses informations personnelles. Vous pouvez finaliser le contrat.");
  const { enCharge } = await interlocuteursRh(db, x.c.idRhEnCharge);
  return { ok: true, contact: enCharge ? { nom: enCharge.nom, email: enCharge.email } : null };
}

/** Fin de la création : le contrat part en validation RH (il n'est plus modifiable, sauf rejet). */
export async function envoyerEnValidation(db: Db, a: Acteur, id: number): Promise<Resultat> {
  const l = await lireContrat(db, a, id);
  if (!l || a.role !== "RH_ADMIN" || l.c.statut !== "creation") return { ok: false, erreur: "Seule la RH envoie en validation un contrat en création." };
  if (!l.c.dateNaissance) return { ok: false, erreur: "Date de naissance manquante : complétez-la ou envoyez le lien au futur salarié." };
  const nom = await nomActeur(db, a);
  const r = await db.update(contratsEmbauche).set({ statut: "attente_rh", jetonInfos: null, etapes: [...l.c.etapes, { etape: "creation", decision: "envoyé en validation", par: a.idUtilisateur, nom, le: new Date().toISOString() }] })
    .where(and(eq(contratsEmbauche.id, id), eq(contratsEmbauche.statut, "creation"))).returning();
  if (!r.length) return { ok: false, erreur: "Le contrat a changé entre-temps." };
  await journal(db, a, "contrat_envoye_validation", String(id));
  await prevenirEtape(db, nom, r[0]);
  return { ok: true };
}

/** Commentaire sur un extrait surligné du contrat (création et validation). */
export async function commenterContrat(db: Db, a: Acteur, id: number, extrait: string, texte: string): Promise<Resultat> {
  const l = await lireContrat(db, a, id);
  if (!l?.peutCommenter) return { ok: false, erreur: "Commentaires fermés pour ce contrat." };
  if (texte.trim().length < 2) return { ok: false, erreur: "Écrivez votre commentaire." };
  const nom = await nomActeur(db, a);
  const com = { id: randomBytes(6).toString("hex"), extrait: extrait.trim().slice(0, 300), texte: texte.trim().slice(0, 1000), par: a.idUtilisateur, nom, le: new Date().toISOString(), etape: l.c.statut };
  await db.update(contratsEmbauche).set({ commentaires: [...l.c.commentaires, com] }).where(eq(contratsEmbauche.id, id));
  await journal(db, a, "contrat_commentaire", String(id));
  return { ok: true };
}
export async function resoudreCommentaire(db: Db, a: Acteur, id: number, idCom: string): Promise<Resultat> {
  const l = await lireContrat(db, a, id);
  if (!l) return { ok: false, erreur: "Contrat introuvable." };
  const com = l.c.commentaires.find((x) => x.id === idCom);
  if (!com || (com.par !== a.idUtilisateur && a.role !== "RH_ADMIN")) return { ok: false, erreur: "Commentaire introuvable." };
  await db.update(contratsEmbauche).set({ commentaires: l.c.commentaires.map((x) => (x.id === idCom ? { ...x, resolu: true } : x)) }).where(eq(contratsEmbauche.id, id));
  return { ok: true };
}
export async function lirePieceContrat(db: Db, a: Acteur, idPiece: number) {
  if (a.role !== "RH_ADMIN") return null;
  const [p] = await db.select().from(contratsPieces).where(eq(contratsPieces.id, idPiece));
  return p ?? null;
}
/** Aperçu PDF (filigrane « projet » avant signature). */
export async function apercuContratPdf(db: Db, a: Acteur, id: number) {
  const l = await lireContrat(db, a, id);
  if (!l) return null;
  return { nom: `contrat-${l.p.code}-${l.c.nom}.pdf`.replace(/[^\w.-]/g, "_"), contenu: Buffer.from(await genererContratPdf(l.c, l.p, await getEntreprise(db), !["signe", "profil_cree"].includes(l.c.statut))) };
}

/* ───────────── Lot 63 : référentiel des postes ───────────── */
/** Classifications existantes dans l'entreprise (salariés et postes). */
export async function classifications(db: Db): Promise<string[]> {
  const a = (await db.selectDistinct({ c: collaborateurs.niveauClassification }).from(collaborateurs)).map((x) => x.c);
  const b = (await db.selectDistinct({ c: postes.niveauClassification }).from(postes)).map((x) => x.c);
  const rang = (c: string) => (/^cadre/i.test(c) ? 2 : /^tam/i.test(c) ? 1 : 0);
  return [...new Set([...a, ...b])].filter(Boolean).sort((x, y) => rang(x) - rang(y) || x.localeCompare(y, "fr", { numeric: true }));
}
/** Fiche de poste par défaut (modèle à compléter par la RH). */
export function fichePosteDefaut(p: { intitule: string; codeService: string; etablissement: string; niveauClassification: string; csp: string }, manager?: string): string {
  return [`Intitulé : ${p.intitule}`, `Rattachement : service ${p.codeService}${manager ? `, sous la responsabilité de ${manager}` : ""}, ${p.etablissement}`, `Classification : ${p.niveauClassification} (${p.csp}), IDCC 2216`, "",
    "Mission principale :", `- Assurer les activités de ${p.intitule.toLowerCase()} dans le respect des procédures et des objectifs du service.`, "",
    "Activités :", "- Réaliser les tâches courantes du poste et en rendre compte.", "- Contribuer à la qualité du service et à la satisfaction des clients internes et externes.", "- Respecter les règles d'hygiène, de sécurité et le règlement intérieur.", "",
    "Compétences attendues :", "- Rigueur, sens de l'organisation et du travail en équipe.", "- Maîtrise des outils du poste.", "", "(Modèle généré automatiquement : à compléter par la RH.)"].join("\n");
}
export async function detailPoste(db: Db, id: number) {
  const [x] = await db.select({ p: postes, mP: collaborateurs.prenom, mN: collaborateurs.nom }).from(postes).leftJoin(collaborateurs, eq(collaborateurs.idCollaborateur, postes.idManagerPoste)).where(eq(postes.id, id));
  if (!x) return null;
  const manager = x.mP ? `${x.mP} ${x.mN}` : null;
  const contrats = await db.select().from(contratsEmbauche).where(eq(contratsEmbauche.idPoste, id)).orderBy(desc(contratsEmbauche.creeLe));
  const ids = [...new Set([x.p.idTitulaire, ...contrats.map((c) => c.idCollaborateurCree)].filter((v): v is number => v !== null))];
  const salaries = ids.length ? await db.select().from(collaborateurs).where(inArray(collaborateurs.idCollaborateur, ids)) : [];
  const [e] = x.p.idEmploi ? await db.select().from(emplois).where(eq(emplois.id, x.p.idEmploi)) : [];
  const defaut = e?.fiche ? `Intitulé : ${x.p.intitule}\nRattachement : service ${x.p.codeService}${manager ? `, sous la responsabilité de ${manager}` : ""}, ${x.p.etablissement}\n\n${ficheEnTexte(e.fiche)}` : fichePosteDefaut(x.p, manager ?? undefined);
  return { poste: x.p, emploi: e ?? null, manager, contrats, salaries: salaries.map((c) => ({ ...c, titulaire: c.idCollaborateur === x.p.idTitulaire })), fiche: x.p.fichePoste ?? defaut, ficheDefaut: !x.p.fichePoste };
}
export async function majFichePoste(db: Db, a: Acteur, id: number, texte: string): Promise<Resultat> {
  if (a.role !== "RH_ADMIN") return { ok: false, erreur: "Réservé à la RH." };
  if (texte.trim().length < 20) return { ok: false, erreur: "Fiche de poste trop courte." };
  const r = await db.update(postes).set({ fichePoste: texte.trim().slice(0, 8000) }).where(eq(postes.id, id)).returning({ code: postes.code });
  if (!r.length) return { ok: false, erreur: "Poste introuvable." };
  await journal(db, a, "poste_fiche", r[0].code);
  return { ok: true };
}
/** Postes à pourvoir : ouverts sans titulaire en poste. */
export async function postesAPourvoir(db: Db) {
  const l = await listerPostes(db);
  const sortis = new Set((await db.select({ id: collaborateurs.idCollaborateur }).from(collaborateurs).where(eq(collaborateurs.statut, "sorti"))).map((x) => x.id));
  return l.filter((x) => x.p.statut !== "ferme" && (!x.p.idTitulaire || sortis.has(x.p.idTitulaire)));
}
