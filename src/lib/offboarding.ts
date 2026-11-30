import { ajouterJours } from "./gta";

/** Checklist de départ : modèle de tâches et état d'avancement. Fonctions pures. */
export const RESPONSABLES = ["RH", "Manager", "IT", "Collaborateur"] as const;
export type Responsable = (typeof RESPONSABLES)[number];

export function tachesDepart(dateSortie: string): { libelle: string; responsable: Responsable; echeance: string }[] {
  return [
    { libelle: "Entretien de départ", responsable: "RH", echeance: ajouterJours(dateSortie, -7) },
    { libelle: "Transmission des dossiers et missions en cours", responsable: "Manager", echeance: ajouterJours(dateSortie, -3) },
    { libelle: "Restitution du matériel (ordinateur, badge, clés)", responsable: "Collaborateur", echeance: dateSortie },
    { libelle: "Désactivation des accès informatiques", responsable: "IT", echeance: dateSortie },
    { libelle: "Solde de tout compte et dernier bulletin de paie", responsable: "RH", echeance: dateSortie },
    { libelle: "Remise des documents de fin de contrat", responsable: "RH", echeance: dateSortie },
    { libelle: "Désactivation du compte Octopus (menu Comptes)", responsable: "RH", echeance: dateSortie },
  ];
}

export type Tache = { fait: boolean; echeance: string | null };
export function avancement(l: Tache[], ref: string): { faites: number; total: number; enRetard: number; pct: number } {
  const faites = l.filter((t) => t.fait).length;
  return { faites, total: l.length, enRetard: l.filter((t) => !t.fait && t.echeance !== null && t.echeance < ref).length, pct: l.length ? Math.round((faites / l.length) * 100) : 0 };
}

/* ───────────── Lot 70 : démarche, délais et checklist selon le motif de sortie ─────────────
   Sources : Code du travail et convention collective du commerce de détail et de gros à prédominance alimentaire (IDCC 2216).
   Préavis IDCC 2216 — démission : employés 1 mois, agents de maîtrise 2 mois, cadres 3 mois ;
   licenciement : employés 1 mois (moins de 2 ans) ou 2 mois (2 ans et plus), agents de maîtrise 2 mois, cadres 3 mois ;
   départ volontaire à la retraite : employés 1 mois (moins de 2 ans) ou 2 mois, agents de maîtrise 2 mois, cadres 6 mois.
   Contenu indicatif à faire valider par un juriste avant tout usage réel. */
export const CATEGORIES_TACHE = ["Légal", "Administratif", "Paie", "Matériel", "Accès", "Humain"] as const;
export type CategorieTache = (typeof CATEGORIES_TACHE)[number];
export type CspSortie = "Cadre" | "Agent de maîtrise" | "Employé";
export type TacheModele = { categorie: CategorieTache; libelle: string; responsable: Responsable; decalage: number };
export type Procedure = { resume: string; demarche: string[]; delais: { libelle: string; valeur: string }[]; preavisMois: number | null; taches: TacheModele[] };

