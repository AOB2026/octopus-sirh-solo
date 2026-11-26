/**
 * Cahiers de recette (lot 79) : cas de test fonctionnels, rédigés pour être joués à la main par la MOA (recette utilisateur),
 * étape par étape, chacune notée OK ou KO. Chaque cas indique le profil, le module, le parcours automatisé équivalent (e2e)
 * et le résultat attendu de chaque étape. Le catalogue est versionné avec le code : il évolue avec l'application.
 */
export type Etape = { action: string; attendu: string };
export type CasRecette = { code: string; module: string; titre: string; profil: "RH" | "Manager" | "Salarié" | "Futur salarié"; prerequis: string; e2e: string; etapes: Etape[] };
export const STATUTS_RECETTE = { OK: "OK", KO: "KO", NT: "Non testé" } as const;
export type StatutRecette = keyof typeof STATUTS_RECETTE;

export const CAHIERS: CasRecette[] = [
  { code: "ADP-01", module: "Administration du personnel", titre: "Consulter et compléter un dossier salarié", profil: "RH", prerequis: "Base de démonstration chargée.", e2e: "adp.js", etapes: [
    { action: "Ouvrir Collaborateurs, rechercher « NOEL ».", attendu: "La liste se filtre ; Jean NOEL apparaît." },
    { action: "Ouvrir le dossier, onglet Synthèse.", attendu: "Matricule, contrat, ancienneté et manager sont affichés." },
    { action: "Onglet Documents : générer une attestation de travail.", attendu: "Le PDF est créé, avec le logo et le nom Nereis." },
    { action: "Télécharger le PDF.", attendu: "Le document s'ouvre et reprend les données du salarié." },
  ] },
  { code: "ENT-01", module: "Entrée", titre: "Du contrat à la création du salarié", profil: "RH", prerequis: "Une position à pourvoir.", e2e: "lot56.js", etapes: [
    { action: "Entrée > Positions à pourvoir : créer un contrat sur une position.", attendu: "Le contrat est créé au statut brouillon." },
    { action: "Envoyer le lien d'informations au futur salarié.", attendu: "Un lien et un courriel simulé sont affichés." },
    { action: "Rédiger le contrat : ajouter une clause de télétravail.", attendu: "La clause devient un article numéroté." },
    { action: "Prévisualiser et envoyer le contrat, faire valider puis signer.", attendu: "Le circuit avance à chaque étape ; le PDF signé est archivé." },
    { action: "Créer le profil salarié.", attendu: "Le salarié et son compte (mot de passe provisoire) sont créés ; il apparaît dans Comptes." },
  ] },
  { code: "GTA-01", module: "GTA", titre: "Badgeuse virtuelle", profil: "Salarié", prerequis: "Compte salarié de démonstration.", e2e: "lot59.js", etapes: [
    { action: "Se connecter, regarder l'accueil.", attendu: "La badgeuse affiche l'heure à la seconde et l'état du jour." },
    { action: "Cliquer sur « Badger mon entrée ».", attendu: "« Entrée enregistrée à HH:MM » ; le bouton devient « Badger ma sortie »." },
    { action: "Ouvrir le portail sur un autre appareil.", attendu: "Le même badgeage apparaît (mise à jour automatique)." },
    { action: "Badger la sortie une minute plus tard.", attendu: "Le temps badgé du jour s'affiche et ne défile plus." },
  ] },
  { code: "GTA-02", module: "GTA", titre: "Valider la GTA et l'envoyer en paie", profil: "RH", prerequis: "Mois terminé, badgeages de l'année chargés.", e2e: "lot59.js", etapes: [
    { action: "GTA > Anomalies et clôture : choisir le mois précédent.", attendu: "Les anomalies et les variables du mois sont listées." },
    { action: "Cliquer sur « Valider la GTA … et l'envoyer en paie ».", attendu: "Soit un succès (journées validées, période clôturée, salariés mis à jour en paie), soit la liste des corrections." },
    { action: "Ouvrir la période de paie du mois.", attendu: "Les heures supplémentaires venues de la GTA figurent dans les variables." },
  ] },
  { code: "PAI-01", module: "Paie", titre: "Saisie des variables en masse", profil: "RH", prerequis: "Période de paie complète en cours.", e2e: "lot58.js", etapes: [
    { action: "Paie > Saisie des variables : prime de 150 € pour un salarié.", attendu: "« enregistré(e) pour 1 salarié(s) » ; la prime apparaît au récapitulatif." },
    { action: "Saisie en masse : service RH, cocher les affichés, 3 heures supplémentaires.", attendu: "Le nombre de salariés mis à jour correspond à la sélection." },
    { action: "Saisir à nouveau la même prime avec 200 €.", attendu: "La prime est remplacée (pas de doublon)." },
    { action: "Saisir un montant nul.", attendu: "Message « Indiquez un montant positif »." },
  ] },
  { code: "PAI-02", module: "Paie", titre: "Écarts M / M-1 commentés", profil: "RH", prerequis: "Mois précédent validé.", e2e: "lot58.js", etapes: [
    { action: "Paie > Contrôles > Écarts M / M-1.", attendu: "Indicateurs du mois comparés au mois précédent ; écarts surlignés." },
    { action: "Lire l'explication d'un écart orange ou rouge.", attendu: "Les rubriques qui ont bougé sont listées (ex. nouvelle prime)." },
    { action: "Saisir un commentaire et valider.", attendu: "« Enregistré. » ; le commentaire est conservé au rechargement." },
  ] },
  { code: "PAI-03", module: "Paie", titre: "Bulletin clarifié et bulletin expliqué", profil: "Manager", prerequis: "Bulletin validé pour le manager.", e2e: "lot57.js", etapes: [
    { action: "Mon dossier > Historique rémunération : télécharger le PDF.", attendu: "Bulletin au format clarifié : bloc employeur, tableau salarié / employeur, net, impôt, cumuls, logo." },
    { action: "Ouvrir la « Version expliquée ».", attendu: "Une page « Comprendre mon bulletin » s'ajoute, avec les 5 étapes du brut au net." },
    { action: "Contrôler que les montants sont identiques au bulletin officiel.", attendu: "Brut, cotisations, impôt et net concordent." },
  ] },
  { code: "PAI-04", module: "Paie", titre: "DataLab en tableur", profil: "RH", prerequis: "Une période de paie complète.", e2e: "lot58.js", etapes: [
    { action: "Paie > Analyses > DataLab.", attendu: "Tableau une ligne par salarié, colonnes des totaux, ligne de total." },
    { action: "Filtrer par rubrique : une prime.", attendu: "Seule la colonne de la prime s'affiche, avec son total." },
    { action: "Trier par la colonne puis exporter en Excel.", attendu: "Le tri s'inverse au clic ; le fichier Excel reprend les filtres." },
  ] },
  { code: "COF-01", module: "Coffre-fort", titre: "Accès direct au coffre-fort", profil: "Salarié", prerequis: "Compte salarié.", e2e: "lot57.js", etapes: [
    { action: "Ouvrir son dossier, cliquer sur « Mon coffre-fort ».", attendu: "Le coffre s'ouvre sans nouvelle connexion." },
    { action: "Consulter la rubrique Bulletins de paie.", attendu: "Bulletins et bulletins « avec explications » sont listés." },
    { action: "Se déconnecter du coffre puis du portail, rouvrir /coffre.", attendu: "L'accès demande les identifiants personnels du coffre." },
  ] },
  { code: "REC-01", module: "Recrutement", titre: "IA Talents sur une offre", profil: "RH", prerequis: "Une offre reliée à une position.", e2e: "lot60.js", etapes: [
    { action: "Ouvrir une offre : la position reliée est affichée.", attendu: "Badge « Position POS-… » avec lien vers la fiche." },
    { action: "Cliquer sur « IA Talents ».", attendu: "Compétences recherchées tirées de l'offre et de la fiche de poste ; profils classés sur 100." },
    { action: "Filtrer : entretien positif, score minimum 40.", attendu: "Seuls les profils conformes restent ; chaque score est expliqué." },
    { action: "Exporter en PDF et en Excel.", attendu: "Les deux fichiers reprennent le tableau filtré." },
    { action: "Publier l'offre puis la diffuser sur LinkedIn.", attendu: "Référence « LINKEDIN-SIMU-… » et aperçu au format de l'API (simulation)." },
  ] },
  { code: "SEC-01", module: "Sécurité et RGPD", titre: "Droits par profil", profil: "Salarié", prerequis: "Comptes de démonstration.", e2e: "parcours-roles.js", etapes: [
    { action: "En salarié, ouvrir /paie.", attendu: "Accès refusé." },
    { action: "En salarié, ouvrir le dossier d'un autre salarié.", attendu: "Accès refusé ou informations limitées." },
    { action: "En RH, ouvrir Journal.", attendu: "Les actions de la recette sont tracées (badgeage, saisies, exports)." },
  ] },
  { code: "ENV-01", module: "Environnements", titre: "Recette distincte de la production", profil: "RH", prerequis: "Lien de recette.", e2e: "lot54.js", etapes: [
    { action: "Ouvrir l'adresse de recette (octopus-sirh-recette).", attendu: "Bandeau et menu ROUGES, mention RECETTE ; titre de l'onglet « [RECETTE] »." },
    { action: "Ouvrir l'adresse de production.", attendu: "Menu BLEU, sans bandeau de recette." },
    { action: "Modifier une donnée en recette.", attendu: "La production n'est pas modifiée." },
  ] },
];

