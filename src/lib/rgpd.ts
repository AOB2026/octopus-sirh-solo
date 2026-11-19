/**
 * RGPD (lot 56) : charte de protection des données personnelles (modèle fourni par l'utilisateur, complété avec les informations
 * de l'entreprise et du règlement intérieur), liens vers la réglementation, registre des traitements du SIRH et durées de conservation.
 * Entreprise et DPO FICTIFS. Durées de conservation : référentiel CNIL « gestion des ressources humaines » (2 avril 2026) et Code du travail ;
 * à confirmer par le DPO avant toute mise en production.
 */
import { VERSION_RI } from "./reglement-interieur";
import { frDate } from "./gta";

export const LIENS_RGPD = [
  { libelle: "RGPD (règlement UE 2016/679)", url: "https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:32016R0679" },
  { libelle: "Loi Informatique et Libertés", url: "https://www.legifrance.gouv.fr/loda/id/JORFTEXT000000886460" },
  { libelle: "CNIL", url: "https://www.cnil.fr/fr/la-gestion-des-ressources-humaines" },
] as const;
export const DPO = { nom: "Délégué à la protection des données (DPO)", email: "dpo@octopus-distribution.example", adresse: "à l'adresse du siège, à l'attention du DPO" };
export const VERSION_CHARTE = { numero: "2026-1", dateApplication: VERSION_RI.entreeEnVigueur };

