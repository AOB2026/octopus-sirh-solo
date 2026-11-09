import { frDate, ancienneteEnMois, libelleAnciennete } from "./gta";
import type { Entreprise } from "./parametres";

/** Modèles de courriers : variables, validation, rendu. Fonctions pures. */
export const VARIABLES: { cle: string; libelle: string; libre?: boolean }[] = [
  { cle: "prenom", libelle: "Prénom" }, { cle: "nom", libelle: "Nom (majuscules)" }, { cle: "nom_complet", libelle: "Prénom et nom" },
  { cle: "poste", libelle: "Intitulé du poste" }, { cle: "service", libelle: "Code du service" }, { cle: "contrat", libelle: "Type de contrat" },
  { cle: "classification", libelle: "Niveau de classification" }, { cle: "date_embauche", libelle: "Date d'embauche" }, { cle: "date_fin_contrat", libelle: "Date de fin de contrat" },
  { cle: "anciennete", libelle: "Ancienneté" }, { cle: "date_du_jour", libelle: "Date d'édition" },
  { cle: "entreprise", libelle: "Nom de l'entreprise" }, { cle: "signataire", libelle: "Signataire" }, { cle: "fonction_signataire", libelle: "Fonction du signataire" },
  { cle: "date_evenement", libelle: "Date (à saisir)", libre: true }, { cle: "lieu", libelle: "Lieu (à saisir)", libre: true }, { cle: "precision", libelle: "Précision (à saisir)", libre: true },
];
const CLES = new Set(VARIABLES.map((v) => v.cle));
const MOTIF = /\{\{\s*([a-z_]+)\s*\}\}/g;

export const extraireVariables = (texte: string): string[] => [...new Set([...texte.matchAll(MOTIF)].map((m) => m[1]))];

export function validerModele(m: { libelle: string; objet: string; corps: string }): string | null {
  if (m.libelle.trim().length < 3 || m.libelle.length > 120) return "Le nom du modèle doit faire entre 3 et 120 caractères.";
  if (m.objet.trim().length < 3 || m.objet.length > 200) return "L'objet doit faire entre 3 et 200 caractères.";
  if (m.corps.trim().length < 10 || m.corps.length > 8000) return "Le texte du courrier doit faire entre 10 et 8 000 caractères.";
  const inconnues = extraireVariables(`${m.objet}\n${m.corps}`).filter((v) => !CLES.has(v));
  if (inconnues.length) return `Variable${inconnues.length > 1 ? "s" : ""} inconnue${inconnues.length > 1 ? "s" : ""} : ${inconnues.map((v) => `{{${v}}}`).join(", ")}.`;
  return null;
}

export const rendre = (texte: string, valeurs: Record<string, string>) => texte.replace(MOTIF, (_, k: string) => valeurs[k] ?? "");

export type Libres = { date_evenement?: string; lieu?: string; precision?: string };
type Fiche = { prenom: string; nom: string; intitulePoste: string; codeService: string; typeContrat: string; niveauClassification: string; dateEmbauche: string; dateFinContrat: string | null };

const BLANC = "________";
export function valeursCollaborateur(c: Fiche, e: Entreprise, libres: Libres, ref: string): Record<string, string> {
  const dateLibre = libres.date_evenement && /^\d{4}-\d{2}-\d{2}$/.test(libres.date_evenement) ? frDate(libres.date_evenement) : BLANC;
  return {
    prenom: c.prenom, nom: c.nom.toUpperCase(), nom_complet: `${c.prenom} ${c.nom.toUpperCase()}`, poste: c.intitulePoste, service: c.codeService, contrat: c.typeContrat,
    classification: c.niveauClassification, date_embauche: frDate(c.dateEmbauche), date_fin_contrat: c.dateFinContrat ? frDate(c.dateFinContrat) : "sans date de fin",
    anciennete: libelleAnciennete(ancienneteEnMois(c.dateEmbauche, ref)), date_du_jour: frDate(ref),
    entreprise: e.nom, signataire: e.signataire, fonction_signataire: e.fonctionSignataire,
    date_evenement: dateLibre, lieu: libres.lieu?.trim().slice(0, 120) || BLANC, precision: libres.precision?.trim().slice(0, 400) || BLANC,
  };
}

/** Modèles fournis par défaut (créés s'ils n'existent pas ; jamais écrasés une fois modifiés par les RH). */
export const MODELES_DEFAUT: { code: string; libelle: string; objet: string; corps: string }[] = [
  { code: "accueil", libelle: "Courrier d'accueil", objet: "Bienvenue chez {{entreprise}}",
    corps: "{{prenom}},\n\nNous sommes heureux de vous accueillir au sein de {{entreprise}} en tant que {{poste}} (service {{service}}), dans le cadre d'un contrat {{contrat}} débuté le {{date_embauche}}.\n\nVotre manager et la Direction des Ressources Humaines restent à votre disposition pour faciliter votre intégration.\n\nNous vous souhaitons plein succès dans vos nouvelles fonctions." },
  { code: "convocation_entretien", libelle: "Convocation à l'entretien annuel", objet: "Convocation à votre entretien annuel",
    corps: "{{prenom}},\n\nNous avons le plaisir de vous convoquer à votre entretien annuel, qui se tiendra le {{date_evenement}} à l'adresse suivante : {{lieu}}.\n\nCet échange portera sur le bilan de la période écoulée, vos objectifs, vos souhaits d'évolution et vos besoins de formation. Merci de le préparer en amont.\n\n{{precision}}" },
  { code: "accuse_demission", libelle: "Accusé de réception de démission", objet: "Accusé de réception de votre démission",
    corps: "{{prenom}},\n\nNous accusons réception de votre démission du poste de {{poste}}, que vous nous avez notifiée.\n\nVotre préavis prend fin le {{date_evenement}}. Vos documents de fin de contrat vous seront remis à cette date.\n\n{{precision}}" },
  { code: "rappel_visite", libelle: "Rappel de visite médicale", objet: "Rappel : visite médicale",
    corps: "{{prenom}},\n\nNous vous rappelons que votre visite médicale est prévue le {{date_evenement}}, {{lieu}}.\n\nMerci de vous y présenter ; cette visite est obligatoire. En cas d'empêchement, prévenez sans délai la Direction des Ressources Humaines.\n\n{{precision}}" },
  { code: "changement_poste", libelle: "Notification de changement de poste", objet: "Évolution de vos fonctions",
    corps: "{{prenom}},\n\nNous vous confirmons votre évolution au sein de {{entreprise}}. Votre nouveau poste est le suivant : {{precision}}, avec effet au {{date_evenement}}.\n\nVous occupiez jusqu'ici le poste de {{poste}} (service {{service}}). Les autres dispositions de votre contrat {{contrat}} demeurent inchangées.\n\nNous vous félicitons pour cette évolution." },
  { code: "convocation_depart", libelle: "Convocation à l'entretien de départ", objet: "Convocation à votre entretien de départ",
    corps: "{{prenom}},\n\nAvant la fin de votre contrat {{contrat}}, nous vous proposons un entretien de départ le {{date_evenement}}, {{lieu}}.\n\nCet échange, confidentiel, nous permettra de recueillir votre retour d'expérience au sein de {{entreprise}} et de préparer les formalités de fin de contrat.\n\n{{precision}}" },
  { code: "attestation_presence", libelle: "Attestation de présence en formation", objet: "Attestation de présence en formation",
    corps: "Nous attestons que {{nom_complet}}, {{poste}}, a suivi la formation suivante : {{precision}}, le {{date_evenement}}, {{lieu}}.\n\nCette attestation est délivrée pour servir et valoir ce que de droit." },
];
