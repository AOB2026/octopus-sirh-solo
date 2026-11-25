/** Module Entrée (lot 51) : postes et contrats d'embauche. Fonctions pures. */
import { ajouterJours } from "./gta";

export const STATUTS_CONTRAT = {
  creation: "Création du contrat", attente_rh: "Validation RH", attente_manager: "Validation du manager", attente_rrh: "Signature du RRH",
  attente_salarie: "Signature électronique du salarié", signe: "Signé par le salarié", profil_cree: "Profil salarié créé", refuse: "Refusé", annule: "Annulé",
} as const;
export type StatutContrat = keyof typeof STATUTS_CONTRAT;
export const CIRCUIT: StatutContrat[] = ["creation", "attente_rh", "attente_manager", "attente_rrh", "attente_salarie", "signe", "profil_cree"];
export const etapeSuivante = (s: StatutContrat): StatutContrat | null => { const i = CIRCUIT.indexOf(s); return i >= 0 && i < CIRCUIT.length - 1 ? CIRCUIT[i + 1] : null; };
export const TYPES_CONTRAT = ["CDI", "CDD", "Alternance", "Stage"] as const;
export const STATUTS_POSTE = { ouvert: "Ouvert", pourvu: "Pourvu", ferme: "Fermé" } as const;

/** Code poste suivant pour un service : SERVICE-001, SERVICE-002… */
/** Lot 69 : codes position distincts des codes emploi (« POS-00042 »). */
export const FORMAT_POSITION = /^POS-\d{5}$/;
export function codePositionSuivant(existants: string[]): string {
  const max = existants.filter((c) => FORMAT_POSITION.test(c)).map((c) => Number(c.slice(4))).reduce((a, b) => Math.max(a, b), 0);
  return `POS-${String(max + 1).padStart(5, "0")}`;
}
/** Référentiel des codes emploi validé par la RH (lot 69) : intitulé et code de la grille de rémunération. */
export const REFERENTIEL_EMPLOIS: [string, string, number][] = [
  ["EMP-ACHAT-001", "Responsable sourcing", 7], ["EMP-ACHAT-002", "Acheteur.se", 3], ["EMP-ACHAT-003", "Directeur.trice achats", 9],
  ["EMP-COMPTA-001", "Contrôleur.se de gestion", 7], ["EMP-COMPTA-002", "Assistant.e comptable", 3], ["EMP-COMPTA-003", "Responsable comptabilité", 7], ["EMP-COMPTA-004", "Trésorier", 6],
  ["EMP-DIR-001", "PDG", 10], ["EMP-DIR-002", "Assistant.e de direction", 3], ["EMP-DIR-003", "Directeur.trice général", 10],
  ["EMP-IT-001", "Administrateur.trice systèmes", 3], ["EMP-IT-002", "Directeur.trice des systèmes d'information", 9], ["EMP-IT-003", "Responsable cybersécurité", 8], ["EMP-IT-004", "Data Analyst", 7],
  ["EMP-IT-005", "Développeur.euse Full-Stack", 7], ["EMP-IT-006", "Support informatique", 4], ["EMP-IT-007", "DevOps Engineer", 7],
  ["EMP-JUR-001", "Paralégale", 6], ["EMP-JUR-002", "Directeur.trice juridique", 9], ["EMP-JUR-003", "Juriste contrats", 7],
  ["EMP-LOG-001", "Chef.fe d'entrepôt", 6], ["EMP-LOG-002", "Agent logistique", 2], ["EMP-LOG-003", "Préparateur.trice de commandes", 2], ["EMP-LOG-004", "Coordinateur.trice transport", 2],
  ["EMP-LOG-005", "Gestionnaire stocks", 2], ["EMP-LOG-006", "Responsable logistique", 7], ["EMP-LOG-007", "Préparateur.trice de commandes", 2],
  ["EMP-MKT-001", "Directeur.trice marketing", 9], ["EMP-MKT-002", "Chef.fe de produit", 5], ["EMP-MKT-003", "Community Manager", 5], ["EMP-MKT-004", "Responsable digital", 8], ["EMP-MKT-005", "Graphiste", 5],
  ["EMP-RH-001", "Gestionnaire paie", 3], ["EMP-RH-002", "Responsable formation", 7], ["EMP-RH-003", "Assistant.e RH", 3], ["EMP-RH-004", "Chargé.e de recrutement", 5],
  ["EMP-RH-005", "Gestionnaire administration du personnel", 2], ["EMP-RH-006", "Chargé.e de mission SIRH", 5], ["EMP-RH-007", "Directeur.trice des Ressources Humaines", 9], ["EMP-RH-008", "Assistant.e RH", 3],
  ["EMP-VENTES-001", "Chargé.e de comptes", 5], ["EMP-VENTES-002", "Ingénieur.e commerciale", 7], ["EMP-VENTES-003", "Directeur.trice commerciale", 9], ["EMP-VENTES-004", "Responsable commercial", 7],
  ["EMP-VENTES-005", "Ingénieur.e commercial", 7], ["EMP-VENTES-006", "Directeur.trice commercial", 9], ["EMP-VENTES-007", "Commercial.e terrain", 4], ["EMP-VENTES-008", "Responsable commercial", 7],
  ["EMP-VENTES-009", "Responsable grands comptes", 8], ["EMP-VENTES-010", "Conseiller.ère de vente", 3],
];
export function codeSuivant(service: string, existants: string[]): string {
  const p = `${service.toUpperCase()}-`;
  const max = existants.filter((c) => c.startsWith(p)).map((c) => Number(c.slice(p.length))).filter(Number.isFinite).reduce((a, b) => Math.max(a, b), 0);
  return `${p}${String(max + 1).padStart(3, "0")}`;
}

