import { and, asc, desc, eq, inArray } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { collaborateurs, documents, journalAudit, paieBulletins, paieDossiers, paiePeriodes, paieVariablesReg } from "@/db/schema";
import type { Acteur, Resultat } from "./gta-db";
import { frDate } from "./gta";
import { getEntreprise } from "./parametres";
import { libelleMois } from "./paie";
import { genererCourrierPdf } from "./courriers-pdf";
import { calculerSolde, type EntreeSolde, type ResultatSolde } from "./paie-solde";
import { getEntreprisePaie, getParamReg, personnesPayablesReg } from "./paie-reg-db";
import { masquerNir, compacter } from "./paie-admin";
import type { ResultatReg, VariableLigne } from "./paie-reglementaire";

const echec = (erreur: string): { ok: false; erreur: string } => ({ ok: false, erreur });
const N = (v: unknown) => Number(v);
const eur = (v: number) => v.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";
const PREFIXE = "Solde de tout compte - ";

export type OptionsSolde = { payerRtt: boolean; preavisMois: number; preavisEffectue: boolean; cdiProposeFinCdd: boolean };
export const OPTIONS_SOLDE_DEFAUT: OptionsSolde = { payerRtt: false, preavisMois: 0, preavisEffectue: true, cdiProposeFinCdd: false };

export async function calculerSoldeCollaborateur(db: Db, a: Acteur, id: number, o: OptionsSolde): Promise<Resultat<{ entree: EntreeSolde; solde: ResultatSolde }>> {
  if (a.role !== "RH_ADMIN") return echec("Action non autorisée.");
  const [c] = await db.select().from(collaborateurs).where(eq(collaborateurs.idCollaborateur, id));
  if (!c) return echec("Collaborateur introuvable.");
  if (!c.dateSortie || !c.motifSortie) return echec("Aucune sortie déclarée : déclarez d'abord la sortie (module Sorties).");
  const entree: EntreeSolde = {
    motif: c.motifSortie, typeContrat: c.typeContrat, dateEmbauche: c.dateEmbauche, dateSortie: c.dateSortie,
    salaireMensuel: Math.round(N(c.salaireBrutMensuel) * N(c.tauxTempsTravail) * 100) / 100, soldeCp: N(c.soldeCp), soldeRtt: N(c.soldeRtt),
    payerRtt: o.payerRtt, preavisMois: o.preavisMois, preavisEffectue: o.preavisEffectue, cdiProposeFinCdd: o.cdiProposeFinCdd,
  };
  return { ok: true, entree, solde: calculerSolde(entree) };
}

/** Ajoute les éléments du solde de tout compte aux variables du bulletin de la période (remplace ceux d'un calcul précédent). */
export async function integrerSolde(db: Db, a: Acteur, id: number, idPeriode: number, o: OptionsSolde): Promise<Resultat<{ lignes: number; total: number }>> {
  if (a.role !== "RH_ADMIN") return echec("Action non autorisée.");
  const r = await calculerSoldeCollaborateur(db, a, id, o);
  if (!r.ok) return r;
  const [p] = await db.select().from(paiePeriodes).where(eq(paiePeriodes.id, idPeriode));
  if (!p) return echec("Période introuvable.");
  if (p.moteur !== "complet" || p.statut !== "en_cours") return echec("Choisissez une période de paie complète encore en cours.");
  if (!(await personnesPayablesReg(db, p.annee, p.mois)).some((c) => c.idCollaborateur === id)) return echec("Ce collaborateur n'est pas payé sur cette période (le solde s'intègre au bulletin du mois de sortie).");
  const [ex] = await db.select().from(paieVariablesReg).where(and(eq(paieVariablesReg.idPeriode, idPeriode), eq(paieVariablesReg.idCollaborateur, id)));
  const garde = ((ex?.lignes as VariableLigne[]) ?? []).filter((l) => !l.libelle.startsWith(PREFIXE));
  const nouvelles: VariableLigne[] = r.solde.lignes.filter((l) => l.montant > 0).map((l) => ({ nature: l.nature, libelle: `${PREFIXE}${l.libelle}`.slice(0, 80), montant: l.montant }));
  if (garde.length + nouvelles.length > 20) return echec("Trop de lignes ponctuelles sur ce bulletin.");
  const lignes = [...garde, ...nouvelles];
  const [apres] = ex ? await db.update(paieVariablesReg).set({ lignes, verifie: false }).where(eq(paieVariablesReg.id, ex.id)).returning()
    : await db.insert(paieVariablesReg).values({ idPeriode, idCollaborateur: id, lignes }).returning();
  const { tracerVariables } = await import("./paie-cycle-db");
  const { lireVars } = await import("./paie-reg-db");
  await tracerVariables(db, idPeriode, id, ex ? lireVars(ex) : null, lireVars(apres), a.idUtilisateur, "solde");
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "paie_solde_integre", objet: String(id), detail: { idPeriode, lignes: nouvelles.length, total: r.solde.total } });
  return { ok: true, lignes: nouvelles.length, total: r.solde.total };
}

