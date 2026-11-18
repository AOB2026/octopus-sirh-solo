import { createHash, randomBytes } from "node:crypto";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { candidats, collaborateurs, contratsEmbauche, documents, infosPersonnelles, journalAudit, offres, postes, utilisateurs } from "@/db/schema";
import type { Acteur, Resultat } from "./gta-db";
import { CIRCUIT, codeSuivant, controlerContrat, emailPro, etapeSuivante, STATUTS_CONTRAT, type SaisieContrat, type StatutContrat } from "./entree";
import { bu, csp, etablissement } from "./organisation";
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
    const code = codeSuivant(c.codeService, codes); codes.push(code);
    await db.insert(postes).values({ code, intitule: c.intitulePoste, codeService: c.codeService, bu: bu(c.codeService), etablissement: etablissement(c.codeService, c.idCollaborateur), csp: csp(c.niveauClassification),
      niveauClassification: c.niveauClassification, typeContrat: c.typeContrat, salaireReference: c.salaireBrutMensuel, idManagerPoste: c.idManager, statut: "pourvu", idTitulaire: c.idCollaborateur });
  }
  // Trois postes ouverts (fictifs) pour la démonstration
  const mgr = (s: string) => l.find((c) => c.codeService === s && l.some((x) => x.idManager === c.idCollaborateur))?.idCollaborateur ?? null;
  for (const [s, i, cl, e] of [["VENTES", "Conseiller de vente", "Employé N2", "Magasin de Montreuil"], ["LOG", "Préparateur de commandes", "Employé N1", "Entrepôt de Gonesse"], ["RH", "Chargé de recrutement", "TAM N2", "Siège (Paris 8e)"]] as const) {
    const code = codeSuivant(s, codes); codes.push(code);
    await db.insert(postes).values({ code, intitule: i, codeService: s, bu: bu(s), etablissement: e, csp: csp(cl), niveauClassification: cl, typeContrat: "CDI", salaireReference: cl.startsWith("TAM") ? "2350" : "1950", idManagerPoste: mgr(s), statut: "ouvert" });
  }
  return l.length + 3;
}

export type SaisiePoste = { intitule: string; codeService: string; etablissement: string; niveauClassification: string; typeContrat: string; salaireReference: number | null; idManagerPoste: number | null; code?: string };
export async function creerPoste(db: Db, a: Acteur, d: SaisiePoste, idOrigine: number | null = null): Promise<Resultat<{ id: number; code: string }>> {
  if (a.role !== "RH_ADMIN") return { ok: false, erreur: "Réservé à la RH." };
  if (d.intitule.trim().length < 3) return { ok: false, erreur: "Intitulé du poste obligatoire." };
  if (!/^[A-Z]{2,10}$/.test(d.codeService)) return { ok: false, erreur: "Service invalide." };
  if (d.niveauClassification.trim().length < 3) return { ok: false, erreur: "Classification obligatoire." };
  if (d.idManagerPoste) { const [m] = await db.select().from(collaborateurs).where(eq(collaborateurs.idCollaborateur, d.idManagerPoste)); if (!m) return { ok: false, erreur: "Manager du poste introuvable." }; }
  const existants = (await db.select({ c: postes.code }).from(postes)).map((x) => x.c);
  const code = d.code?.trim().toUpperCase() || codeSuivant(d.codeService, existants);
  if (!/^[A-Z0-9-]{3,20}$/.test(code)) return { ok: false, erreur: "Code poste : lettres, chiffres et tirets (3 à 20)." };
  if (existants.includes(code)) return { ok: false, erreur: `Le code ${code} existe déjà.` };
  const [r] = await db.insert(postes).values({ code, intitule: d.intitule.trim().slice(0, 100), codeService: d.codeService, bu: bu(d.codeService), etablissement: d.etablissement, csp: csp(d.niveauClassification),
    niveauClassification: d.niveauClassification.trim(), typeContrat: d.typeContrat, salaireReference: d.salaireReference ? String(d.salaireReference) : null, idManagerPoste: d.idManagerPoste, statut: "ouvert", idOrigine }).returning({ id: postes.id });
  await journal(db, a, idOrigine ? "poste_duplique" : "poste_cree", code, { idOrigine });
  return { ok: true, id: r.id, code };
}
export async function dupliquerPoste(db: Db, a: Acteur, id: number) {
  const [p] = await db.select().from(postes).where(eq(postes.id, id));
  if (!p) return { ok: false as const, erreur: "Poste introuvable." };
  return creerPoste(db, a, { intitule: p.intitule, codeService: p.codeService, etablissement: p.etablissement, niveauClassification: p.niveauClassification, typeContrat: p.typeContrat, salaireReference: p.salaireReference ? Number(p.salaireReference) : null, idManagerPoste: p.idManagerPoste }, p.id);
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
  const l = await db.select({ p: postes, mPrenom: collaborateurs.prenom, mNom: collaborateurs.nom }).from(postes).leftJoin(collaborateurs, eq(collaborateurs.idCollaborateur, postes.idManagerPoste)).orderBy(asc(postes.code));
  const q = (f.q ?? "").toLowerCase();
  return l.filter((x) => (!f.statut || x.p.statut === f.statut) && (!f.service || x.p.codeService === f.service) && (!q || `${x.p.code} ${x.p.intitule}`.toLowerCase().includes(q)));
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
  const enCours = await db.select({ id: contratsEmbauche.id }).from(contratsEmbauche).where(and(eq(contratsEmbauche.idPoste, idPoste), inArray(contratsEmbauche.statut, CIRCUIT.slice(0, 5))));
  if (enCours.length) return { ok: false, erreur: "Un contrat est déjà en cours pour ce poste." };
  const nom = await nomActeur(db, a);
  const [r] = await db.insert(contratsEmbauche).values({ idPoste, idCandidat, prenom: s.prenom.trim(), nom: s.nom.trim().toUpperCase(), emailPerso: s.emailPerso.trim().toLowerCase(), dateNaissance: s.dateNaissance,
    typeContrat: s.typeContrat, dateDebut: s.dateDebut, dateFin: s.dateFin || null, salaireBrut: String(s.salaireBrut), tauxTemps: String(s.tauxTemps), statut: "attente_rh",
    etapes: [{ etape: "creation", decision: "créé", par: a.idUtilisateur, nom, le: new Date().toISOString() }], idCreateur: a.idUtilisateur }).returning({ id: contratsEmbauche.id });
  await journal(db, a, "contrat_cree", String(r.id), { poste: p.code });
  return { ok: true, id: r.id };
}