const mois = (a: string, b: string) => (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7)) + (Number(b.slice(8)) >= Number(a.slice(8)) ? 0 : -1);

export type SaisieContrat = { prenom: string; nom: string; emailPerso: string; dateNaissance: string | null; typeContrat: string; dateDebut: string; dateFin: string | null; salaireBrut: number; tauxTemps: number };
/** Contrôles avant création : identité, dates, durée maximale du CDD (18 mois, art. L1242-8-1), salaire au moins égal au SMIC au prorata. */
export function controlerContrat(c: SaisieContrat, ref: string, smicMensuel: number): string | null {
  if (c.prenom.trim().length < 2 || c.nom.trim().length < 2) return "Prénom et nom obligatoires.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.emailPerso.trim())) return "E-mail personnel invalide : il sert à envoyer le contrat à signer.";
  if (c.dateNaissance && (!/^\d{4}-\d{2}-\d{2}$/.test(c.dateNaissance) || mois(c.dateNaissance, ref) < 16 * 12)) return "Date de naissance invalide (16 ans minimum).";
  if (!(TYPES_CONTRAT as readonly string[]).includes(c.typeContrat)) return "Type de contrat inconnu.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(c.dateDebut) || c.dateDebut < ajouterJours(ref, -7)) return "Date de début invalide (au plus tôt la semaine dernière).";
  if (c.typeContrat === "CDI" && c.dateFin) return "Un CDI n'a pas de date de fin.";
  if (c.typeContrat !== "CDI") {
    if (!c.dateFin || c.dateFin <= c.dateDebut) return "Date de fin obligatoire et postérieure au début pour ce contrat.";
    if (c.typeContrat === "CDD" && mois(c.dateDebut, ajouterJours(c.dateFin, 1)) > 18) return "Un CDD ne peut pas dépasser 18 mois, renouvellements compris (art. L1242-8-1).";
  }
  if (!(c.tauxTemps > 0 && c.tauxTemps <= 1)) return "Temps de travail entre 1 % et 100 %.";
  if (["CDI", "CDD"].includes(c.typeContrat) && c.salaireBrut < Math.round(smicMensuel * c.tauxTemps * 100) / 100) return `Salaire inférieur au SMIC au prorata (${(Math.round(smicMensuel * c.tauxTemps * 100) / 100).toLocaleString("fr-FR")} €).`;
  if (!(c.salaireBrut > 0 && c.salaireBrut < 50000)) return "Salaire invalide.";
  return null;
}

/** Adresse e-mail professionnelle : initiale du prénom + nom, sans accents ; suffixe numérique si déjà prise. */
export function emailPro(prenom: string, nom: string, pris: Set<string>): string {
  const n = (x: string) => x.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z]/g, "");
  const base = `${n(prenom)[0] ?? "x"}.${n(nom)}`;
  for (let i = 0; ; i++) { const e = `${base}${i ? i + 1 : ""}@entreprise.fr`; if (!pris.has(e)) return e; }
}