export const TYPES_DOC_FIN = { certificat: "Certificat de travail", attestation: "Attestation employeur pour France Travail", recu: "Reçu pour solde de tout compte", salaire_ijss: "Attestation de salaire pour indemnités journalières" } as const;
export type TypeDocFin = keyof typeof TYPES_DOC_FIN;

/** Génère et archive un document de fin de contrat dans le dossier du collaborateur. */
export async function genererDocumentFin(db: Db, a: Acteur, id: number, type: TypeDocFin, ref: string): Promise<Resultat<{ idDocument: number }>> {
  if (a.role !== "RH_ADMIN") return echec("Action non autorisée.");
  if (!(type in TYPES_DOC_FIN)) return echec("Type de document inconnu.");
  const [c] = await db.select().from(collaborateurs).where(eq(collaborateurs.idCollaborateur, id));
  if (!c) return echec("Collaborateur introuvable.");
  if (type !== "salaire_ijss" && !c.dateSortie) return echec("Aucune sortie déclarée : ce document n'est disponible qu'après la déclaration de sortie.");
  const e = await getEntreprise(db), ep = await getEntreprisePaie(db);
  const [dos] = await db.select().from(paieDossiers).where(eq(paieDossiers.idCollaborateur, id));
  const nom = `${c.prenom} ${c.nom.toUpperCase()}`;
  const emploi = `${c.intitulePoste} (${c.niveauClassification})`;
  let objet = "", corps = "";
  if (type === "certificat") {
    objet = "Certificat de travail";
    corps = [
      `Nous soussignés, ${e.nom}, ${e.adresse}, SIRET ${ep.siret}, certifions que ${nom} a été employé(e) dans notre entreprise du ${frDate(c.dateEmbauche)} au ${frDate(c.dateSortie)} inclus.`,
      `Emploi occupé : ${emploi}, au sein du service ${c.codeService}. Nature du contrat : ${c.typeContrat}.`,
      `${nom} nous quitte libre de tout engagement.`,
      `Certificat remis pour servir et valoir ce que de droit, conformément à l'article L1234-19 du Code du travail.`,
    ].join("\n\n");
  } else if (type === "recu") {
    objet = "Reçu pour solde de tout compte";
    const [dernier] = await db.select({ net: paieBulletins.netAPayer, mois: paiePeriodes.mois, annee: paiePeriodes.annee, detail: paieBulletins.detail })
      .from(paieBulletins).innerJoin(paiePeriodes, eq(paiePeriodes.id, paieBulletins.idPeriode))
      .where(and(eq(paieBulletins.idCollaborateur, id), eq(paiePeriodes.statut, "validee"))).orderBy(desc(paiePeriodes.annee), desc(paiePeriodes.mois)).limit(1);
    const paragraphes = [`Je soussigné(e) ${nom}, employé(e) par ${e.nom} du ${frDate(c.dateEmbauche)} au ${frDate(c.dateSortie)} en qualité de ${c.intitulePoste}, reconnais avoir reçu de mon employeur la somme de ${dernier ? eur(N(dernier.net)) : "…………"} nets, à titre de solde de tout compte, en paiement de toutes les sommes qui m'étaient dues au titre de l'exécution et de la rupture de mon contrat de travail (bulletin de ${dernier ? libelleMois(dernier.annee, dernier.mois) : "………"}).`];
    const lignes = ((dernier?.detail as ResultatReg | null)?.remuneration ?? []).filter((l) => /solde de tout compte/i.test(l.libelle));
    if (lignes.length) paragraphes.push("Détail des sommes de fin de contrat comprises dans ce paiement :\n" + lignes.map((l) => `- ${l.libelle.replace(PREFIXE, "")} : ${eur(l.montant)}`).join("\n"));
    paragraphes.push("Ce reçu est établi en double exemplaire. Conformément à l'article L1234-20 du Code du travail, le salarié peut le dénoncer dans un délai de six mois suivant sa signature ; il n'a plus d'effet libératoire pour les sommes qui y figurent s'il est dénoncé dans ce délai.");
    paragraphes.push("Fait à ______________, le ______________\n\nSignature du salarié, précédée de la mention « Pour solde de tout compte » :");
    corps = paragraphes.join("\n\n");
  } else if (type === "salaire_ijss") {
    objet = "Attestation de salaire pour le paiement des indemnités journalières";
    const bs = await db.select({ brut: paieBulletins.brutTotal, detail: paieBulletins.detail, mois: paiePeriodes.mois, annee: paiePeriodes.annee }).from(paieBulletins).innerJoin(paiePeriodes, eq(paiePeriodes.id, paieBulletins.idPeriode))
      .where(and(eq(paieBulletins.idCollaborateur, id), eq(paiePeriodes.statut, "validee"))).orderBy(desc(paiePeriodes.annee), desc(paiePeriodes.mois)).limit(3);
    if (bs.length === 0) return echec("Aucun bulletin validé : l'attestation de salaire repose sur les derniers salaires bruts.");
    const lignes = bs.reverse().map((b) => `- ${libelleMois(b.annee, b.mois)} : ${eur(N(b.brut))} bruts${(b.detail as ResultatReg | null)?.totaux?.heures ? ` (${(b.detail as ResultatReg).totaux.heures.toLocaleString("fr-FR", { maximumFractionDigits: 2 })} h rémunérées)` : ""}`);
    corps = [
      `Employeur : ${e.nom}, ${e.adresse} - SIRET ${ep.siret} - N° URSSAF ${ep.urssaf}.`,
      `Salarié : ${nom}${dos?.numeroSecu ? ` - n° de Sécurité sociale ${masquerNir(compacter(dos.numeroSecu))}` : ""}. Emploi : ${emploi}. Contrat : ${c.typeContrat}, embauche le ${frDate(c.dateEmbauche)}.`,
      `Salaires bruts soumis à cotisations des ${lignes.length} derniers mois payés (base de calcul des indemnités journalières) :\n${lignes.join("\n")}`,
      `Attestation établie à titre pédagogique d'après les bulletins validés du SIRH ; en situation réelle, l'attestation de salaire est transmise à la caisse d'assurance maladie par voie dématérialisée.`,
    ].join("\n\n");
  } else {
    objet = "Attestation employeur destinée à France Travail";
    const bs = await db.select({ brut: paieBulletins.brutTotal, mois: paiePeriodes.mois, annee: paiePeriodes.annee }).from(paieBulletins).innerJoin(paiePeriodes, eq(paiePeriodes.id, paieBulletins.idPeriode))
      .where(and(eq(paieBulletins.idCollaborateur, id), eq(paiePeriodes.statut, "validee"))).orderBy(desc(paiePeriodes.annee), desc(paiePeriodes.mois)).limit(12);
    const salaires = bs.length ? bs.reverse().map((b) => `- ${libelleMois(b.annee, b.mois)} : ${eur(N(b.brut))} brut`).join("\n") : "Aucun bulletin validé dans Octopus : salaires à compléter manuellement.";
    corps = [
      `Employeur : ${e.nom}, ${e.adresse} - SIRET ${ep.siret} - APE ${ep.ape} - N° URSSAF ${ep.urssaf} - convention collective ${ep.convention} (IDCC ${ep.idcc}).`,
      `Salarié : ${nom}${dos?.numeroSecu ? ` - n° de Sécurité sociale ${masquerNir(compacter(dos.numeroSecu))}` : ""}. Emploi : ${emploi}. Contrat : ${c.typeContrat}.`,
      `Date d'entrée : ${frDate(c.dateEmbauche)}. Dernier jour travaillé et payé : ${frDate(c.dateSortie)}. Motif de la rupture : ${c.motifSortie ?? "non précisé"}.`,
      `Salaires bruts des derniers mois (sommes soumises à cotisations) :\n${salaires}`,
      `Congés payés restant dus à la sortie : ${N(c.soldeCp)} jour(s).`,
      `Attestation établie à titre pédagogique d'après les données du SIRH ; en situation réelle, elle est transmise par voie dématérialisée à France Travail (attestation d'employeur dématérialisée).`,
    ].join("\n\n");
  }
  const pdf = Buffer.from(await genererCourrierPdf({ objet, corps, destinataire: nom, ref }, e));
  const [doc] = await db.insert(documents).values({
    idCollaborateur: id, categorie: "Attestation", nomFichier: `${TYPES_DOC_FIN[type]} - ${c.prenom} ${c.nom}.pdf`.replace(/[\\/"]/g, "_"), typeMime: "application/pdf",
    tailleOctets: pdf.length, contenu: pdf, dateDocument: ref, genere: true, idDeposant: a.idUtilisateur,
  }).returning({ id: documents.id });
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "document_fin_contrat_genere", objet: String(id), detail: { type } });
  return { ok: true, idDocument: doc.id };
}