export type BlocCharte = { titre: string; paragraphes: string[]; puces?: string[]; suite?: string[] };
export function articlesCharte(societe: string): BlocCharte[] {
  const S = societe;
  return [
    { titre: "Préambule", paragraphes: [
      `Dans le cadre de ses activités, ${S} collecte, utilise, consulte, conserve et traite des données à caractère personnel concernant notamment ses salariés, candidats, clients, prospects, fournisseurs, prestataires et partenaires.`,
      "La Société s'engage à respecter la réglementation applicable en matière de protection des données personnelles, notamment le Règlement général sur la protection des données (RGPD – Règlement UE 2016/679) et la loi Informatique et Libertés modifiée.",
      "La présente charte a pour objet de définir les principes, les règles de comportement et les obligations applicables à toute personne amenée à accéder ou à traiter des données personnelles dans le cadre de ses activités professionnelles.",
      "Elle vise à garantir la confidentialité, l'intégrité, la disponibilité et la sécurité des données personnelles, ainsi qu'à prévenir tout accès, utilisation, divulgation ou conservation non autorisés. Elle complète le règlement intérieur (article 6, usage des outils et des données) auquel elle est annexée." ] },
    { titre: "Article 1 – Objet et champ d'application", paragraphes: [
      "La présente charte s'applique à l'ensemble des collaborateurs de la Société, quel que soit leur statut : salariés, alternants, stagiaires, intérimaires, dirigeants ou toute personne intervenant pour le compte de la Société.",
      "Elle s'applique également, dans le cadre de leurs missions et obligations contractuelles, aux prestataires et partenaires amenés à accéder aux données personnelles de la Société.",
      "Elle concerne l'ensemble des données personnelles traitées dans le cadre professionnel, quel que soit leur support :" ],
      puces: ["informatique, numérique ou électronique ;", "papier ou documentaire ;", "oral ou audiovisuel."] },
    { titre: "Article 2 – Principes fondamentaux de protection des données", paragraphes: [
      "Toute personne soumise à la présente charte doit respecter les principes suivants.",
      "2.1. Licéité et légitimité. Les données personnelles ne peuvent être collectées ou utilisées que dans le cadre d'un objectif professionnel déterminé, légitime et autorisé.",
      "2.2. Finalité déterminée. Les données ne doivent pas être utilisées à d'autres fins que celles pour lesquelles elles ont été collectées, sauf dans les conditions autorisées par la réglementation.",
      "2.3. Minimisation des données. Seules les données strictement nécessaires à la réalisation de la mission doivent être consultées, collectées, utilisées ou communiquées.",
      "2.4. Exactitude. Toute personne manipulant des données doit veiller, dans la limite de ses responsabilités, à leur exactitude et à leur mise à jour.",
      "2.5. Conservation limitée. Les données ne doivent pas être conservées au-delà des durées définies par la Société, en fonction des finalités poursuivies et des obligations légales.",
      "2.6. Confidentialité et sécurité. Les données personnelles doivent être protégées contre tout accès, divulgation, perte, modification, destruction ou utilisation non autorisés." ] },
    { titre: "Article 3 – Obligations des collaborateurs", paragraphes: ["Chaque collaborateur s'engage à :"], puces: [
      "respecter les procédures internes relatives à la protection des données personnelles ;", "accéder uniquement aux données nécessaires à l'exercice de ses fonctions ;", "ne communiquer des données qu'à des personnes habilitées ;",
      "respecter les règles de confidentialité et de sécurité ;", "ne pas exploiter les données à des fins personnelles ;", "ne pas réaliser de copie ou extraction de données sans nécessité professionnelle et autorisation appropriée ;",
      "signaler immédiatement tout incident, anomalie ou risque relatif aux données personnelles ;", "participer aux actions de sensibilisation et de formation organisées par la Société."] },
    { titre: "Article 4 – Accès et utilisation des données", paragraphes: ["L'accès aux données personnelles est limité aux collaborateurs disposant d'une habilitation correspondant à leurs fonctions.", "Il est notamment interdit :"], puces: [
      "de consulter un dossier salarié, client ou fournisseur sans nécessité professionnelle ;", "de rechercher des informations concernant un collègue, un client ou un tiers par curiosité ;", "de transmettre des données à un destinataire non autorisé ;",
      "d'utiliser les données personnelles à des fins étrangères aux missions confiées ;", "de contourner les droits d'accès ou les dispositifs de sécurité ;", "de partager un compte utilisateur ou des identifiants d'accès."],
      suite: ["La Société veille à ce que les habilitations soient attribuées, révisées et retirées en fonction des besoins opérationnels et de l'évolution des fonctions. Dans le SIRH, chaque profil (salarié, manager, RH) n'accède qu'aux données de son périmètre et chaque consultation sensible est tracée."] },
    { titre: "Article 5 – Confidentialité", paragraphes: ["Toute donnée personnelle à laquelle un collaborateur accède dans le cadre de ses fonctions est considérée comme confidentielle, sauf disposition contraire.", "Le collaborateur s'interdit notamment :"], puces: [
      "de divulguer des informations à des personnes non habilitées ;", "de discuter de données personnelles dans des lieux publics ou en présence de personnes non autorisées ;", "de laisser des documents confidentiels visibles ou accessibles à des tiers ;",
      "de communiquer des informations personnelles via des canaux non sécurisés ;", "de conserver des données professionnelles après la cessation de ses fonctions, sauf autorisation."],
      suite: ["Cette obligation de confidentialité perdure après le départ du collaborateur de la Société."] },
    { titre: "Article 6 – Utilisation des outils informatiques et numériques", paragraphes: [
      "Les outils informatiques, logiciels, messageries, téléphones, réseaux, applications et espaces de stockage mis à disposition par la Société doivent être utilisés dans le respect des règles internes de sécurité et de confidentialité.", "Chaque collaborateur s'engage notamment à :"], puces: [
      "utiliser ses identifiants personnels et ne jamais les communiquer ;", "utiliser des mots de passe robustes et respecter les règles d'authentification de la Société ;", "verrouiller son poste de travail dès qu'il s'absente ;", "ne pas installer de logiciel ou d'application non autorisés ;",
      "ne pas stocker de données professionnelles sur des supports ou services personnels non autorisés ;", "vérifier les destinataires avant tout envoi de courriel contenant des données personnelles ;", "respecter les consignes relatives aux téléchargements, transferts, sauvegardes et impressions ;", "signaler toute suspicion de phishing, compromission ou anomalie de sécurité."],
      suite: ["L'utilisation des outils professionnels à des fins personnelles, lorsqu'elle est tolérée, doit rester raisonnable et respecter les règles internes ainsi que les exigences de sécurité."] },
    { titre: "Article 7 – Télétravail et mobilité", paragraphes: ["Dans le cadre du télétravail ou de déplacements professionnels, chaque collaborateur doit prendre les précautions nécessaires pour assurer la protection des données personnelles.", "Il doit notamment :"], puces: [
      "utiliser prioritairement les équipements et connexions sécurisés mis à disposition par la Société ;", "éviter les réseaux Wi-Fi publics non sécurisés ou utiliser les protections prescrites ;", "s'assurer que son environnement de travail ne permet pas à des tiers de consulter les données ;",
      "ne pas laisser son matériel professionnel sans surveillance ;", "protéger les documents papier transportés ;", "ne pas utiliser d'équipements personnels pour traiter des données professionnelles sans autorisation."] },
    { titre: "Article 8 – Transmission et partage des données", paragraphes: ["Toute transmission de données personnelles doit être justifiée par un besoin professionnel et réalisée auprès d'un destinataire habilité.", "Avant toute communication, le collaborateur doit vérifier :"], puces: [
      "l'identité et la légitimité du destinataire ;", "la pertinence des données communiquées ;", "le caractère sécurisé du moyen de transmission ;", "l'absence de données excessives ou non nécessaires."],
      suite: ["Toute transmission à un prestataire, partenaire ou tiers doit respecter les procédures définies par la Société et les exigences contractuelles applicables."] },
    { titre: "Article 9 – Conservation, archivage et destruction", paragraphes: ["Les données personnelles doivent être conservées conformément aux durées définies par la Société (voir le registre des traitements du SIRH) et aux obligations légales, réglementaires ou contractuelles applicables.", "Chaque collaborateur doit :"], puces: [
      "respecter les règles de classement et d'archivage ;", "supprimer ou restituer les données lorsque leur conservation n'est plus nécessaire et que les procédures le permettent ;", "ne pas créer d'archives personnelles ou de copies non autorisées ;", "assurer la destruction sécurisée des documents papier contenant des données personnelles."],
      suite: ["La destruction de données doit être réalisée selon les procédures internes afin d'éviter toute récupération ou divulgation non autorisée."] },
    { titre: "Article 10 – Données sensibles et données à risque", paragraphes: [
      "Les données relatives notamment à la santé, aux opinions, à la situation sociale, aux infractions ou à toute autre catégorie particulière de données font l'objet d'une vigilance renforcée.",
      "Leur accès, leur utilisation, leur partage et leur conservation doivent être strictement limités aux personnes habilitées et aux situations autorisées par la réglementation. Dans le SIRH, les signalements confidentiels (santé au travail) et les justificatifs médicaux ne sont lisibles que par la RH.",
      "Tout collaborateur ayant accès à de telles données doit appliquer les consignes spécifiques communiquées par la Société." ] },
    { titre: "Article 11 – Utilisation de l'intelligence artificielle", paragraphes: ["L'utilisation d'outils d'intelligence artificielle dans le cadre professionnel doit respecter les règles internes de la Société et la réglementation applicable.", "Il est interdit, sauf autorisation expresse et dans un environnement validé par la Société :"], puces: [
      "d'intégrer des données personnelles, confidentielles ou sensibles dans un outil d'IA public ;", "de transmettre des données clients, salariés, candidats ou partenaires à une IA non autorisée ;", "d'utiliser un outil d'IA pour prendre des décisions concernant une personne sans cadre défini et validation appropriée ;", "de diffuser des résultats générés par une IA contenant des données personnelles sans vérification préalable."],
      suite: ["Les collaborateurs doivent vérifier la fiabilité, la pertinence et la conformité des résultats produits par les outils d'IA. Toute retranscription d'entretien assistée par une IA requiert le consentement préalable et tracé de chaque participant, et le compte-rendu mentionne l'usage de l'IA."] },
    { titre: "Article 12 – Exercice des droits des personnes", paragraphes: ["Toute personne dont les données sont traitées par la Société dispose, selon les conditions prévues par la réglementation, de droits concernant ses données personnelles, notamment :"], puces: [
      "droit d'accès ;", "droit de rectification ;", "droit à l'effacement ;", "droit à la limitation du traitement ;", "droit d'opposition ;", "droit à la portabilité, lorsque applicable."],
      suite: [`Tout collaborateur recevant une demande relative à l'exercice de ces droits doit la transmettre sans délai au service compétent ou au Délégué à la protection des données (${DPO.email}), sans y répondre de manière improvisée. La Société répond dans un délai d'un mois (article 12 du RGPD). Chaque salarié peut aussi exercer ses droits depuis la page RGPD du portail, et saisir la CNIL.`] },
    { titre: "Article 13 – Incidents et violations de données", paragraphes: [`Tout collaborateur doit signaler immédiatement au DPO (${DPO.email}) et au service informatique tout incident ou suspicion d'incident susceptible d'affecter des données personnelles, notamment :`], puces: [
      "perte ou vol d'un ordinateur, téléphone ou support ;", "envoi d'un courriel à un mauvais destinataire ;", "accès non autorisé à un dossier ou à une application ;", "divulgation accidentelle ou malveillante ;", "cyberattaque, phishing ou compromission d'identifiants ;", "perte, altération ou destruction de données ;", "téléchargement ou extraction anormale de données."],
      suite: ["Le collaborateur ne doit pas chercher à dissimuler l'incident ni entreprendre des actions susceptibles de compromettre sa gestion.", "La Société évalue l'incident, met en œuvre les mesures nécessaires et détermine, le cas échéant, les obligations de notification auprès de la CNIL (dans les 72 heures, article 33 du RGPD) et d'information des personnes concernées."] },
    { titre: "Article 14 – Contrôles et responsabilités de la Société", paragraphes: ["La Société met en œuvre des mesures organisationnelles, techniques et humaines destinées à garantir la protection des données personnelles.", "Elle s'engage notamment à :"], puces: [
      "définir les règles et procédures internes ;", "limiter les accès aux données ;", "sensibiliser les collaborateurs ;", "sécuriser ses outils et systèmes d'information ;", "encadrer les prestataires ;", "gérer les incidents de sécurité ;", "tenir à jour la documentation relative à ses traitements ;", "informer les collaborateurs sur les traitements de leurs propres données personnelles."],
      suite: ["Les éventuels dispositifs de contrôle de l'activité des collaborateurs sont mis en œuvre dans le respect de la réglementation, du principe de proportionnalité, de la transparence et des obligations d'information et de consultation applicables (information préalable du CSE)."] },
    { titre: "Article 15 – Sanctions en cas de non-respect", paragraphes: [
      "Tout manquement à la présente charte est susceptible d'entraîner des mesures adaptées, conformément aux dispositions légales, réglementaires, conventionnelles et au règlement intérieur de la Société (article 7, sanctions disciplinaires).",
      "Selon la gravité des faits, les conséquences peuvent notamment inclure des mesures disciplinaires, sans préjudice d'éventuelles responsabilités civiles ou pénales.",
      "Toute sanction est mise en œuvre dans le respect des procédures applicables (article 8 du règlement intérieur, droits de la défense)." ] },
    { titre: "Article 16 – Entrée en vigueur et mise à jour", paragraphes: [
      `La présente charte (version ${VERSION_CHARTE.numero}) entre en vigueur à compter du ${frDate(VERSION_CHARTE.dateApplication)}, en même temps que le règlement intérieur auquel elle est annexée.`,
      "Elle est portée à la connaissance de l'ensemble des collaborateurs de la Société et peut faire l'objet de mises à jour en fonction de l'évolution des activités, des outils, des risques et de la réglementation.",
      "Les collaborateurs sont informés de toute modification substantielle de la charte." ] },
  ];
}
export const ENGAGEMENT = [
  "Je reconnais avoir pris connaissance de la présente charte de protection des données personnelles.",
  "Je m'engage à respecter ses dispositions, à appliquer les règles de confidentialité et de sécurité qui me sont communiquées et à signaler sans délai toute situation susceptible de compromettre la protection des données personnelles.",
];