/* ───────────── Lot 63 ───────────── */

/**
 * Période d'essai calculée automatiquement.
 * CDI : selon la CSP (valeurs retenues par le cahier des charges : employé 2 mois, agent de maîtrise 3 mois, cadre 4 mois ; hypothèse à vérifier avec la convention).
 * CDD : 1 jour par semaine, 2 semaines au plus si le contrat dure 6 mois ou moins, sinon 1 mois (art. L1242-10).
 * Alternance : 45 jours de formation pratique en entreprise (apprentissage, art. L6222-18). Stage : pas de période d'essai.
 */
export function periodeEssai(typeContrat: string, cspPoste: string, debut: string, fin: string | null): string {
  if (typeContrat === "CDI") return cspPoste === "Cadre" ? "4 mois" : cspPoste === "Agent de maîtrise" ? "3 mois" : "2 mois";
  if (typeContrat === "Stage") return "Aucune (convention de stage)";
  if (typeContrat === "Alternance") return "45 jours de formation pratique en entreprise";
  if (!fin) return "À préciser";
  const jours = Math.round((Date.parse(fin) - Date.parse(debut)) / 86400000) + 1;
  if (mois(debut, ajouterJours(fin, 1)) > 6) return "1 mois";
  const n = Math.min(14, Math.max(1, Math.ceil(jours / 7)));
  return `${n} jour${n > 1 ? "s" : ""}`;
}

/** Informations demandées au futur salarié (lien sécurisé). */
export const CHAMPS_INFOS = [
  { cle: "nationalite", libelle: "Nationalité" }, { cle: "dateNaissance", libelle: "Date de naissance" }, { cle: "lieuNaissance", libelle: "Lieu de naissance (ville et pays)" },
  { cle: "nir", libelle: "Numéro de sécurité sociale" }, { cle: "telephone", libelle: "Téléphone" }, { cle: "adresse", libelle: "Adresse (résidence principale)" },
  { cle: "codePostal", libelle: "Code postal" }, { cle: "ville", libelle: "Ville" }, { cle: "situationFamiliale", libelle: "Situation familiale" },
  { cle: "urgenceNom", libelle: "Contact d'urgence : nom" }, { cle: "urgenceLien", libelle: "Contact d'urgence : lien" }, { cle: "urgenceTelephone", libelle: "Contact d'urgence : téléphone" }, { cle: "urgenceEmail", libelle: "Contact d'urgence : e-mail" },
] as const;
/** Contact d'urgence en une ligne (dossier salarié, reporting) à partir des 4 champs ; ancien format conservé. */
export const contactUrgenceTexte = (i: Record<string, string>) => i.urgenceNom ? [`${i.urgenceNom}${i.urgenceLien ? ` (${i.urgenceLien})` : ""}`, i.urgenceTelephone, i.urgenceEmail].filter(Boolean).join(" · ") : (i.contactUrgence ?? "");
export const LIENS_URGENCE = ["Conjoint(e)", "Parent", "Enfant", "Frère / sœur", "Ami(e)", "Autre"];
export const SITUATIONS_FAMILIALES = ["Célibataire", "Marié(e)", "Pacsé(e)", "En concubinage", "Divorcé(e)", "Veuf(ve)"];

/** Numéro de sécurité sociale : 13 chiffres + clé de contrôle (97 - n mod 97), Corse 2A/2B prise en compte. */
export function nirValide(nir: string): boolean {
  const x = nir.replace(/\s/g, "").toUpperCase();
  if (!/^[12]\d{4}(\d{2}|2A|2B)\d{6}\d{2}$/.test(x)) return false;
  const corps = x.slice(0, 13).replace("2A", "19").replace("2B", "18");
  return 97 - Number(BigInt(corps) % BigInt(97)) === Number(x.slice(13));
}
export const nirMasque = (nir: string) => { const x = nir.replace(/\s/g, ""); return x.length >= 15 ? `${x.slice(0, 5)} ${"•".repeat(8)} ${x.slice(13)}` : "—"; };