export const casParCode = (code: string) => CAHIERS.find((c) => c.code === code);
export const nbEtapes = () => CAHIERS.reduce((n, c) => n + c.etapes.length, 0);

/** Synthèse d'une campagne : par cas et au total (OK, KO, non testé), taux d'avancement et de réussite. */
export function synthese(resultats: { cas: string; etape: number; statut: string }[]) {
  const m = new Map(resultats.map((r) => [`${r.cas}#${r.etape}`, r.statut]));
  const parCas = CAHIERS.map((c) => {
    const st = c.etapes.map((_, i) => (m.get(`${c.code}#${i + 1}`) ?? "NT") as StatutRecette);
    const ok = st.filter((s) => s === "OK").length, ko = st.filter((s) => s === "KO").length;
    return { code: c.code, titre: c.titre, module: c.module, ok, ko, nt: st.length - ok - ko, total: st.length, verdict: ko ? "KO" : ok === st.length ? "OK" : "En cours" };
  });
  const ok = parCas.reduce((n, c) => n + c.ok, 0), ko = parCas.reduce((n, c) => n + c.ko, 0), total = nbEtapes();
  return { parCas, ok, ko, nt: total - ok - ko, total, avancement: Math.round(((ok + ko) / total) * 100), reussite: ok + ko ? Math.round((ok / (ok + ko)) * 100) : 0 };
}