/** Registre des traitements du SIRH (art. 30 du RGPD), version de démonstration. */
export const REGISTRE = [
  { traitement: "Gestion administrative du personnel (dossier salarié)", finalite: "Tenue du dossier, contrats, registre unique du personnel", base: "Contrat de travail et obligation légale", donnees: "Identité, coordonnées, contrat, poste, documents", duree: "Durée du contrat, puis archivage 5 ans après le départ" },
  { traitement: "Paie et déclarations sociales", finalite: "Calcul et versement de la rémunération, DSN", base: "Obligation légale", donnees: "Rémunération, NIR, coordonnées bancaires, absences", duree: "Bulletins : 5 ans (art. L3243-4) ; données de calcul : 5 ans" },
  { traitement: "Gestion des temps et des absences", finalite: "Planning, badgeages, congés, heures supplémentaires", base: "Obligation légale et contrat", donnees: "Horaires, badgeages, absences", duree: "3 ans (prescription des salaires, art. L3245-1)" },
  { traitement: "Recrutement", finalite: "Sélection des candidats", base: "Mesures précontractuelles", donnees: "CV, échanges, évaluations", duree: "Candidats non retenus : 2 ans après le dernier contact" },
  { traitement: "Formation et entretiens professionnels", finalite: "Développement des compétences, entretiens annuels", base: "Obligation légale et intérêt légitime", donnees: "Formations, évaluations, objectifs", duree: "Durée du contrat" },
  { traitement: "Entretiens retranscrits (visio)", finalite: "Compte-rendu d'entretien", base: "Consentement de chaque participant", donnees: "Transcription écrite (aucun fichier audio conservé)", duree: "Compte-rendu : durée du contrat ; transcription brute supprimée à la clôture" },
  { traitement: "Signalements confidentiels (santé au travail)", finalite: "Prévention des risques psychosociaux, traitement des alertes", base: "Obligation légale (art. L4121-1)", donnees: "Faits signalés, personnes concernées", duree: "2 mois après la clôture sans suite ; sinon jusqu'au terme de la procédure" },
  { traitement: "Prime mobilité", finalite: "Prise en charge des frais de transport", base: "Obligation légale et accord d'entreprise", donnees: "Adresse, distance, mode de transport", duree: "Durée du versement, puis 5 ans (pièces de paie)" },
  { traitement: "Journal d'audit (traçabilité)", finalite: "Sécurité, preuve des actions", base: "Intérêt légitime et obligation de sécurité (art. 32)", donnees: "Identifiant, action, date", duree: "6 mois à 1 an (recommandation CNIL)" },
];