/** Préavis conventionnel (IDCC 2216), en mois. */
export function preavisMois(motif: string, c: CspSortie, ancienneteMois: number): number | null {
  if (motif === "Démission") return c === "Cadre" ? 3 : c === "Agent de maîtrise" ? 2 : 1;
  if (/^Licenciement/.test(motif)) { if (ancienneteMois < 6 && c === "Employé") return null; return c === "Cadre" ? 3 : c === "Agent de maîtrise" ? 2 : ancienneteMois >= 24 ? 2 : 1; }
  if (motif === "Retraite") return c === "Cadre" ? 6 : c === "Agent de maîtrise" ? 2 : ancienneteMois >= 24 ? 2 : 1;
  return null;
}
const DOCS: TacheModele[] = [
  { categorie: "Légal", libelle: "Remettre le certificat de travail", responsable: "RH", decalage: 0 },
  { categorie: "Légal", libelle: "Remettre l'attestation France Travail (ex-Pôle emploi)", responsable: "RH", decalage: 0 },
  { categorie: "Légal", libelle: "Faire signer le reçu pour solde de tout compte (dénonçable 6 mois)", responsable: "RH", decalage: 0 },
  { categorie: "Paie", libelle: "Établir le dernier bulletin et le solde de tout compte (congés payés, prorata de primes)", responsable: "RH", decalage: 0 },
  { categorie: "Paie", libelle: "Déclarer la fin de contrat en DSN (signalement dans les 5 jours)", responsable: "RH", decalage: 5 },
  { categorie: "Administratif", libelle: "Informer la mutuelle et la prévoyance (portabilité des garanties)", responsable: "RH", decalage: 0 },
  { categorie: "Administratif", libelle: "Archiver le dossier du personnel (durées de conservation RGPD)", responsable: "RH", decalage: 30 },
];
const MATERIEL: TacheModele[] = [
  { categorie: "Humain", libelle: "Organiser la passation des dossiers et missions en cours", responsable: "Manager", decalage: -7 },
  { categorie: "Humain", libelle: "Mener l'entretien de départ", responsable: "RH", decalage: -5 },
  { categorie: "Matériel", libelle: "Récupérer l'ordinateur, le téléphone et leurs accessoires", responsable: "Collaborateur", decalage: 0 },
  { categorie: "Matériel", libelle: "Récupérer le badge, les clés et les tenues de travail", responsable: "Collaborateur", decalage: 0 },
  { categorie: "Accès", libelle: "Désactiver les accès informatiques (messagerie, applications, VPN)", responsable: "IT", decalage: 0 },
  { categorie: "Accès", libelle: "Désactiver le compte Octopus (menu Comptes)", responsable: "RH", decalage: 0 },
  { categorie: "Humain", libelle: "Annoncer le départ à l'équipe et prévoir le remplacement", responsable: "Manager", decalage: -10 },
];
const ESSAI = "Délai de prévenance de l'employeur : 24 h (moins de 8 jours de présence), 48 h (8 jours à 1 mois), 2 semaines (après 1 mois), 1 mois (après 3 mois) ; du salarié : 48 h (24 h si moins de 8 jours).";