/** Contrôle des informations saisies par le futur salarié. */
export function controlerInfos(i: Record<string, string>, ref: string, francais: boolean, aPiece: boolean): string | null {
  if (!i.nationalite?.trim()) return "Indiquez votre nationalité.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(i.dateNaissance ?? "") || mois(i.dateNaissance, ref) < 16 * 12) return "Date de naissance invalide.";
  if ((i.lieuNaissance ?? "").trim().length < 2) return "Indiquez votre lieu de naissance.";
  // Lot 72 : le numéro de sécurité sociale ne bloque pas la transmission ; un numéro absent ou incohérent est signalé à la RH.
  if (!/^[+0-9 ().-]{8,20}$/.test(i.telephone ?? "")) return "Téléphone invalide.";
  if ((i.adresse ?? "").trim().length < 5 || !/^\d{5}$/.test(i.codePostal ?? "") || (i.ville ?? "").trim().length < 2) return "Adresse complète obligatoire (adresse, code postal à 5 chiffres, ville).";
  if ((i.urgenceNom ?? "").trim().length < 2) return "Contact d'urgence : indiquez son nom.";
  if ((i.urgenceLien ?? "").trim().length < 2) return "Contact d'urgence : indiquez votre lien avec cette personne.";
  if (!/^[+0-9 ().-]{8,20}$/.test(i.urgenceTelephone ?? "")) return "Contact d'urgence : numéro de téléphone invalide.";
  if (i.urgenceEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(i.urgenceEmail)) return "Contact d'urgence : adresse e-mail invalide.";
  if (!SITUATIONS_FAMILIALES.includes(i.situationFamiliale ?? "")) return "Choisissez votre situation familiale.";
  if (!francais && !aPiece) return "Joignez votre passeport ou votre titre de séjour (nationalité autre que française).";
  return null;
}

