# Octopus · règles de gestion et sécurité

Décisions de gestion prises lot par lot (déplacées du README le 01/12/2026, texte inchangé).

## Règles de la GTA (décisions prises)
- **Jours ouvrés** : lundi au vendredi hors jours fériés (France métropolitaine, calculés sans table : Pâques, Ascension, Pentecôte...). Pas de demi-journées pour l'instant.
- **Soldes** : la déduction de CP ou de RTT se fait à la validation par le manager, avec un mouvement tracé. Une demande qui dépasse le solde disponible (solde moins les demandes déjà en attente) est refusée dès l'envoi.
- **Qui décide** : le manager direct de la personne ; l'administrateur RH pour tout le monde (et pour les personnes sans manager). Personne ne décide de sa propre demande.
- **Refus** : le motif est obligatoire. **Annulation** : seulement par le demandeur, tant que la demande est en attente.
- **Chevauchement** : refusé avec une autre demande en attente ou validée de la même personne.
- **Freelance** : pas de CP ni de RTT.
- **Confidentialité** : un manager voit « Absence » à la place de « Maladie » dans l'équipe et sur les fiches.
- **Date de référence** (Réglages, administrateur RH) : semaine et mois en cours, ancienneté, âge et historique de 12 mois partent de cette date.

## Règles de l'ADP (décisions prises)
- **Alertes** : calculées à la volée à partir des fiches et de la date de référence, jamais stockées ; seule leur prise en charge (traitée / ignorée) l'est. Visibles par les RH (tous) et les managers (leur équipe) ; un collaborateur n'en voit aucune.
- **Fin de contrat** (CDD, Stage, Alternance, Freelance) : alerte dans les 60 jours ; rouge sous 15 jours, orange sous 30, vert au-delà. Un contrat échu reste signalé en rouge 90 jours.
- **Période d'essai** (CDI uniquement) : Employé 2 mois, TAM 3 mois, Cadre 4 mois ; alerte dans les 30 jours avant la fin. Les durées viennent du CDC ; celles de « Cadre confirmé » et « Cadre dirigeant » sont une hypothèse (traitées comme Cadre) à vérifier.
- **Anniversaires d'ancienneté** : 1, 5, 10, 15 et 20 ans (CDI, CDD, Alternance), alerte dans les 60 jours.
- **Documents** : stockés en base (sauvegardés avec le reste). PDF, PNG, JPEG ou Word, 5 Mo maximum, type vérifié sur le contenu du fichier et non sur l'extension. Dépôt et suppression : RH. Lecture : RH et salarié concerné ; **un manager ne voit pas les documents de son équipe**.
- **Documents générés** (RH) : attestation de travail, attestation de salaire, confirmation de fin de période d'essai (CDI), notification de fin de contrat (contrat à terme). Archivés dans le dossier. L'identité de l'entreprise (en-tête, signataire) se règle dans Réglages.
- **Données de test** : les fins de contrat du fichier vont de 2023 à mars 2026 ; pour voir des alertes, régler la date de référence autour du 10/11/2025.