export function procedureSortie(motif: string, c: CspSortie, ancienneteMois: number): Procedure {
  const p = preavisMois(motif, c, ancienneteMois), pv = p ? `${p} mois (IDCC 2216, ${c.toLowerCase()})` : "Aucun";
  const d = (l: string, v: string) => ({ libelle: l, valeur: v });
  const commun = [...MATERIEL, ...DOCS];
  switch (motif) {
    case "Démission": return { resume: "Rupture à l'initiative du salarié, qui doit être claire et non équivoque.", preavisMois: p,
      demarche: ["Recevoir la lettre de démission (écrite, remise en main propre contre décharge ou par recommandé)", "Accuser réception et confirmer la date de fin du préavis", "Décider d'une éventuelle dispense de préavis (indemnité compensatrice si l'employeur dispense)", "Organiser la passation et la restitution du matériel", "Remettre les documents de fin de contrat le dernier jour"],
      delais: [d("Préavis", pv), d("Point de départ", "Date de présentation de la lettre de démission"), d("Heures pour recherche d'emploi", "Selon la convention collective, pendant le préavis")],
      taches: [{ categorie: "Légal", libelle: "Archiver la lettre de démission et l'accusé de réception", responsable: "RH", decalage: -30 }, ...commun] };
    case "Rupture conventionnelle": return { resume: "Rupture d'un CDI d'un commun accord, soumise à homologation.", preavisMois: null,
      demarche: ["Tenir un ou plusieurs entretiens (assistance possible des deux côtés)", "Signer la convention (date de rupture, indemnité au moins égale à l'indemnité légale de licenciement)", "Laisser courir le délai de rétractation de 15 jours calendaires", "Demander l'homologation en ligne (TéléRC) à la DREETS", "Attendre l'homologation (15 jours ouvrables, accord tacite à défaut de réponse)", "Rompre le contrat au plus tôt le lendemain de l'homologation"],
      delais: [d("Rétractation", "15 jours calendaires après la signature"), d("Instruction DREETS", "15 jours ouvrables après réception de la demande"), d("Préavis", "Aucun (date de rupture fixée dans la convention)")],
      taches: [{ categorie: "Légal", libelle: "Faire signer la convention de rupture et en remettre un exemplaire au salarié", responsable: "RH", decalage: -40 }, { categorie: "Légal", libelle: "Déposer la demande d'homologation sur TéléRC", responsable: "RH", decalage: -25 }, { categorie: "Paie", libelle: "Calculer l'indemnité spécifique de rupture conventionnelle", responsable: "RH", decalage: -40 }, ...commun] };
    case "Licenciement": case "Licenciement économique": { const eco = motif === "Licenciement économique"; return { resume: eco ? "Licenciement non inhérent à la personne du salarié (difficultés économiques, réorganisation…)." : "Licenciement pour motif personnel (cause réelle et sérieuse à justifier).", preavisMois: p,
      demarche: ["Convoquer le salarié à un entretien préalable (recommandé ou remise en main propre)", "Mener l'entretien préalable (assistance possible du salarié)", ...(eco ? ["Proposer le contrat de sécurisation professionnelle (CSP) lors de l'entretien", "Rechercher et proposer les reclassements possibles"] : []), "Notifier le licenciement par lettre recommandée motivée", ...(eco ? ["Informer la DREETS dans les 8 jours suivant l'envoi de la lettre"] : []), "Exécuter ou dispenser le préavis", "Verser l'indemnité de licenciement (dès 8 mois d'ancienneté) et remettre les documents"],
      delais: [d("Convocation → entretien", "Au moins 5 jours ouvrables"), d("Entretien → notification", eco ? "Au moins 7 jours ouvrables (15 pour un cadre)" : "Au moins 2 jours ouvrables"), d("Préavis", pv), ...(eco ? [d("Réflexion sur le CSP", "21 jours"), d("Priorité de réembauche", "1 an")] : []), d("Indemnité légale", "1/4 de mois par année jusqu'à 10 ans, 1/3 au-delà")],
      taches: [{ categorie: "Légal", libelle: "Envoyer la convocation à l'entretien préalable", responsable: "RH", decalage: -45 }, { categorie: "Légal", libelle: "Tenir l'entretien préalable et en garder le compte rendu", responsable: "Manager", decalage: -38 }, { categorie: "Légal", libelle: "Envoyer la lettre de licenciement motivée (recommandé)", responsable: "RH", decalage: -35 },
        ...(eco ? [{ categorie: "Légal" as const, libelle: "Remettre la documentation CSP et informer la DREETS", responsable: "RH" as const, decalage: -35 }] : []), { categorie: "Paie", libelle: "Calculer l'indemnité de licenciement", responsable: "RH", decalage: -10 }, ...commun] }; }
    case "Fin de CDD": return { resume: "Le contrat prend fin à son terme, sans préavis.", preavisMois: null,
      demarche: ["Vérifier la date de terme et l'absence de renouvellement ou de proposition de CDI", "Calculer l'indemnité de fin de contrat (10 % de la rémunération brute totale, sauf exceptions)", "Remettre les documents de fin de contrat le dernier jour"],
      delais: [d("Préavis", "Aucun : le contrat prend fin à la date prévue"), d("Indemnité de précarité", "10 % (non due si CDI proposé et refusé, CDD saisonnier ou étudiant…)")],
      taches: [{ categorie: "Paie", libelle: "Calculer l'indemnité de fin de contrat (10 %) et l'indemnité de congés payés", responsable: "RH", decalage: -5 }, ...commun] };
    case "Rupture anticipée du CDD": return { resume: "Un CDD ne peut être rompu avant son terme que dans des cas limités : accord des parties, faute grave, force majeure, inaptitude, ou embauche du salarié en CDI ailleurs.", preavisMois: null,
      demarche: ["Vérifier que le cas est prévu par la loi (accord écrit des parties, faute grave, force majeure, inaptitude constatée, embauche en CDI justifiée par le salarié)", "Formaliser la rupture par écrit (accord signé, ou lettre du salarié avec la promesse d'embauche en CDI)", "Respecter le préavis en cas d'embauche en CDI : 1 jour par semaine de contrat, 2 semaines au plus", "Verser l'indemnité de fin de contrat sauf faute grave, force majeure ou départ du salarié pour un CDI", "Remettre les documents de fin de contrat"],
      delais: [d("Préavis", "Seulement si le salarié part pour un CDI : 1 jour par semaine, 2 semaines au plus"), d("Indemnité de précarité", "10 %, sauf faute grave, force majeure ou départ pour un CDI")],
      taches: [{ categorie: "Légal", libelle: "Conserver l'accord écrit ou le justificatif d'embauche en CDI", responsable: "RH", decalage: -5 }, ...commun] };
    case "Fin de période d'essai": return { resume: "Rupture libre pendant la période d'essai, en respectant le délai de prévenance.", preavisMois: null,
      demarche: ["Vérifier que la période d'essai est en cours (et son éventuel renouvellement)", "Notifier la rupture par écrit (remise en main propre contre décharge ou recommandé)", "Respecter le délai de prévenance", "Remettre les documents de fin de contrat"],
      delais: [d("Délai de prévenance", ESSAI)],
      taches: [{ categorie: "Légal", libelle: "Notifier par écrit la rupture de la période d'essai", responsable: "RH", decalage: -14 }, ...commun] };
    case "Fin de stage ou d'alternance": return { resume: "Fin à l'échéance de la convention de stage ou du contrat d'apprentissage / de professionnalisation.", preavisMois: null,
      demarche: ["Vérifier la date de fin avec l'école ou le centre de formation", "Remettre l'attestation de stage (stage) ou les documents de fin de contrat (alternance)", "Proposer, le cas échéant, une embauche"],
      delais: [d("Préavis", "Aucun"), d("Attestation de stage", "À remettre à la fin du stage")],
      taches: [{ categorie: "Administratif", libelle: "Informer l'école ou le CFA de la fin du contrat", responsable: "RH", decalage: -10 }, { categorie: "Légal", libelle: "Remettre l'attestation de stage ou les documents de fin de contrat", responsable: "RH", decalage: 0 }, ...MATERIEL, ...DOCS.slice(2)] };
    case "Retraite": return { resume: "Départ volontaire à la retraite du salarié.", preavisMois: p,
      demarche: ["Recevoir la demande écrite du salarié", "Confirmer la date de départ en tenant compte du préavis", "Calculer l'indemnité de départ à la retraite (légale ou conventionnelle si plus favorable)", "Remettre les documents de fin de contrat"],
      delais: [d("Préavis", pv), d("Indemnité de départ", "Dès 10 ans d'ancienneté (½ mois), barème conventionnel si plus favorable")],
      taches: [{ categorie: "Paie", libelle: "Calculer l'indemnité de départ à la retraite", responsable: "RH", decalage: -20 }, ...commun] };
    case "Mutation": return { resume: "Changement d'employeur au sein du groupe : le contrat est transféré ou rompu d'un commun accord.", preavisMois: null,
      demarche: ["Formaliser la mutation (convention tripartite ou avenant)", "Organiser le transfert du dossier et des compteurs (congés, ancienneté)", "Assurer la passation"],
      delais: [d("Préavis", "Selon la convention tripartite")],
      taches: [{ categorie: "Légal", libelle: "Faire signer la convention tripartite de mutation", responsable: "RH", decalage: -20 }, { categorie: "Administratif", libelle: "Transférer le dossier du personnel et les compteurs", responsable: "RH", decalage: 0 }, ...MATERIEL] };
    default: return { resume: "Autre motif : adaptez la démarche à la situation.", preavisMois: null, demarche: ["Formaliser la rupture par écrit", "Remettre les documents de fin de contrat"], delais: [d("Préavis", "Selon le motif")], taches: commun };
  }
}
/** Date de sortie conseillée : notification + préavis (ou délais de la rupture conventionnelle). */
export function sortieConseillee(motif: string, notification: string, p: Procedure): string {
  const [a, m, j] = notification.split("-").map(Number);
  if (motif === "Rupture conventionnelle") return ajouterJours(notification, 15 + 21 + 1);
  if (!p.preavisMois) return notification;
  const d = new Date(Date.UTC(a, m - 1 + p.preavisMois, j));
  return d.toISOString().slice(0, 10);
}
export const tachesProcedure = (p: Procedure, dateSortie: string) => p.taches.map((t) => ({ categorie: t.categorie, libelle: t.libelle, responsable: t.responsable, echeance: ajouterJours(dateSortie, t.decalage) }));
