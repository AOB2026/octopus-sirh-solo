/**
 * Traduction anglaise des écrans (correctif langue). Dictionnaire exact (texte affiché → anglais) et motifs.
 * Appliqué côté navigateur par <TraducteurPages /> quand la langue choisie est « en ».
 * Ne sont pas traduits : les données (noms, intitulés de postes, organismes), ni les textes juridiques longs (règlement intérieur, articles de loi).
 */
export const PAGES_EN: Record<string, string> = {
  // ── Communs
  "Filtrer": "Filter", "Rechercher": "Search", "Recherche": "Search", "Enregistrer": "Save", "Annuler": "Cancel", "Valider": "Approve", "Refuser": "Reject", "Ouvrir": "Open", "Voir": "View", "Modifier": "Edit", "modifier": "edit", "choisir": "choose",
  "Supprimer": "Delete", "Appliquer": "Apply", "Fermer": "Close", "Envoyer": "Send", "Télécharger": "Download", "Exporter en Excel": "Export to Excel", "Exporter en PDF": "Export to PDF", "Exporter en CSV": "Export to CSV", "Exporter (.ics)": "Export (.ics)",
  "Date": "Date", "Type": "Type", "Statut": "Status", "Motif": "Reason", "Décision": "Decision", "Service": "Department", "Contrat": "Contract", "Durée :": "Duration:", "Jours": "Days", "jour": "day", "jours": "days", "ouvré": "working", "Domaine": "Field", "Organisme": "Provider", "Origine": "Source",
  "En cours": "In progress", "Validée": "Approved", "Refusée": "Rejected", "Annulée": "Cancelled", "en attente": "pending", "En attente": "Pending", "à valider": "to approve", "À valider": "To approve", "à traiter": "to process", "Actif": "Active",
  "Non renseigné": "Not provided", "Non renseignée": "Not provided", "Non déclaré": "Not declared", "Aucune": "None", "Aucun": "None", "personne": "person", "demande": "request", "absence": "absence", "formation": "training", "résultat": "result",
  "Commentaire (facultatif)": "Comment (optional)", "(facultatif)": "(optional)", "Précision (facultatif)": "Details (optional)", "Tableau (défilement horizontal possible)": "Table (horizontal scrolling available)",
  "Vous n'avez pas accès à cette page.": "You do not have access to this page.", "← Retour à l'accueil": "← Back to home", "← Retour à la liste": "← Back to the list", "depuis le": "since", "avant le": "before", "Publié le": "Published on", "au lieu de": "instead of", "/ mois": "/ month", "site officiel ↗": "official website ↗",
  "Tous les services": "All departments", "Tous les contrats": "All contracts", "Tous les statuts": "All statuses", "Tous les types": "All types", "Tous les domaines": "All fields", "Tous les organismes": "All providers", "Toute l'entreprise": "Whole company",
  "présentiel": "on-site", "distanciel": "remote", "mixte": "blended", "CDI": "Permanent contract", "CDD": "Fixed-term contract", "Stage": "Internship", "Alternance": "Work-study",
  "Lun": "Mon", "Mar": "Tue", "Mer": "Wed", "Jeu": "Thu", "Ven": "Fri", "Sam": "Sat", "Dim": "Sun",
  "lundi": "Monday", "mardi": "Tuesday", "mercredi": "Wednesday", "jeudi": "Thursday", "vendredi": "Friday", "samedi": "Saturday", "dimanche": "Sunday",
  "janvier": "January", "février": "February", "mars": "March", "avril": "April", "mai": "May", "juin": "June", "juillet": "July", "août": "August", "septembre": "September", "octobre": "October", "novembre": "November", "décembre": "December",
  "Bonjour": "Hello", "Français": "French", "English": "English",

  // ── Volet droit
  "Replier le volet": "Collapse panel", "Déplier le volet": "Expand panel", "Volet d'informations": "Information panel", "Mon planning": "My schedule", "Mon calendrier": "My calendar", "Actualités": "News", "Offres du CSE": "Works council offers",
  "Toutes les actualités": "All news", "Toutes les offres": "All offers", "Besoin d'aide ?": "Need help?", "Trouver de l'aide ou alerter la RH": "Find help or alert HR",
  "Stress, épuisement, harcèlement : vous n'êtes pas seul(e). Écoute 24 h/24 au": "Stress, burnout, harassment: you are not alone. 24/7 helpline:",
  "Actualités : élément précédent": "News: previous item", "Actualités : élément suivant": "News: next item", "Offres du CSE : élément précédent": "Works council offers: previous item", "Offres du CSE : élément suivant": "Works council offers: next item",
  "Repos": "Rest day", "Jour férié": "Public holiday", "férié": "holiday", "Pas de planning pour ce compte.": "No schedule for this account.",
  "Postes internes ouverts": "Internal job openings", "Actualités de l'entreprise": "Company news", "Séminaires et événements": "Seminars and events", "Sécurité (référents incendie, secouristes)": "Safety (fire wardens, first aiders)", "Formations à venir": "Upcoming training",
  "Aucune actualité : vérifiez vos abonnements dans les paramètres.": "No news: check your subscriptions in the settings.",

  // ── Accueil
  "Mon espace": "My space", "Accès rapides": "Quick access", "Mon dossier": "My file", "Mes informations, documents et bulletins de paie.": "My information, documents and payslips.",
  "Poser un congé, suivre mes demandes et mes soldes.": "Request leave, track my requests and balances.", "Qui fait quoi dans l'entreprise.": "Who does what in the company.", "Vos absences, formations et entretiens.": "Your absences, training and reviews.",
  "Congés payés disponibles": "Paid leave available", "RTT disponibles": "RTT days available", "en attente de validation": "awaiting approval", "absence validée à venir": "upcoming approved absence", "Poser une absence": "Request an absence",
  "Entretiens à traiter": "Reviews to handle", "À signer": "To sign", "À conduire": "To conduct", "Demandes à traiter": "Requests to handle", "Traiter les demandes": "Handle requests", "Habilitations à renouveler": "Certifications to renew", "À renouveler": "To renew",
  "À venir dans les 14 jours": "Coming up in the next 14 days", "Entretiens de recrutement cette semaine": "Job interviews this week", "suivie": "tracked", "alerte": "alert", "urgente": "urgent",

  // ── Absences, équipe, calendrier
  "Mes absences": "My absences", "Absences de mon équipe": "My team's absences", "Absences de l'entreprise": "Company absences", "Absences": "Absences", "Nouvelle demande": "New request", "Envoyer la demande": "Send request", "Type d'absence": "Absence type",
  "Congés payés": "Paid leave", "RTT": "RTT (reduced working time)", "Maladie": "Sick leave", "Formation": "Training", "Absence non rémunérée": "Unpaid leave", "Autre": "Other", "Autre absence": "Other absence",
  "(week-ends et jours fériés exclus)": "(weekends and public holidays excluded)", "· Solde disponible :": "· Available balance:", "Historique des 12 derniers mois": "Last 12 months",
  "Mon équipe": "My team", "Suivi des absences": "Absence tracking", "Aucune demande en attente.": "No pending request.", "Qui est absent cette semaine ?": "Who is away this week?", "Personne n'est absent.": "Nobody is away.",
  "Jours d'absence ce mois-ci": "Absence days this month", "Aucune absence validée ce mois-ci.": "No approved absence this month.", "solde moyen de congés payés": "average paid leave balance", "solde moyen de RTT": "average RTT balance", "cette semaine": "this week",
  "Calendrier": "Calendar", "Afficher": "Show", "Entretiens annuels": "Annual reviews", "Entretiens de recrutement": "Job interviews", "Événements RH (ancienneté, fins d'essai et de contrat)": "HR events (seniority, end of probation and contract)",
  "Entretien annuel": "Annual review", "Recrutement": "Recruitment", "Événement RH": "HR event", "Période affichée :": "Displayed period:", "Agenda de": "Agenda for", "Aucun événement ce mois-ci.": "No event this month.", "Mois précédent": "Previous month", "Mois suivant": "Next month", "Agenda du mois": "Month agenda",
  "Toutes les localisations": "All locations", "Toutes les CSP": "All job categories", "Localisation": "Location", "Catégorie socioprofessionnelle": "Job category",

  // ── Profil, paramètres
  "Mon profil": "My profile", "Paramètres (langue, photo, alertes)": "Settings (language, photo, alerts)", "Mon dossier complet": "My full file", "Mes données personnelles": "My personal data", "E-mail professionnel": "Work e-mail", "Date de naissance": "Date of birth",
  "Adresse": "Address", "Téléphone": "Phone", "E-mail personnel": "Personal e-mail", "Situation familiale": "Marital status", "Mode de déplacement": "Commuting mode", "Mes contacts RH": "My HR contacts", "Poser une question à Octo": "Ask Octo a question", "Mon manager": "My manager",
  "Une donnée a changé ? Faites une déclaration dans « Démarches RH » : la RH la valide puis met votre dossier à jour.": "Has something changed? Submit a declaration in \"HR requests\": HR approves it and updates your file.",
  "Paramètres et compte": "Settings and account", "Mes paramètres": "My settings", "Langue de l'interface": "Interface language", "Photo de profil": "Profile photo", "Choisir une image": "Choose an image", "Alertes du volet « Actualités »": "\"News\" panel alerts",
  "Enregistrer mes paramètres": "Save my settings", "Changer de mot de passe": "Change password", "Mot de passe actuel": "Current password", "Nouveau mot de passe (10 caractères minimum, lettres et chiffres)": "New password (at least 10 characters, letters and digits)", "Confirmation": "Confirmation", "Changer le mot de passe": "Change password",
  "L'anglais s'applique au menu et aux écrans ; les données (noms, postes) et les textes juridiques restent en français.": "English applies to the menu and screens; data (names, job titles) and legal texts stay in French.",

  // ── Dossier collaborateur
  "Rubriques du dossier": "File sections", "Synthèse": "Overview", "Historique carrière": "Career history", "Historique rémunération": "Pay history", "Congés et présence": "Leave and attendance", "Infos personnelles": "Personal information", "Documents": "Documents", "Compétences et évolution": "Skills and development", "Performance": "Performance",
  "Numéro (matricule)": "Employee number", "E-mail": "E-mail", "Âge": "Age", "Date d'embauche": "Hire date", "Fin de contrat": "Contract end", "Classification": "Grade", "Temps de travail": "Working time", "Manager": "Manager", "Établissement": "Site", "Société · BU": "Company · BU", "Cycle horaire": "Work schedule",
  "Solde de congés payés": "Paid leave balance", "Solde de RTT": "RTT balance", "Nom de naissance": "Birth name", "Nom d'usage": "Used name", "Personne à prévenir": "Emergency contact", "Enfants": "Children",
  "Salaire brut mensuel de base": "Base gross monthly salary", "Salaire brut annuel (base × 12)": "Gross annual salary (base × 12)", "Aucun bulletin sur les 12 derniers mois.": "No payslip in the last 12 months.", "Mes temps": "My time records",
  "Absences des 12 derniers mois": "Absences over the last 12 months", "Chaque semaine": "Every week", "en cours": "current", "Cycle initial selon le contrat": "Initial schedule according to the contract", "Embauche": "Hiring", "Compétences clés": "Key skills", "Visite médicale": "Medical check-up",
  "Standard 35 h (lundi au vendredi)": "Standard 35 h (Monday to Friday)",

  // ── Démarches RH, déclarations
  "Démarches RH": "HR requests", "Demandez une attestation ou adressez une demande aux RH ; suivez ici leur traitement.": "Request a certificate or send a request to HR; track its processing here.",
  "Un changement de nom, de RIB, d'adresse, une naissance, un mariage ?": "A change of name, bank details, address, a birth, a marriage?", "Déclarer un changement de situation": "Declare a change in circumstances", "Déclarer un changement": "Declare a change",
  "Que souhaitez-vous demander ?": "What would you like to request?", "Attestation de travail": "Employment certificate", "Attestation de salaire": "Salary certificate", "Autre demande": "Other request", "Mes demandes": "My requests",
  "Document attestant de votre emploi dans l'entreprise (banque, bailleur, administration).": "Document certifying your employment (bank, landlord, administration).", "Vous n'avez fait aucune demande pour l'instant.": "You have not made any request yet.",
  "← Démarches RH": "← HR requests", "Nouvelle déclaration": "New declaration", "Que souhaitez-vous déclarer ?": "What would you like to declare?", "Changement de nom d'usage": "Change of used name", "Changement de coordonnées bancaires (RIB)": "Change of bank details",
  "Changement d'adresse": "Change of address", "Naissance ou adoption d'un enfant": "Birth or adoption of a child", "Changement de situation familiale": "Change of marital status", "Téléphone, e-mail personnel, personne à prévenir": "Phone, personal e-mail, emergency contact",
  "Votre adresse sert aux courriers, au bulletin de paie et à la prime mobilité.": "Your address is used for letters, payslips and the mobility allowance.", "Adresse (numéro et rue)": "Address (number and street)", "Code postal": "Postcode", "Ville": "City", "Date du déménagement": "Moving date",
  "Justificatif de domicile": "Proof of address", "Envoyer ma déclaration": "Send my declaration", "Mes déclarations": "My declarations", "Aucune déclaration pour l'instant.": "No declaration yet.", "En attente de validation RH": "Awaiting HR approval", "Validée et appliquée": "Approved and applied",

  // ── Formation, performance
  "Catalogue des formations internes et externes. Choisissez une session pour demander votre inscription.": "Internal and external training catalogue. Choose a session to request enrolment.",
  "Toutes durées": "Any duration", "7 h maximum": "7 h maximum", "14 h maximum": "14 h maximum", "21 h maximum": "21 h maximum", "40 h maximum": "40 h maximum", "Prochaine session": "Next session", "Sections de la formation": "Training sections", "Rechercher une formation": "Search for a training course", "Durée maximale": "Maximum duration",
  "Mes entretiens": "My reviews", "Entretien annuel d'évaluation": "Annual performance review", "Entretiens et performance": "Reviews and performance", "Échéance": "Deadline", "À préparer": "To prepare", "Conforme aux attentes": "Meets expectations", "Sections des entretiens et de la performance": "Review and performance sections",

  // ── Mobilité
  "Prime mobilité": "Mobility allowance", "Ma situation": "My situation", "Choix en vigueur": "Current choice", "Aucun choix validé.": "No approved choice.", "Trajet": "Commute", "Déclarer mon adresse": "Declare my address", "Simuler et choisir": "Simulate and choose",
  "Adresse non renseignée ou distance indisponible : saisissez la distance ci-dessous.": "Address not provided or distance unavailable: enter the distance below.",
  "Transports en commun (RATP, RER, bus)": "Public transport (metro, RER, bus)", "Train (TER, Transilien hors Navigo)": "Train (regional, outside Navigo)", "Voiture personnelle": "Personal car", "Vélo": "Bicycle", "Vélo à assistance électrique": "E-bike", "À pied": "On foot",
  "Distance domicile-travail (aller, km)": "Home-work distance (one way, km)", "Jours travaillés sur site par mois": "Days on site per month", "Forfait Navigo": "Navigo pass", "Toutes zones": "All zones", "Zones 2-3": "Zones 2-3", "Zones 3-4": "Zones 3-4", "Zones 4-5": "Zones 4-5",
  "Détail :": "Details:", "Remboursement Navigo (50 %)": "Navigo reimbursement (50%)", "remboursement exonéré": "tax-exempt reimbursement", "exonéré": "tax-exempt", "soumis à cotisations": "subject to contributions", "Total mensuel": "Monthly total", "frais estimés :": "estimated costs:",
  "Envoyer mon choix au manager": "Send my choice to my manager", "kg CO₂ par an": "kg CO₂ per year", "· prime verte": "· green bonus", "Prime verte mobilité douce": "Green soft-mobility bonus", "Énergie": "Energy", "Consommation (L/100 km)": "Consumption (L/100 km)",
  "Choix à valider": "Choices to approve", "Motif (si refus)": "Reason (if rejected)", "Valorisation RSE (choix validés)": "CSR reporting (approved choices)", "Salariés couverts": "Employees covered", "Mobilité douce": "Soft mobility", "Budget mensuel": "Monthly budget", "Historique de mes choix": "My choice history",
  "valeur de repli (source indisponible)": "fallback value (source unavailable)",

  // ── Bien-être
  "Santé et bien-être au travail": "Workplace health and well-being", "Santé et bien-être": "Health and well-being", "En cas de danger immédiat": "In case of immediate danger", ", appelez le": ", call", ", 24 h/24, gratuit.": ", 24/7, free of charge.",
  ". Si vous pensez au suicide, ou si vous êtes inquiet pour quelqu'un :": ". If you are thinking about suicide, or are worried about someone:", "Trouver une écoute": "Find someone to talk to", "Urgences : SAMU 15 ou numéro européen 112": "Emergencies: SAMU 15 or European number 112",
  "Danger immédiat pour vous ou pour une autre personne.": "Immediate danger to you or someone else.", "Idées suicidaires, ou inquiétude pour un proche ou un collègue. Des professionnels du soin répondent.": "Suicidal thoughts, or worried about a relative or colleague. Healthcare professionals answer.",
  "24 h/24, 7 j/7, gratuit": "24/7, free", "24 h/24, 7 j/7, gratuit et anonyme": "24/7, free and anonymous", "Croix-Rouge écoute": "Red Cross listening line", "Besoin de parler : stress, solitude, épuisement, violence.": "Need to talk: stress, loneliness, burnout, violence.",
  "Lundi au vendredi 9 h-19 h, week-end 12 h-18 h, gratuit et anonyme": "Monday to Friday 9am-7pm, weekends 12pm-6pm, free and anonymous", "ARS Île-de-France : santé mentale": "ARS Île-de-France: mental health",
  "Trouver une consultation, un centre médico-psychologique ou une ligne d'écoute près de chez vous.": "Find a consultation, a mental health centre or a helpline near you.", "Site d'information": "Information website", "Violences sexistes et sexuelles, y compris au travail.": "Sexist and sexual violence, including at work.",
  "Médecine du travail (service de prévention et de santé au travail)": "Occupational health service", "Sur rendez-vous, demande possible à tout moment": "By appointment, can be requested at any time",
  "Signaler une situation à la RH (confidentiel)": "Report a situation to HR (confidential)", "Votre message est lu uniquement par l'équipe RH. Il n'est pas transmis à votre manager. Vous êtes protégé(e) si vous signalez de bonne foi.": "Your message is read only by the HR team. It is not passed on to your manager. You are protected if you report in good faith.",
  "Situation": "Situation", "Harcèlement moral": "Moral harassment", "Harcèlement sexuel ou agissement sexiste": "Sexual harassment or sexist behaviour", "Autre situation de souffrance au travail": "Other distress at work", "Vous êtes": "You are", "concerné(e)": "affected", "témoin": "a witness",
  "Que se passe-t-il ? (faits, dates, lieux)": "What is happening? (facts, dates, places)", "Personne(s) mise(s) en cause (facultatif)": "Person(s) involved (optional)", "Je souhaite être recontacté(e) par la RH": "I would like HR to contact me", "Envoyer à la RH": "Send to HR", "Cadre légal": "Legal framework",
  "Signaler la détresse d'un membre de mon équipe": "Report distress of a team member", "Prévenir la RH": "Alert HR", "Personne concernée": "Person concerned", "Ce que vous avez observé": "What you observed", "Mes signalements": "My reports",

  // ── Actualités, CSE, coffre, application, règlement, Octo
  "Actualités internes": "Internal news", "Vos abonnements :": "Your subscriptions:", "Modifier mes alertes": "Edit my alerts", "← Toutes les actualités": "← All news", "Publier une actualité": "Publish news",
  "Tarifs réservés aux salariés. Catalogue fictif de démonstration : en production, il viendrait de la plateforme du CSE.": "Employee-only prices. Fictitious demo catalogue: in production, it would come from the works council platform.",
  "Parcs d'attraction": "Theme parks", "Concerts": "Concerts", "Dîners-spectacles": "Dinner shows", "Musées et expositions": "Museums and exhibitions", "Matchs et sport": "Matches and sport", "Coffrets cadeaux": "Gift boxes", "Valable jusqu'au": "Valid until", ". Commande auprès du CSE.": ". Order from the works council.",
  "Coffre-fort numérique": "Digital vault", "Un espace personnel et sécurisé,": "A personal and secure space,", "séparé du SIRH": "separate from the HRIS", "Activer mon coffre-fort": "Activate my vault", "Mon e-mail personnel": "My personal e-mail", "Recevoir mon lien d'activation": "Receive my activation link",
  ", où sont déposés vos bulletins de paie, contrats et suivi des visites médicales. Vous vous y connectez avec votre": ", where your payslips, contracts and medical check-up records are stored. You sign in with your", ": vous gardez l'accès après votre départ de l'entreprise.": ": you keep access after leaving the company.", "e-mail personnel": "personal e-mail",
  "Mon coffre-fort est activé": "My vault is activated", "Ouvrir mon coffre-fort ↗": "Open my vault ↗", "Déposer mes nouveaux documents": "Upload my new documents",
  "Application mobile": "Mobile app", "1. Scannez avec votre téléphone": "1. Scan with your phone", "2. Installez": "2. Install", "Ouvrez le lien du QR code dans Safari.": "Open the QR code link in Safari.", "Touchez le bouton Partager.": "Tap the Share button.",
  "Choisissez « Sur l'écran d'accueil », puis « Ajouter ».": "Choose \"Add to Home Screen\", then \"Add\".", "Ouvrez le lien du QR code dans Chrome.": "Open the QR code link in Chrome.", "Touchez « Installer l'application » (ou menu ⋮ → « Ajouter à l'écran d'accueil »).": "Tap \"Install app\" (or menu ⋮ → \"Add to Home screen\").",
  "Cet appareil": "This device", "Sur ordinateur, l'installation se fait depuis l'icône d'installation de la barre d'adresse (Chrome, Edge).": "On a computer, install from the install icon in the address bar (Chrome, Edge).", "Votre coffre-fort sur mobile": "Your vault on mobile",
  "Accès avec vos identifiants personnels, y compris après votre départ.": "Access with your personal credentials, even after you leave.", "Installer l'application sur cet appareil": "Install the app on this device",
  "Règlement intérieur": "Internal rules", "Télécharger le PDF signé": "Download the signed PDF", "Signé électroniquement par": "Electronically signed by", "J'ai pris connaissance du règlement intérieur": "I have read the internal rules",
  "Octo, votre assistant RH": "Octo, your HR assistant", "Octo, assistant RH": "Octo, HR assistant", "Votre question": "Your question", "Posez votre question… (ex. combien de RTT me reste-t-il ?)": "Ask your question… (e.g. how many RTT days do I have left?)",
  "Combien de congés payés me reste-t-il ?": "How much paid leave do I have left?", "Combien de RTT ai-je ?": "How many RTT days do I have?", "Quel est mon contrat ?": "What is my contract?", "Quel est mon dernier net à payer ?": "What was my last net pay?",
  "Quels sont mes horaires cette semaine ?": "What are my hours this week?", "Ai-je fait des heures supplémentaires ce mois-ci ?": "Did I work overtime this month?", "Combien de jours pour un mariage ?": "How many days off for a wedding?", "La pause est-elle payée ?": "Is the break paid?",
  "Qu'est-ce que la prime annuelle ?": "What is the annual bonus?", "Quand est ma prochaine visite médicale ?": "When is my next medical check-up?",

  // ── Reporting (lot 59)
  "Mes rapports": "My reports", "Créer un nouveau rapport": "Create a new report", "Partagés avec moi": "Shared with me", "1. Colonnes du rapport": "1. Report columns", "2. Population et filtres": "2. Population and filters", "3. Date ou période des données": "3. Data date or period", "4. Enregistrer le rapport": "4. Save the report",
  "Prévisualiser": "Preview", "Enregistrer le rapport": "Save report", "Enregistrer les modifications": "Save changes", "Enregistrer comme nouveau rapport": "Save as a new report", "Supprimer le rapport": "Delete report", "Régénérer": "Regenerate", "Dupliquer": "Duplicate", "Dupliquer ce rapport": "Duplicate this report",
  "Titre du rapport": "Report title", "Description (facultatif)": "Description (optional)", "Informations à afficher": "Information to display", "Aperçu": "Preview", "Données au": "Data as at", "Période du": "Period from", "Population": "Population", "Tout cocher": "Select all", "Tout décocher": "Clear all", "Privé": "Private", "Dernier export": "Last export",
  // ── Entretien (lot 58)
  "Entretien et compte-rendu": "Meeting and minutes", "Enregistrement et compte-rendu": "Recording and minutes", "Proposer l'enregistrement": "Propose recording", "Demander l'accord des participants": "Ask participants for consent",
  "Accords à l'enregistrement et à la retranscription": "Consent to recording and transcription", "Horodatage": "Timestamp", "Accepte": "Accepts", "Refuse": "Refuses",
  "Votre décision": "Your decision", "Modifier ma décision": "Change my decision", "J'accepte l'enregistrement et la retranscription": "I accept recording and transcription", "Je refuse": "I refuse", "Je retire mon accord": "I withdraw my consent",
  "Pendant l'entretien": "During the meeting", "Arrêter la captation": "Stop recording", "Démarrer la captation": "Start recording", "Reprendre la captation": "Resume recording", "Suspendre la captation": "Pause recording",
  "Terminer l'entretien et préparer le compte-rendu": "End the meeting and prepare the minutes", "Compte-rendu (modifiable)": "Minutes (editable)", "Télécharger en Word (.docx)": "Download as Word (.docx)", "Enregistrer le compte-rendu": "Save the minutes",
  "Finaliser et envoyer pour prise de connaissance": "Finalise and send for acknowledgement", "Compte-rendu": "Minutes", "Prises de connaissance": "Acknowledgements", "J'ai pris connaissance de ce compte-rendu": "I have read these minutes", "Ouvrir le PDF": "Open the PDF", "Version Word": "Word version", "Mentions": "Notices",
  "Points abordés": "Topics discussed", "Bilan et réussites de la période": "Review and achievements", "Difficultés rencontrées": "Difficulties encountered", "Objectifs fixés": "Objectives set", "Besoins de formation et d'accompagnement": "Training and support needs", "Souhaits d'évolution": "Career wishes", "Conclusions et suites à donner": "Conclusions and next steps", "Commentaires du collaborateur": "Employee comments",
  // ── Rendez-vous
  "Rendez-vous": "Appointments", "Proposer un rendez-vous": "Propose an appointment", "À répondre": "To answer", "Organisés par moi": "Organised by me", "Mes rendez-vous": "My appointments", "Aucune proposition en attente.": "No pending proposal.",
  "Choisissez votre créneau": "Choose your time slot", "Votre rendez-vous": "Your appointment", "Envoyer ma réponse": "Send my answer", "Participants": "Participants", "Personne": "Person", "Réponse": "Answer", "Créneau": "Time slot", "Commentaire": "Comment", "Historique": "History",
  "Modifier le rendez-vous": "Edit the appointment", "Reporter (proposer de nouveaux créneaux)": "Postpone (propose new time slots)", "Supprimer le rendez-vous": "Delete the appointment", "Enregistrer et prévenir les participants": "Save and notify participants", "Reporter et prévenir les participants": "Postpone and notify participants", "Supprimer et prévenir les participants": "Delete and notify participants",
  "Valider les créneaux choisis": "Approve the chosen time slots", "Valider ce créneau pour tous": "Approve this slot for everyone", "Envoyer la proposition": "Send the proposal", "Créneaux proposés": "Proposed time slots", "Ajouter un créneau": "Add a time slot", "Objet": "Subject", "Modalité": "Format", "Organisation": "Organisation",
  "Sur place": "On site", "En visio": "Video call", "Par téléphone": "By phone", "Visioconférence": "Video conference", "Rejoindre la visio ↗": "Join the video call ↗", "Confirmé": "Confirmed", "Créneau choisi": "Slot chosen", "Aucun créneau ne convient": "No slot suits me", "Aucun ne convient": "None suits me", "Indiquer mes disponibilités": "Give my availability",
  "Rendez-vous RH": "HR appointment", "Point projet": "Project meeting", "Réunion d'équipe": "Team meeting", "Entretien individuel": "One-to-one meeting", "En attente des réponses": "Awaiting answers", "À valider par l'organisateur": "To be approved by the organiser",
  // ── RGPD
  "Charte des données": "Data charter", "Mes droits": "My rights", "Contact DPO": "Contact the DPO", "Protection des données personnelles (RGPD)": "Personal data protection (GDPR)", "Charte": "Charter", "Registre des traitements": "Record of processing", "Réglementation": "Regulations",
  "Charte de protection des données personnelles": "Personal data protection charter", "Mes droits sur mes données": "My rights over my data", "Registre des traitements du SIRH": "HRIS record of processing activities", "Télécharger la charte (PDF)": "Download the charter (PDF)",
  "Signer électroniquement la charte": "Sign the charter electronically", "Lu et approuvé": "Read and approved", "Télécharger mes données (JSON)": "Download my data (JSON)", "Corriger une donnée (déclaration)": "Correct my data (declaration)", "Envoyer ma demande au DPO": "Send my request to the DPO", "Droit à exercer": "Right to exercise", "Lire la charte": "Read the charter",
  "Traitement": "Processing", "Finalité": "Purpose", "Base légale": "Legal basis", "Données": "Data", "Durée de conservation": "Retention period",
  // ── Organigramme, notifications, GTA
  "Organigramme": "Organisation chart", "Nom, matricule, manager, service, société…": "Name, employee number, manager, department, company…", "Société": "Company", "Toutes": "All",
  "Notifications": "Notifications", "Vous êtes à jour.": "You are up to date.", "Tout marquer comme lu": "Mark all as read", "Aucune notification pour le moment. Vous serez prévenu ici des demandes à traiter et des décisions qui vous concernent.": "No notifications yet. You will be notified here of requests to handle and decisions that concern you.",
  "Gestion des temps": "Time management", "Journée salarié": "Employee day", "Salarié et date": "Employee and date", "← Jour précédent": "← Previous day", "Jour suivant →": "Next day →", "Jour précédent": "Previous day", "Jour suivant": "Next day", "Présence": "Attendance", "Entrée": "Clock-in", "Sortie": "Clock-out",
  "Planning prévu": "Planned schedule", "Temps réalisés": "Time worked", "Temps validé": "Approved time", "Absences et consignes": "Absences and instructions", "Aucune absence ce jour.": "No absence on this day.", "Variables saisies": "Entered variables", "Aucune variable saisie.": "No variable entered.",
  "Aucune consigne.": "No instructions.", "Aucune anomalie.": "No anomaly.", "Voir le détail du calcul": "Show calculation details", "Historique des modifications": "Change history", "Compteurs de la journée": "Day counters", "Sans anomalie": "No anomaly", "Départ anticipé": "Early departure", "Heures sup. (semaine)": "Overtime (week)", "Solde CP": "Paid leave balance", "Solde RTT": "RTT balance",
  "Simuler d'autres badgeages (sans enregistrer)": "Simulate other clock-ins (without saving)", "badgeuse": "time clock",
};

/** Motifs pour les textes composés (nombre, nom). */
export const MOTIFS_EN: [RegExp, string][] = [
  [/^· (\d+) rattachés?$/, "· $1 direct report(s)"],
  [/^Replier ou déplier l'équipe de (.+)$/, "Collapse or expand $1's team"],
  [/^Mes collègues \($/, "My colleagues ("],
  [/^Poste ouvert : (.+)$/, "Open position: $1"],
  [/^(\d+(?:,\d+)?) € au lieu de (\d+(?:,\d+)?) € · (.+)$/, "€$1 instead of €$2 · $3"],
  [/^Aujourd'hui · (.+)$/, "Today · $1"], [/^Demain · (.+)$/, "Tomorrow · $1"],
  [/^Absence : (.+)$/, "Absence: $1"], [/^Formation : (.+)$/, "Training: $1"],
  [/^(\d+) non lues?\.$/, "$1 unread."],
];