## Règles de la paie (décisions prises)
**Simulation pédagogique** : cotisations forfaitaires, non conformes à la législation réelle (CDC section 9).
- **Paramètres globaux** (Paie > Paramètres) : part salariale 22 %, part patronale 42 %, mutuelle 25 €, transport 40 €, ticket restaurant 9 € dont 60 % employeur, primes d'ancienneté par palier (3 ans : 1 %, 5 ans : 2 %, 10 ans : 3 %, 15 ans : 4 %). Valeurs initiales modifiables ; elles sont recopiées dans chaque période à la validation.
- **Qui est payé** : tous sauf les freelances (facturés, pas salariés), en poste, embauchés avant la fin du mois et dont le contrat n'est pas terminé avant le début du mois. **Limite : pas de prorata** pour une embauche ou une fin de contrat en cours de mois (mois complet).
- **Calcul** (formules du CDC) : brut de base = salaire × taux de temps de travail ; + prime d'ancienneté (% du brut de base) + transport + heures supplémentaires (salaire plein temps ÷ 151,67 × majoration × heures) + prime ponctuelle − absence non rémunérée (brut de base × jours ÷ jours ouvrés du mois). Net à payer = brut total − cotisations salariales − mutuelle. Coût employeur = brut total + cotisations patronales.
- **Tickets restaurant** : nombre = jours ouvrés du mois − absences non rémunérées. Ils figurent sur le bulletin à titre d'information ; **ils n'entrent ni dans le net ni dans le coût employeur**, pour suivre strictement les formules du CDC.
- **Absences non rémunérées** : saisies à la main ou importées de la GTA (demandes validées uniquement, jours ouvrés du mois ; l'import remplace la saisie des personnes concernées).
- **Validation** : une seule fois par période, de façon atomique ; elle génère tous les bulletins PDF et les archive dans les dossiers (catégorie « Bulletin de paie »). Une période validée est figée : ni variables, ni recalcul. Changer les paramètres ensuite ne modifie pas les bulletins existants.
- **Accès** : tout est réservé aux RH, sauf la consultation de ses propres bulletins (12 derniers, avec courbe du net) par le salarié. Un manager ne voit ni les bulletins ni la masse salariale de son équipe.
- **Masse salariale** : brut, coût employeur, net, répartition et moyenne par service, moyenne par classification, variation en % par rapport au mois précédent, histogramme sur 12 mois. Export CSV pour la comptabilité : séparateur « ; », virgule décimale, UTF-8 avec BOM, une ligne par bulletin.

## Règles des extensions (décisions prises)
- **Organigramme** : visible par tous les rôles (la structure n'est pas confidentielle, aucune donnée de salaire), mais seules les fiches du périmètre de la personne sont cliquables. Filtre par service : les personnes dont le manager est dans un autre service sont signalées avec leur manager externe. Les anomalies du fichier (manager inconnu, personne qui se gère elle-même, boucle) sont listées pour les RH et ne font disparaître personne.
- **Tableau de bord des effectifs** (RH) : répartition par contrat (camembert) et par service, pyramide des âges par tranche de 5 ans, ancienneté moyenne par service et par classification, taux de contrats précaires = (CDD + Stage + Alternance) ÷ effectif total, freelances compris. Export PDF.
- **Visites médicales** (RH) : seules les dates sont suivies. **Prochaine échéance = dernière visite + 5 ans**, quel que soit le type (hypothèse pédagogique : la vraie périodicité dépend du poste et du suivi). À planifier = échéance dans les 90 jours ; en retard = dépassée ; une personne sans visite saisie apparaît « Aucune visite ». Freelances exclus. Export CSV pour la médecine du travail (toutes les personnes qui ne sont pas à jour).
- **Saisie par substitution** (RH) : un administrateur saisit une absence à la place d'un collaborateur (jamais pour lui-même). Mêmes règles que la GTA, demande à valider par le manager, mention « saisie par substitution » côté manager et « saisie par les RH » côté salarié, et trace dans le journal d'audit. **Limite** : rien n'empêche un administrateur de décider lui-même une demande qu'il a saisie pour une personne sans manager.
- **Documents (CDC 8.3)** : en plus des attestations du lot 3, un avenant (modèle pré-rempli nom, poste, service) et une convocation à entretien préalable disciplinaire (modèle à compléter : faits, date, heure, lieu). Le rappel du délai de cinq jours ouvrables et du droit à l'assistance est à vérifier par un juriste.

## Sécurité : état actuel et limites connues
- Mots de passe chiffrés avec scrypt (sel aléatoire), jamais stockés en clair.
- Sessions signées (HMAC), cookie `httpOnly`. Le rôle est relu en base à chaque requête.
- Droits appliqués dans les requêtes côté serveur : une fiche hors périmètre est « introuvable ».
- `SESSION_SECRET` obligatoire en production (l'application refuse de démarrer sans).
- **Changement de mot de passe** (page `/compte`, tous les rôles) : ancien mot de passe vérifié, 10 caractères minimum avec lettre et chiffre, différent de l'actuel et du mot de passe initial. Avec `ENFORCE_PASSWORD_CHANGE=true`, un compte au mot de passe initial n'accède qu'à `/compte` (les API répondent 401).
- **Verrouillage** : 5 échecs en 15 minutes sur la même adresse bloquent les connexions pour cette adresse (même avec le bon mot de passe) jusqu'à la fin de la fenêtre. Compromis assumé : une personne malveillante peut empêcher un collaborateur de se connecter pendant 15 minutes.
- **En-têtes** : `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, HSTS en production ; `X-Powered-By` retiré.
- `npm audit` : 4 alertes modérées, toutes dans `drizzle-kit` (outil de développement, serveur de développement d'esbuild), sans effet en production. Correctif disponible seulement en changeant de version majeure : non appliqué.
- Limites restantes : pas de double authentification, pas de réinitialisation de mot de passe par e-mail (un administrateur RH ne peut pas non plus le faire pour l'instant), sessions non révocables avant 8 h, pas de limitation par adresse IP.

## Règles ajoutées au lot 6
- **Documents (CDC 8.1)** : chaque document porte une catégorie et une date du document (distincte de la date d'ajout). Catégorie « Justificatif médical » ajoutée (dépôt RH). Un manager peut déposer, pour son équipe directe et jamais pour lui-même, uniquement des Attestations, Diplômes et Autres, et ne voit que ce qu'il a lui-même déposé ; contrats, avenants, pièces d'identité, justificatifs médicaux et bulletins lui restent invisibles. Suppression : RH seulement.
- **Alertes (CDC 8.2)** : filtres par type et par urgence, cumulables avec les vues « à traiter » et « traitées ».
