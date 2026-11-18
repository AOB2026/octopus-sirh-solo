/**
 * Assistant RH (lot 42) : compréhension des questions et base de connaissances. Fonctions pures, sans service externe.
 * Aucune donnée n'est envoyée à un tiers : les questions sont analysées localement (mots-clés et synonymes),
 * les réponses personnelles viennent de la base du SIRH, les réponses générales d'une base de connaissances sourcée.
 * Les informations conventionnelles sont des repères à vérifier : elles ne remplacent ni le texte de la convention ni la RH.
 */

/** Minuscules, sans accents ni ponctuation, apostrophes retirées. */
export function normaliser(s: string): string {
  return s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[’'`]/g, " ").replace(/[^a-z0-9%]+/g, " ").replace(/\s+/g, " ").trim();
}
const MOTS_VIDES = new Set("le la les un une des de du d l a au aux et ou en est ce cet cette mes mon ma me je j moi il elle on nous vous y pour par sur avec dans que qui quoi quel quelle quels quelles combien comment est ce pas ne plus tres bien svp stp merci bonjour peux pouvez puis faut avoir ai as".split(" "));
export const jetons = (s: string) => normaliser(s).split(" ").filter((m) => m && !MOTS_VIDES.has(m));
/** Racine grossière (pluriels et quelques terminaisons). */
const racine = (m: string) => m.replace(/(ements|ement|ations|ation|ees|ee|es|s|x)$/, "");

// ───────────── Intentions personnelles ─────────────
export type Intention =
  | "bonjour" | "merci" | "aide" | "solde_cp" | "solde_rtt" | "poser_conge" | "demandes_absence" | "contrat" | "anciennete" | "salaire" | "bulletin"
  | "manager" | "horaires" | "heures_sup" | "periode_essai" | "visite_medicale" | "formation" | "entretien" | "mutuelle" | "temps_travail"
  | "classification" | "minimum" | "attestation" | "acquisition_cp" | "donnees_autrui" | "contact_rh";
type Regle = { i: Intention; tous: (string | string[])[]; priorite?: number };
/** Chaque élément de « tous » doit être présent (un mot ou une alternative) ; les expressions de plusieurs mots sont cherchées telles quelles. */
const REGLES: Regle[] = [
  { i: "donnees_autrui", tous: [["collegue", "salarie", "autres", "son solde", "sa paie", "son salaire", "salaire de", "solde de", "contrat de"], ["solde", "salaire", "contrat", "conge", "paie", "rtt", "bulletin", "adresse"]], priorite: 3 },
  { i: "acquisition_cp", tous: [["acquier", "acquis", "acquisition", "gagne", "cumule", "par mois"], ["conge", "cp", "vacance"]], priorite: 2 },
  { i: "solde_rtt", tous: [["rtt", "reduction du temps"]], priorite: 1 },
  { i: "poser_conge", tous: [["poser", "demander", "prendre", "deposer", "faire une demande", "comment"], ["conge", "cp", "vacance", "rtt", "absence", "jour off"]], priorite: 2 },
  { i: "demandes_absence", tous: [["demande", "demandes", "valide", "validee", "attente", "statut", "accepte", "refuse"], ["conge", "absence", "cp", "rtt", "vacance"]], priorite: 1 },
  { i: "solde_cp", tous: [["conge", "cp", "vacance", "conges payes"]], priorite: 0 },
  { i: "periode_essai", tous: [["periode d essai", "essai"]], priorite: 2 },
  { i: "anciennete", tous: [["anciennete", "depuis quand", "date d entree", "date d embauche", "embauche", "arrive"]], priorite: 1 },
  { i: "contrat", tous: [["contrat", "cdi", "cdd", "alternance", "stage", "fin de contrat"]], priorite: 0 },
  { i: "bulletin", tous: [["bulletin", "fiche de paie", "feuille de paie", "net a payer", "net paye", "virement", "dernier salaire", "paie du mois", "net"]], priorite: 1 },
  { i: "minimum", tous: [["minimum", "minima", "smic", "grille"]], priorite: 2 },
  { i: "salaire", tous: [["salaire", "remuneration", "brut", "paye", "gagne"]], priorite: 0 },
  { i: "manager", tous: [["manager", "responsable", "chef", "n 1", "n+1", "superieur"]], priorite: 0 },
  { i: "heures_sup", tous: [["heures sup", "heure sup", "supplementaire", "complementaire", "hs"]], priorite: 2 },
  { i: "horaires", tous: [["horaire", "planning", "cycle", "emploi du temps", "je travaille", "travaille quand", "semaine prochaine", "demain"]], priorite: 1 },
  { i: "visite_medicale", tous: [["visite medicale", "medecine du travail", "medecin du travail", "visite"]], priorite: 1 },
  { i: "formation", tous: [["formation", "inscription", "inscrit"]], priorite: 0 },
  { i: "entretien", tous: [["entretien annuel", "entretien professionnel", "entretien", "objectif", "evaluation"]], priorite: 0 },
  { i: "mutuelle", tous: [["mutuelle", "prevoyance", "complementaire sante"]], priorite: 1 },
  { i: "temps_travail", tous: [["temps partiel", "temps plein", "taux", "duree du travail", "heures par semaine", "35 h", "35h"]], priorite: 0 },
  { i: "classification", tous: [["classification", "niveau", "coefficient", "poste", "emploi", "statut"]], priorite: 0 },
  { i: "attestation", tous: [["attestation", "certificat", "justificatif"]], priorite: 1 },
  { i: "contact_rh", tous: [["contacter", "joindre", "parler", "question"], ["rh", "ressources humaines", "gestionnaire"]], priorite: 1 },
  { i: "merci", tous: [["merci", "super", "parfait", "top"]], priorite: -2 },
  { i: "bonjour", tous: [["bonjour", "salut", "hello", "bonsoir", "coucou"]], priorite: -2 },
  { i: "aide", tous: [["aide", "que peux tu", "que sais tu", "quoi faire", "exemples", "fonctionne"]], priorite: -1 },
];
const contient = (q: string, alt: string) => (alt.includes(" ") ? ` ${q} `.includes(` ${alt} `) : q.split(" ").some((m) => m === alt || (alt.length >= 4 && m.startsWith(alt))));
/** Détecte l'intention personnelle d'une question (ou null). La priorité départage plusieurs intentions possibles. */
export function detecterIntention(question: string): Intention | null {
  const q = normaliser(question);
  const ok = REGLES.filter((r) => r.tous.every((g) => (Array.isArray(g) ? g : [g]).some((alt) => contient(q, alt))));
  if (!ok.length) return null;
  ok.sort((a, b) => (b.priorite ?? 0) - (a.priorite ?? 0) || b.tous.length - a.tous.length);
  return ok[0].i;
}

// ───────────── Base de connaissances (loi et convention) ─────────────
export type Source = { libelle: string; url: string };
export type Connaissance = { id: string; titre: string; niveau: "loi" | "convention" | "entreprise"; mots: string[]; reponse: string[]; sources: Source[] };
const LEGIFRANCE = { libelle: "Légifrance (Code du travail)", url: "https://www.legifrance.gouv.fr/codes/texte_lc/LEGITEXT000006072050" };
const CCN = { libelle: "Convention collective IDCC 2216 (synthèse par thème)", url: "https://www.legisocial.fr/conventions-collectives-nationales/2216-commerce-predominance-alimentaire" };
export const CONNAISSANCES: Connaissance[] = [
  { id: "rps", titre: "Harcèlement, stress, souffrance au travail : qui contacter ?", niveau: "loi", mots: ["harcelement", "harcele", "stress", "burn", "epuisement", "souffrance", "detresse", "mal", "suicide", "deprime", "sexiste", "rps", "psychosociaux"],
    reponse: ["Vous pouvez alerter la RH de façon confidentielle depuis la page « Santé et bien-être » (/bien-etre) : votre manager n'est pas informé. Le salarié qui signale un harcèlement de bonne foi est protégé.", "Écoute immédiate : 3114 (24 h/24, gratuit) ; Croix-Rouge écoute 0 800 858 858. En cas de danger immédiat : 15 ou 112. Vous pouvez aussi demander vous-même une visite à la médecine du travail."], sources: [{ libelle: "sante.fr : lignes d'écoute", url: "https://www.sante.fr/trouver-aide-sante-mentale/selon-votre-profil/lignes-ecoute" }, LEGIFRANCE] },
  { id: "convention", titre: "Quelle convention collective s'applique ?", niveau: "convention", mots: ["convention", "collective", "idcc", "2216", "branche", "texte", "accord"],
    reponse: ["L'entreprise applique la convention collective nationale du commerce de détail et de gros à prédominance alimentaire (IDCC 2216, brochure 3305), complétée par les accords d'entreprise.", "Le numéro figure aussi sur votre bulletin de paie."], sources: [CCN] },
  { id: "pause", titre: "Pauses et pause rémunérée", niveau: "convention", mots: ["pause", "pauses", "remuneree", "payee", "5", "%", "dejeuner", "coupure"],
    reponse: ["La convention IDCC 2216 prévoit une pause rémunérée à hauteur de 5 % du temps de travail effectif (par exemple 1 h 45 pour 35 h), et une coupure de toute période de travail consécutive d'au moins 4 heures.", "Le Code du travail impose au minimum 20 minutes de pause dès 6 heures de travail."], sources: [CCN, LEGIFRANCE] },
  { id: "prime_annuelle", titre: "Prime annuelle (et prime d'ancienneté)", niveau: "convention", mots: ["prime", "annuelle", "13", "treizieme", "mois", "anciennete", "gratification", "fin d annee"],
    reponse: ["La convention IDCC 2216 ne prévoit pas de prime d'ancienneté au sens strict, mais une « prime annuelle » versée sous conditions, notamment d'ancienneté et de présence ; certaines absences peuvent la réduire au prorata.", "Ses conditions et son montant (avenant du 15 janvier 2019) sont à vérifier dans le texte ou auprès de la RH."], sources: [{ libelle: "Code du travail numérique : prime annuelle IDCC 2216", url: "https://code.travail.gouv.fr/contribution/2216-quand-le-salarie-a-t-il-droit-a-une-prime-danciennete-quel-est-son-montant" }] },
  { id: "primes", titre: "Primes prévues par la convention", niveau: "convention", mots: ["primes", "prime", "encaissement", "caisse", "especes", "indemnite"],
    reponse: ["Parmi les primes conventionnelles figurent la prime annuelle et une prime d'encaissement (au taux de 1/1000 des seules espèces encaissées). Les accords d'entreprise peuvent en prévoir d'autres.", "Les montants exacts dépendent des avenants en vigueur : à vérifier."], sources: [{ libelle: "Code du travail numérique : primes IDCC 2216", url: "https://code.travail.gouv.fr/contribution/2216-quelles-sont-les-primes-prevues-par-la-convention-collective" }] },
  { id: "evenements_familiaux", titre: "Congés pour événements familiaux", niveau: "loi", mots: ["mariage", "pacs", "naissance", "adoption", "deces", "enterrement", "obseques", "evenement", "familial", "familiaux", "exceptionnel", "deuil", "handicap"],
    reponse: ["Le Code du travail accorde au moins : 4 jours pour votre mariage ou PACS, 1 jour pour le mariage d'un enfant, 3 jours pour une naissance ou une adoption, 3 jours pour le décès du conjoint, d'un parent, d'un beau-parent, d'un frère ou d'une sœur, des jours spécifiques (et un congé de deuil) pour le décès d'un enfant, et des jours pour l'annonce du handicap ou d'une maladie grave d'un enfant.", "La convention IDCC 2216 reprend ces congés et en ajoute certains, parfois sous condition d'ancienneté. Ces jours sont rémunérés et s'ajoutent aux congés payés : faites la demande avec un justificatif."], sources: [CCN, LEGIFRANCE] },
  { id: "enfant_malade", titre: "Enfant malade", niveau: "convention", mots: ["enfant", "malade", "garde", "maladie de mon enfant"],
    reponse: ["Pour un enfant de moins de 16 ans, la convention IDCC 2216 prévoit une absence non rémunérée dans la limite de 5 jours ouvrés par an, avec possibilité de récupération (à vérifier selon les accords d'entreprise).", "Un certificat médical est demandé."], sources: [CCN] },
  { id: "conges_payes", titre: "Droits à congés payés", niveau: "loi", mots: ["conges", "payes", "droit", "acquisition", "periode", "reference", "juin", "mai", "ete", "principal", "fractionnement"],
    reponse: ["La loi accorde 2,5 jours ouvrables de congés payés par mois de travail effectif, soit 30 jours ouvrables (5 semaines) par an. La période d'acquisition court en général du 1er juin au 31 mai, sauf accord.", "Un congé principal d'au moins 12 jours ouvrables continus se prend entre le 1er mai et le 31 octobre ; un fractionnement en dehors de cette période peut ouvrir des jours supplémentaires. Les arrêts maladie ouvrent aussi des droits, dans des limites fixées par la loi de 2024."], sources: [LEGIFRANCE] },
  { id: "rtt", titre: "Jours de RTT", niveau: "entreprise", mots: ["rtt", "reduction", "temps", "jours", "acquisition", "droit"],
    reponse: ["Les RTT ne sont pas prévus par la loi : ils découlent d'un accord d'entreprise d'aménagement du temps de travail (horaire supérieur à 35 h compensé par des jours de repos). Dans le SIRH, ils sont calculés à partir des heures de votre cycle au-delà de 35 h.", "Les règles de pose et de report sont celles de l'accord : renseignez-vous auprès de la RH."], sources: [LEGIFRANCE] },
  { id: "heures_sup", titre: "Heures supplémentaires", niveau: "loi", mots: ["heures", "supplementaires", "majoration", "25", "50", "contingent", "35"],
    reponse: ["Au-delà de 35 heures par semaine, les heures supplémentaires sont majorées, à défaut d'accord, de 25 % pour les 8 premières (de la 36e à la 43e heure) puis de 50 %.", "Elles doivent être demandées ou acceptées par l'employeur. À temps partiel, on parle d'heures complémentaires (majorées de 10 % puis 25 %)."], sources: [LEGIFRANCE] },
  { id: "dimanche", titre: "Travail du dimanche", niveau: "loi", mots: ["dimanche", "dominical", "majoration", "repos"],
    reponse: ["Dans les commerces de détail alimentaires, le travail du dimanche est possible jusqu'à 13 heures. Dans les magasins de plus de 400 m², les salariés privés du repos dominical ont une rémunération majorée d'au moins 30 %.", "Votre cycle horaire et l'accord d'entreprise précisent votre organisation ; le repos hebdomadaire reste dû."], sources: [LEGIFRANCE] },
  { id: "feries", titre: "Jours fériés", niveau: "loi", mots: ["ferie", "feries", "1er", "mai", "noel", "paques", "pont", "chome"],
    reponse: ["Le 1er mai est chômé et payé ; s'il est travaillé, il est payé double. Pour les autres jours fériés, le chômage et les éventuelles majorations dépendent de la convention et des accords d'entreprise.", "Le paiement d'un jour férié chômé suppose en principe 3 mois d'ancienneté (sauf dispositions plus favorables)."], sources: [LEGIFRANCE, CCN] },
  { id: "nuit", titre: "Travail de nuit", niveau: "loi", mots: ["nuit", "nocturne", "21", "6"],
    reponse: ["À défaut d'accord, est considéré comme travail de nuit le travail entre 21 heures et 6 heures. Les travailleurs de nuit bénéficient de contreparties (repos compensateur et, le cas échéant, compensation salariale) et d'un suivi médical adapté."], sources: [LEGIFRANCE] },
  { id: "durees_max", titre: "Durées maximales et repos", niveau: "loi", mots: ["duree", "maximale", "maximum", "repos", "quotidien", "hebdomadaire", "11", "48", "10", "amplitude"],
    reponse: ["Durée de travail effectif : 10 heures par jour et 48 heures par semaine au maximum (44 heures en moyenne sur 12 semaines). Repos quotidien : 11 heures consécutives au moins ; repos hebdomadaire : 24 heures plus les 11 heures de repos quotidien.", "Le SIRH contrôle ces règles dans les cycles horaires et la GTA."], sources: [LEGIFRANCE] },
  { id: "essai", titre: "Période d'essai", niveau: "loi", mots: ["periode", "essai", "renouvellement", "duree", "rupture"],
    reponse: ["En CDI, la période d'essai est au plus de 2 mois pour les employés, 3 mois pour les agents de maîtrise et techniciens, 4 mois pour les cadres. Elle doit figurer dans le contrat ; son renouvellement n'est possible que si un accord de branche le prévoit et si le contrat le mentionne.", "En CDD, elle est d'1 jour par semaine (2 semaines au plus pour un contrat de 6 mois ou moins, 1 mois au-delà)."], sources: [LEGIFRANCE, { libelle: "Synthèse IDCC 2216 : période d'essai", url: "https://www.legisocial.fr/conventions-collectives-nationales/2216-commerce-predominance-alimentaire/periode-dessai-duree-maximale-ouvrier-personnel-de-livraison-employe-agent-de-maitrise-cadre-delai-de-prevenance.html" }] },
  { id: "preavis", titre: "Préavis de démission", niveau: "convention", mots: ["preavis", "demission", "demissionner", "quitter", "partir", "depart", "licenciement"],
    reponse: ["La durée du préavis dépend de votre catégorie (employé, agent de maîtrise, cadre) et de votre ancienneté : elle est fixée par la convention IDCC 2216 et ses annexes.", "Une démission doit être claire et non équivoque (un écrit est recommandé). Contactez la RH pour connaître votre préavis exact."], sources: [{ libelle: "Synthèse IDCC 2216 : préavis", url: "https://www.legisocial.fr/conventions-collectives-nationales/2216-commerce-predominance-alimentaire/preavis-delai-conge-demission-licenciement-heures-recherche-demploi-ouvriers-employes-cadres-agents-de-maitrise.html" }] },
  { id: "maladie", titre: "Arrêt maladie et maintien de salaire", niveau: "loi", mots: ["maladie", "arret", "malade", "maintien", "carence", "ijss", "indemnites", "accident"],
    reponse: ["Prévenez votre manager et envoyez l'arrêt de travail sous 48 heures (volet employeur). La Sécurité sociale verse des indemnités journalières après 3 jours de carence.", "La loi prévoit un complément employeur après 1 an d'ancienneté (90 % puis 66,66 % du salaire, après 7 jours de carence) ; la convention IDCC 2216 peut être plus favorable. Le détail apparaît sur votre bulletin."], sources: [LEGIFRANCE, CCN] },
  { id: "temps_partiel", titre: "Temps partiel", niveau: "loi", mots: ["temps", "partiel", "24", "heures", "complementaires", "minimum"],
    reponse: ["La durée minimale d'un temps partiel est de 24 heures par semaine, sauf dérogations (demande du salarié, accord de branche). Les heures complémentaires sont limitées et majorées (10 % dans la limite d'un dixième de la durée du contrat, 25 % au-delà si un accord le permet)."], sources: [LEGIFRANCE] },
  { id: "classification", titre: "Classification", niveau: "convention", mots: ["classification", "niveau", "grille", "employe", "agent", "maitrise", "cadre", "coefficient"],
    reponse: ["La convention IDCC 2216 classe les emplois par niveaux (employés, agents de maîtrise, cadres), chacun associé à un salaire minimum garanti revalorisé par avenant.", "Votre niveau figure sur votre bulletin et dans votre fiche."], sources: [CCN] },
  { id: "mutuelle", titre: "Mutuelle et prévoyance", niveau: "loi", mots: ["mutuelle", "complementaire", "sante", "prevoyance", "dispense", "ayants"],
    reponse: ["La complémentaire santé d'entreprise est obligatoire, financée au moins à 50 % par l'employeur ; des dispenses existent (par exemple si vous êtes déjà couvert par celle de votre conjoint). La convention prévoit aussi un régime de prévoyance."], sources: [LEGIFRANCE, CCN] },
  { id: "visite", titre: "Visite médicale", niveau: "loi", mots: ["visite", "medicale", "medecine", "travail", "information", "prevention"],
    reponse: ["Une visite d'information et de prévention a lieu dans les 3 mois suivant l'embauche, puis au moins tous les 5 ans (plus souvent en cas de suivi renforcé, de travail de nuit…). Une visite de reprise est organisée après certains arrêts."], sources: [LEGIFRANCE] },
  { id: "entretien_pro", titre: "Entretien professionnel", niveau: "loi", mots: ["entretien", "professionnel", "evolution", "bilan", "6", "ans"],
    reponse: ["L'entretien professionnel (perspectives d'évolution, formation) a lieu tous les 2 ans, avec un bilan récapitulatif tous les 6 ans. Il est distinct de l'entretien annuel d'évaluation."], sources: [LEGIFRANCE] },
  { id: "transport", titre: "Frais de transport", niveau: "loi", mots: ["transport", "navigo", "abonnement", "remboursement", "velo", "mobilite"],
    reponse: ["L'employeur prend en charge 50 % de l'abonnement de transports publics domicile-travail, sur justificatif ; un forfait mobilités durables peut s'y ajouter selon l'entreprise."], sources: [LEGIFRANCE] },
  { id: "don_jours", titre: "Don de jours de repos", niveau: "loi", mots: ["don", "donner", "jours", "collegue", "enfant", "grave"],
    reponse: ["Vous pouvez, avec l'accord de l'employeur, donner anonymement des jours de repos non pris à un collègue qui assume la charge d'un enfant gravement malade ou d'un proche aidé."], sources: [LEGIFRANCE] },
];

/** Mots trop généraux pour départager deux sujets. */
const FAIBLES = new Set(["convention", "collective", "droit", "droits", "jours", "jour", "temps", "heures", "travail", "salaire", "duree", "periode", "accord"]);
const scoreConn = (q: string[], k: Connaissance) => {
  const mots = new Set(k.mots.map((m) => racine(normaliser(m))));
  let s = 0;
  for (const m of q) if (mots.has(racine(m))) s += FAIBLES.has(m) ? 0.5 : m.length >= 6 || /^(idcc|rtt|pacs|smic|\d+)$/.test(m) ? 2 : 1;
  for (const m of jetons(k.titre)) if (q.some((x) => racine(x) === racine(m))) s += 0.5;
  return s;
};
/** Recherche dans la base de connaissances : renvoie les entrées les plus pertinentes (seuil de pertinence). */
export function chercherConnaissance(question: string, n = 2): Connaissance[] {
  const q = jetons(question);
  return CONNAISSANCES.map((k) => ({ k, s: scoreConn(q, k) })).filter((x) => x.s >= 2).sort((a, b) => b.s - a.s).slice(0, n).map((x) => x.k);
}

export const SUGGESTIONS = [
  "Combien de congés payés me reste-t-il ?", "Combien de RTT ai-je ?", "Quel est mon contrat ?", "Quel est mon dernier net à payer ?",
  "Quels sont mes horaires cette semaine ?", "Ai-je fait des heures supplémentaires ce mois-ci ?", "Combien de jours pour un mariage ?",
  "La pause est-elle payée ?", "Qu'est-ce que la prime annuelle ?", "Quand est ma prochaine visite médicale ?",
];
export const AVERTISSEMENT = "Informations générales données à titre indicatif : le texte de la convention, les accords d'entreprise et votre contrat font foi. En cas de doute, posez la question à la RH.";