/** Qui peut agir à l'étape courante : RH (validation, signature RRH) ; manager du poste (validation manager ; la RH le supplée si le poste n'a pas de manager). */
export async function peutDecider(db: Db, a: Acteur, c: typeof contratsEmbauche.$inferSelect): Promise<boolean> {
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
  const suite = decision === "refuser" ? "refuse" : etapeSuivante(c.statut as StatutContrat)!;
  const etape = { etape: c.statut, decision: decision === "refuser" ? "refusé" : c.statut === "attente_rrh" ? "signé (RRH)" : "validé", par: a.idUtilisateur, nom, le: maintenant.toISOString(), ...(motif.trim() ? { motif: motif.trim() } : {}) };
  const maj: Partial<typeof contratsEmbauche.$inferInsert> = { statut: suite, etapes: [...c.etapes, etape] };
  if (suite === "attente_salarie") { maj.jeton = randomBytes(24).toString("hex"); maj.jetonExpire = new Date(maintenant.getTime() + 14 * 86400000); }
  const r = await db.update(contratsEmbauche).set(maj).where(and(eq(contratsEmbauche.id, id), eq(contratsEmbauche.statut, c.statut))).returning({ id: contratsEmbauche.id });
  if (!r.length) return { ok: false, erreur: "Le contrat a changé entre-temps : rechargez la page." };
  await journal(db, a, decision === "refuser" ? "contrat_refuse" : "contrat_etape", String(id), { etape: c.statut });
  if (suite === "attente_manager") { const [p] = await db.select().from(postes).where(eq(postes.id, c.idPoste)); if (p.idManagerPoste) await notifier(db, await utilisateursDeCollaborateurs(db, [p.idManagerPoste]), { titre: "Contrat d'embauche à valider", message: `${c.prenom} ${c.nom}`, lien: `/entree/contrats/${id}` }); }
  if (suite === "attente_rrh" || suite === "refuse") await notifier(db, await utilisateursRH(db), { titre: suite === "refuse" ? "Contrat d'embauche refusé" : "Contrat à signer (RRH)", message: `${c.prenom} ${c.nom}`, lien: `/entree/contrats/${id}` });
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
export async function signerContrat(db: Db, jeton: string, nomSaisi: string, accepte: boolean, maintenant = new Date()): Promise<Resultat> {
  const x = await contratParJeton(db, jeton);
  if (!x || x.c.statut !== "attente_salarie") return { ok: false, erreur: "Lien invalide ou contrat déjà signé." };
  if (!x.c.jetonExpire || x.c.jetonExpire < maintenant) return { ok: false, erreur: "Ce lien a expiré : contactez le service RH." };
  const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
  if (norm(nomSaisi) !== norm(`${x.c.prenom} ${x.c.nom}`)) return { ok: false, erreur: "Saisissez vos prénom et nom tels qu'ils figurent sur le contrat." };
  if (!accepte) return { ok: false, erreur: "Cochez la case pour confirmer que vous avez lu et acceptez le contrat." };
  const signature = { nom: `${x.c.prenom} ${x.c.nom}`, le: maintenant.toISOString(), empreinte: empreinteContrat(x.c, x.p) };
  await db.update(contratsEmbauche).set({ statut: "signe", signatureSalarie: signature, jeton: null, etapes: [...x.c.etapes, { etape: "attente_salarie", decision: "signé (salarié)", par: null, nom: signature.nom, le: signature.le }] }).where(eq(contratsEmbauche.id, x.c.id));
  await journal(db, null, "contrat_signe_salarie", String(x.c.id), { empreinte: signature.empreinte.slice(0, 16) });
  await notifier(db, await utilisateursRH(db), { titre: "Contrat signé par le salarié", message: `${x.c.prenom} ${x.c.nom} : créez son profil`, lien: `/entree/contrats/${x.c.id}` });
  return { ok: true };
}

/** Création du profil salarié à partir du contrat signé (et du candidat) : dossier, infos personnelles, contrat PDF, poste pourvu. */
export async function creerProfil(db: Db, a: Acteur, id: number): Promise<Resultat<{ idCollaborateur: number }>> {
  if (a.role !== "RH_ADMIN") return { ok: false, erreur: "Réservé à la RH." };
  const [c] = await db.select().from(contratsEmbauche).where(eq(contratsEmbauche.id, id));
  if (!c || c.statut !== "signe") return { ok: false, erreur: "Le contrat doit être signé par le salarié." };
  const [p] = await db.select().from(postes).where(eq(postes.id, c.idPoste));
  const [{ max }] = await db.select({ max: sql<number>`coalesce(max(${collaborateurs.idCollaborateur}), 1000)` }).from(collaborateurs);
  const idc = Number(max) + 1;
  const pris = new Set([...(await db.select({ e: collaborateurs.email }).from(collaborateurs)).map((x) => x.e), ...(await db.select({ e: utilisateurs.email }).from(utilisateurs)).map((x) => x.e)]);
  const email = emailPro(c.prenom, c.nom, pris);
  await db.insert(collaborateurs).values({ idCollaborateur: idc, nom: c.nom, prenom: c.prenom, email, dateNaissance: c.dateNaissance, dateEmbauche: c.dateDebut, typeContrat: c.typeContrat, codeService: p.codeService,
    intitulePoste: p.intitule, niveauClassification: p.niveauClassification, salaireBrutMensuel: c.salaireBrut, tauxTempsTravail: c.tauxTemps, soldeCp: "0", soldeRtt: "0", idManager: p.idManagerPoste,
    profilAcces: "COLLABORATEUR", dateFinContrat: c.dateFin });
  await db.insert(infosPersonnelles).values({ idCollaborateur: idc, emailPerso: c.emailPerso }).onConflictDoNothing();
  const pdf = await genererContratPdf(c, p, await getEntreprise(db));
  const [doc] = await db.insert(documents).values({ idCollaborateur: idc, categorie: "Contrat", nomFichier: `contrat-${p.code}-${c.nom}.pdf`.replace(/[^\w.-]/g, "_"), typeMime: "application/pdf", tailleOctets: pdf.length, contenu: Buffer.from(pdf), dateDocument: c.dateDebut, genere: true, idDeposant: a.idUtilisateur }).returning({ id: documents.id });
  await db.update(postes).set({ statut: "pourvu", idTitulaire: idc }).where(eq(postes.id, p.id));
  if (c.idCandidat) await db.update(candidats).set({ etape: "integre", dateIntegration: c.dateDebut, majLe: new Date() }).where(eq(candidats.id, c.idCandidat));
  await db.update(contratsEmbauche).set({ statut: "profil_cree", idCollaborateurCree: idc, idDocument: doc.id, etapes: [...c.etapes, { etape: "signe", decision: "profil créé", par: a.idUtilisateur, nom: await nomActeur(db, a), le: new Date().toISOString() }] }).where(eq(contratsEmbauche.id, id));
  try { const { assurerAffectationsInitiales } = await import("./cycles-db"); await assurerAffectationsInitiales(db); } catch { /* cycle à affecter manuellement */ }
  await journal(db, a, "profil_cree_depuis_contrat", String(idc), { contrat: id, poste: p.code });
  if (p.idManagerPoste) await notifier(db, await utilisateursDeCollaborateurs(db, [p.idManagerPoste]), { titre: "Nouvel arrivant dans votre équipe", message: `${c.prenom} ${c.nom}, à partir du ${c.dateDebut.split("-").reverse().join("/")}`, lien: `/collaborateurs/${idc}` });
  return { ok: true, idCollaborateur: idc };
}

export async function listerContrats(db: Db, a: Acteur) {
  const l = await db.select({ c: contratsEmbauche, code: postes.code, intitule: postes.intitule, idManagerPoste: postes.idManagerPoste }).from(contratsEmbauche).innerJoin(postes, eq(postes.id, contratsEmbauche.idPoste)).orderBy(desc(contratsEmbauche.creeLe));
  return a.role === "RH_ADMIN" ? l : l.filter((x) => a.idCollaborateur !== null && x.idManagerPoste === a.idCollaborateur);
}
export { STATUTS_CONTRAT };