type C = { prenom: string; nom: string; typeContrat: string; dateDebut: string; dateFin: string | null; dateNaissance: string | null; salaireBrut: string; tauxTemps: string; periodeEssai: string | null; infosSalarie: Record<string, string> | null; texteModifie?: TexteModifie | null };
export type Clause = { titre: string; texte: string };
export type TexteModifie = { preambule?: string; articles?: Record<string, string>; clauses?: string; clausesSup?: Clause[]; precedent?: TexteModifie | null };
/** Lot 72 : modèles de clauses supplémentaires (indicatifs, à faire valider par un juriste). */
export const MODELES_CLAUSES: Clause[] = [
  { titre: "Clause de mobilité", texte: "Compte tenu de la nature de ses fonctions, le salarié accepte d'exercer son activité dans tout établissement de l'entreprise situé en Île-de-France. Toute mutation lui sera notifiée par écrit en respectant un délai de prévenance d'un mois." },
  { titre: "Clause de confidentialité", texte: "Le salarié s'engage à ne divulguer aucune information confidentielle relative à l'entreprise, à ses clients, fournisseurs et salariés, pendant toute la durée du contrat et après sa rupture." },
  { titre: "Clause d'exclusivité", texte: "Pendant la durée du contrat, le salarié s'engage à ne pas exercer d'autre activité professionnelle concurrente sans l'accord écrit préalable de l'employeur. Cette clause ne s'applique pas en cas de temps partiel." },
  { titre: "Clause de non-concurrence", texte: "Pendant les 12 mois suivant la rupture du contrat, le salarié s'interdit d'exercer une activité concurrente dans le commerce alimentaire en Île-de-France. En contrepartie, il percevra une indemnité mensuelle égale à 30 % de sa rémunération mensuelle moyenne. L'employeur peut renoncer à cette clause au plus tard à la date de rupture." },
  { titre: "Télétravail", texte: "Après la période d'essai, le salarié pourra télétravailler jusqu'à deux jours par semaine, selon les modalités de l'accord ou de la charte de télétravail en vigueur et l'organisation du service." },
  { titre: "Dédit-formation", texte: "En cas de formation financée par l'employeur au-delà des obligations légales et conventionnelles, le salarié qui démissionne dans les 24 mois suivant la fin de la formation remboursera une partie des frais engagés, au prorata du temps restant, selon un avenant signé avant la formation." },
  { titre: "Véhicule de fonction", texte: "Un véhicule de fonction est mis à la disposition du salarié pour ses déplacements professionnels et personnels. Cet avantage en nature est soumis aux cotisations sociales et doit être restitué à la fin du contrat." },
  { titre: "Rémunération variable", texte: "En complément de sa rémunération fixe, le salarié pourra percevoir une prime annuelle sur objectifs, dont les objectifs et les modalités de calcul seront fixés chaque année par écrit lors de l'entretien annuel." },
];
type P = { code: string; intitule: string; codeService: string; etablissement: string; niveauClassification: string; csp: string; managerNom?: string };
const fr = (d: string | null | undefined) => (d ? d.split("-").reverse().join("/") : "…");
const euros = (x: number) => x.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Texte du contrat (aperçu à l'écran, commentaires surlignés et PDF) : une seule source. */
export type TexteContrat = { titre: string; preambule: string; articles: { titre: string; texte: string; modifie?: boolean }[]; preambuleModifie?: boolean };
/** Texte du contrat : texte généré, puis passages rédigés à la main par la RH ou les rédacteurs (lot 66) et clauses particulières éventuelles. */
export function articlesContrat(c: C, p: P, e: { nom: string; adresse: string }): TexteContrat {
  const g = articlesGeneres(c, p, e), m = c.texteModifie ?? {};
  const articles: TexteContrat["articles"] = g.articles.map((a) => (m.articles?.[a.titre] ? { titre: a.titre, texte: m.articles[a.titre], modifie: true } : a));
  if (m.clauses?.trim()) articles.push({ titre: `Article ${articles.length + 1} - Clauses particulières`, texte: m.clauses.trim(), modifie: true });
  for (const k of m.clausesSup ?? []) if (k.titre.trim() && k.texte.trim()) articles.push({ titre: `Article ${articles.length + 1} - ${k.titre.trim()}`, texte: k.texte.trim(), modifie: true });
  return { titre: g.titre, preambule: m.preambule ?? g.preambule, preambuleModifie: !!m.preambule, articles };
}
/** Texte généré automatiquement à partir des données du contrat, du poste et du futur salarié. */
export function articlesGeneres(c: C, p: P, e: { nom: string; adresse: string }): { titre: string; preambule: string; articles: { titre: string; texte: string }[] } {
  const i = c.infosSalarie ?? {};
  const titre = c.typeContrat === "CDI" ? "CONTRAT DE TRAVAIL À DURÉE INDÉTERMINÉE" : c.typeContrat === "Alternance" ? "CONTRAT DE TRAVAIL À DURÉE DÉTERMINÉE (ALTERNANCE)" : c.typeContrat === "Stage" ? "CONVENTION DE STAGE" : "CONTRAT DE TRAVAIL À DURÉE DÉTERMINÉE";
  const identite = [`né(e) le ${fr(i.dateNaissance || c.dateNaissance)}`, i.lieuNaissance && `à ${i.lieuNaissance}`, i.nationalite && `de nationalité ${i.nationalite.toLowerCase()}`,
    i.adresse && `demeurant ${i.adresse}, ${i.codePostal ?? ""} ${i.ville ?? ""}`.trim(), i.nir && `immatriculé(e) à la sécurité sociale sous le numéro ${nirMasque(i.nir)}`].filter(Boolean).join(", ");
  const mensuel = Number(c.salaireBrut), temps = Math.round(Number(c.tauxTemps) * 100);
  return {
    titre,
    preambule: `Entre ${e.nom}, ${e.adresse}, représentée par son responsable des ressources humaines, d'une part, et ${c.prenom} ${c.nom}, ${identite}, d'autre part, il est convenu ce qui suit.`,
    articles: [
      { titre: "Article 1 - Engagement", texte: `${c.prenom} ${c.nom} est engagé(e) à compter du ${fr(c.dateDebut)}${c.dateFin ? ` jusqu'au ${fr(c.dateFin)}` : ""}, en qualité de ${p.intitule} (poste ${p.code}), au sein du service ${p.codeService}, établissement ${p.etablissement}${p.managerNom ? `, sous la responsabilité de ${p.managerNom}` : ""}.` },
      { titre: "Article 2 - Classification", texte: `Le salarié relève de la classification ${p.niveauClassification} (${p.csp}) de la convention collective nationale du commerce de détail et de gros à prédominance alimentaire (IDCC 2216).` },
      { titre: "Article 3 - Période d'essai", texte: c.typeContrat === "Stage" ? "Sans objet." : `Le contrat ne deviendra définitif qu'à l'issue d'une période d'essai de ${c.periodeEssai ?? "durée conventionnelle"}${c.typeContrat === "CDI" ? ", renouvelable une fois dans les conditions prévues par la convention collective" : " (art. L1242-10 du Code du travail)"}. Pendant cette période, chacune des parties peut rompre le contrat en respectant le délai de prévenance légal.` },
      { titre: "Article 4 - Durée du travail", texte: `La durée du travail est de ${temps} % de la durée légale (35 heures par semaine${temps < 100 ? ", temps partiel" : ""}), selon le cycle horaire en vigueur dans l'établissement.` },
      { titre: "Article 5 - Rémunération", texte: `La rémunération annuelle brute est fixée à ${euros(mensuel * 12)} euros, soit ${euros(mensuel)} euros bruts par mois, versés en fin de mois.` },
      { titre: "Article 6 - Lieu de travail", texte: `Le salarié exerce ses fonctions à l'établissement ${p.etablissement}. Ce lieu pourra évoluer au sein de la même zone géographique.` },
      { titre: "Article 7 - Dispositions diverses", texte: "Le salarié s'engage à respecter le règlement intérieur, dont il a reçu un exemplaire, ainsi que les consignes de sécurité. Il bénéficie de la mutuelle et de la prévoyance d'entreprise." },
    ],
  };
}

/* ───────────── Lot 65 : grille interne de rémunération (annuel brut) ───────────── */
export type NiveauGrille = { code: number; libelle: string; repere: string; min: number; max: number | null };
export const GRILLE: NiveauGrille[] = [
  { code: 1, libelle: "Employé débutant", repere: "Employé N1", min: 21500, max: 22500 },
  { code: 2, libelle: "Employé", repere: "Employé N2", min: 22500, max: 23500 },
  { code: 3, libelle: "Employé confirmé", repere: "Employé N3", min: 23500, max: 25000 },
  { code: 4, libelle: "Employé expert", repere: "Employé N4", min: 25000, max: 27000 },
  { code: 5, libelle: "Agent de maîtrise", repere: "TAM N5", min: 27000, max: 31000 },
  { code: 6, libelle: "Agent de maîtrise confirmé", repere: "TAM N6", min: 31000, max: 36000 },
  { code: 7, libelle: "Cadre", repere: "Cadre N7", min: 36000, max: 45000 },
  { code: 8, libelle: "Cadre confirmé", repere: "Cadre N8", min: 45000, max: 58000 },
  { code: 9, libelle: "Cadre expert", repere: "Cadre N9", min: 58000, max: 75000 },
  { code: 10, libelle: "Management / Direction", repere: "Comité de direction", min: 75000, max: null },
];
/** Code grille à partir d'un salaire annuel brut (le plus haut niveau dont le minimum est atteint). */
export function codeGrilleDepuisSalaire(annuel: number | null): number {
  if (!annuel || annuel <= 0) return 1;
  return [...GRILLE].reverse().find((g) => annuel >= g.min)?.code ?? 1;
}
export const niveauGrille = (code: number) => GRILLE.find((g) => g.code === code) ?? GRILLE[0];
export const fourchette = (g: NiveauGrille) => `${g.min.toLocaleString("fr-FR")} €${g.max ? ` – ${g.max.toLocaleString("fr-FR")} €` : " et plus"}`;

export type FicheEmploi = { mission: string; activites: string; competences: string; conditions: string };
export const SECTIONS_FICHE: [keyof FicheEmploi, string][] = [["mission", "Mission principale"], ["activites", "Activités"], ["competences", "Compétences attendues"], ["conditions", "Conditions d'exercice"]];
export function ficheEmploiDefaut(intitule: string, etablissement?: string): FicheEmploi {
  return {
    mission: `Assurer les activités de ${intitule.toLowerCase()} dans le respect des procédures et des objectifs du service.`,
    activites: "- Réaliser les tâches courantes de l'emploi et en rendre compte.\n- Contribuer à la qualité du service et à la satisfaction des clients internes et externes.\n- Respecter les règles d'hygiène, de sécurité et le règlement intérieur.",
    competences: "- Rigueur, sens de l'organisation et du travail en équipe.\n- Maîtrise des outils de l'emploi.",
    conditions: `Lieu de travail : ${etablissement ?? "selon la position"}. Horaires selon le planning du service (convention collective IDCC 2216).`,
  };
}
export const ficheEnTexte = (f: FicheEmploi) => SECTIONS_FICHE.map(([k, t]) => `${t} :\n${f[k].trim()}`).join("\n\n");
