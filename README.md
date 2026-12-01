# Octopus · SIRH pédagogique

SIRH de l'entreprise fictive **Nereis** (grande distribution, convention collective IDCC 2216) : GTA, administration du personnel, paie, formation, recrutement, entretiens et performance, pilotage direction, exports, calendrier d'équipe, centre de documents, journal d'activité, démarches RH en libre-service et offboarding.
Projet de groupe du Master 2 SIRH (Université Paris 1) : David Rousseau, Amadou Oury Bah, Hamed Bellouch, Ousman Noamane, Louise Davasse. Réalisé en suivant le cahier des charges. Données fictives uniquement.

## Pile technique
Next.js (TypeScript) · PostgreSQL · Drizzle ORM · hébergement cible : Render (service web + PostgreSQL) ; alternative Vercel + Neon.

## Lancer en local
```bash
npm install
npm run db:migrate   # crée la base locale dans .data/ (aucune installation de PostgreSQL requise)
npm run db:seed      # importe data/collaborateurs.csv et crée les comptes de connexion
npm run db:seed-demo # ajoute des absences fictives pour les démonstrations (relatives à la date de référence)
npm run dev          # http://localhost:3000
npm test             # 278 tests automatiques (calculs, droits, base en mémoire)
# Tests de bout en bout (navigateur) : tests/e2e/parcours-roles.js, gta.js, adp.js, paie.js, lot5.js, lot6.js, lot7.js, lot8.js à lot18.js, lot21.js, lot22.js, lot23.js à lot30.js (dans cet ordre ; 578 contrôles) ; audit-a11y.js pour l'accessibilité
# À lancer depuis la racine du projet, sur une base neuve (migrate, seed, seed-demo), application démarrée sur le port 3100
```
Santé de l'application : http://localhost:3000/api/health

## Fonctionnalités par profil
- **Collaborateur** : dossier, absences et soldes, calendrier personnel, bulletins, formations et habilitations, entretiens et objectifs, démarches RH (attestations), notifications.
- **Manager** : équipe, validation des absences et des formations, calendrier d'équipe, entretiens, recrutement de ses offres, checklist de départ de ses équipiers.
- **RH** : tout le périmètre, plus tableau de bord direction (effectifs, turnover, absentéisme, masse salariale), exports Excel/PDF/CSV, centre de documents et courriers en lot, journal d'activité, sorties et offboarding, paie, comptes et réglages.

## Comptes de démonstration
Mot de passe initial de tous les comptes : `Octopus!2026` (modifiable avec `DEMO_PASSWORD` avant l'import).

| Rôle | E-mail | Voit |
| --- | --- | --- |
| Administrateur RH | m.durand@entreprise.fr | tous les collaborateurs, salaires, import CSV |
| Manager | a.francois@entreprise.fr | son équipe (5 personnes) et lui-même, sans les salaires de l'équipe |
| Collaborateur | s.meyer@entreprise.fr | uniquement sa propre fiche |

Deux adresses e-mail du fichier sont en double (m.muller@, e.garcia@) : un seul compte est créé pour chacune, et l'import le signale.

## Variables d'environnement
Voir `.env.example`. Sans `DATABASE_URL`, une base locale (PGlite) est utilisée.

| Variable | Rôle | Obligatoire en production |
| --- | --- | --- |
| `DATABASE_URL` | connexion PostgreSQL | oui |
| `SESSION_SECRET` | clé de signature des sessions (32 caractères minimum) | oui |
| `DEMO_PASSWORD` | mot de passe initial des comptes créés au premier chargement (10 caractères minimum) | oui |
| `ENFORCE_PASSWORD_CHANGE` | `true` : chaque compte doit remplacer son mot de passe initial à la première connexion | recommandé |

## Structure
- `src/db/schema.ts` : tables de la base (modèle de données du document d'architecture)
- `drizzle/` : migrations SQL générées (`npm run db:generate` après une modification du schéma)
- `data/collaborateurs.csv` : fichier de test (100 collaborateurs ; séparateur `;`, encodage Windows, dates JJ/MM/AAAA)

## Avancement
- [x] Lot 0 : socle technique, base, page d'accueil, route de santé
- [x] Lot 1 : authentification, rôles, import CSV (liste et fiche de base)
- [x] Lot 2 : GTA (absences, validation, soldes, tableau de bord manager, date de référence)
- [x] Lot 3 : ADP (alertes d'échéances, documents du dossier, documents PDF)
- [x] Lot 4 : Paie (périodes, variables, bulletins PDF, masse salariale, export CSV)
- [x] Lot 5 : extensions (organigramme, effectifs, visites médicales, substitution, avenant et convocation)
- [x] Lot 6 : recette, durcissement (mot de passe, verrouillage, en-têtes), documents côté manager, filtres d'alertes, préparation du déploiement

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

## Déploiement (Render + PostgreSQL)
Prérequis : un compte GitHub, un dépôt privé (par exemple `octopus-sirh-solo`) contenant ce projet, un compte Render. Les offres gratuites et leurs limites évoluent : à vérifier au moment du déploiement (la base gratuite peut être supprimée après une durée limitée ; ne rien y mettre d'irremplaçable).
1. Pousser le projet sur le dépôt privé (sans `node_modules`, `.next`, `.data` : voir `.gitignore`).
2. Sur Render : *New → Blueprint*, choisir le dépôt ; `render.yaml` crée le service web et la base.
3. Renseigner `DEMO_PASSWORD` quand Render le demande (≥ 10 caractères, à ne pas réutiliser ailleurs). `SESSION_SECRET` est généré automatiquement.
4. Au démarrage, `npm run start:prod` applique les migrations, charge `data/collaborateurs.csv` **seulement si la base est vide**, puis lance l'application. Relancer ne réécrit rien.
5. Vérifier `https://<service>.onrender.com/api/health` (`"base":"ok"`), se connecter avec `m.durand@entreprise.fr` et le mot de passe choisi, puis changer le mot de passe.
6. Pour voir des alertes sur les données de test : Réglages → date de référence autour du 10/11/2025.
Alternative Vercel + Neon : renseigner les mêmes variables, exécuter une fois `npm run db:init-prod` depuis un poste ayant `DATABASE_URL`, `SESSION_SECRET` et `DEMO_PASSWORD`, et déployer le projet sur Vercel.


## Lot 7 : design, comptes, notifications, calendrier
- **Design** : nouveau système visuel (menu latéral, barre du haut, thème clair et sombre mémorisé, mobile avec menu repliable).
- **Mot de passe oublié** : un administrateur RH ouvre « Comptes », clique sur « Réinitialiser le mot de passe » ; un mot de passe provisoire s'affiche une seule fois et la personne doit le changer à sa prochaine connexion. Déblocage d'un compte verrouillé, désactivation/réactivation, changement de rôle (jamais sur soi-même ; le dernier administrateur actif est protégé). Tout est tracé dans le journal d'audit.
- **Notifications** dans l'application (cloche) : demande d'absence à traiter, décision, saisie par substitution.
- **Recherche globale** (personnes, postes, services, compétences) limitée aux fiches visibles par l'utilisateur.
- **Calendrier des absences** mensuel (équipe pour le manager, entreprise pour les RH, perso pour le collaborateur ; la maladie est masquée aux managers).
- **Quatre yeux** : le RH qui saisit une absence par substitution ne peut pas la valider lui-même.

## Lot 8 : formation

- **Catalogue** filtrable (domaine, type, organisme, durée, statut), fiche formation, sessions avec places, export CSV (coût réservé aux RH).
- **Inscriptions en deux étapes** : demande → validation du manager → confirmation RH (places revérifiées à la confirmation) ; refus avec motif ; annulation possible jusqu'à 7 jours avant la session ; inscription directe par les RH ou par le manager pour son équipe.
- **Habilitations** : durée de validité, population concernée (services / postes), états valide / à renouveler (90 jours) / expirée / non obtenue, saisie par les RH ou le manager, alertes sur l'accueil et dans le menu.
- **Bilan annuel** (RH) : heures, budget, taux d'accès, répartitions par domaine, service et contrat, export PDF.
- **Fiche collaborateur** : historique de formation, heures sur 3 ans, écarts de compétences, habilitations.
- **Données de démonstration** : absences et formation chargées automatiquement au déploiement si les tables sont vides (désactivable avec `DEMO_DATA=false`).

## Lot 9 : recrutement

- **Offres** : Brouillon → Publiée → Pourvue (automatique quand tous les postes sont pris) ou Annulée ; manager responsable, compétences attendues. Publication possible seulement avec un manager et une description.
- **Pipeline Kanban** en six colonnes (Nouveau, Présélectionné, Entretien planifié, Offre envoyée, Intégré, Refusé) : on avance étape par étape, sans saut ; le refus exige un motif ; l'envoi de l'offre et l'intégration sont réservés aux RH et exigent un entretien réalisé / une date d'arrivée.
- **Fiche candidat** : adéquation aux compétences de l'offre, notes horodatées (RH et manager responsable uniquement), historique complet, lien vers le CV.
- **Entretiens** : planification (pas de date passée, pas de double réservation d'un interlocuteur), agenda, rappel des 7 prochains jours sur l'accueil, notifications.
- **Intégration** : checklist d'accueil générée à l'arrivée, suivi des tâches, fiche d'accueil en PDF.
- **Statistiques** : délai moyen de recrutement, taux de conversion, entonnoir, sources, recrutements par mois.
- Un manager ne voit que les offres dont il est responsable ; un collaborateur n'a pas accès au module.

## Lot 10 : entretiens et performance

- **Campagnes** (annuel, professionnel, mi-année) : brouillon → ouverte (un entretien est créé pour chaque collaborateur en poste ayant un manager actif, dans les services visés) → clôturée. Suivi du taux de signature, répartition par statut, note moyenne.
- **Entretien en deux temps** : le manager renseigne cinq sections, une note globale (1 à 4) et la date, enregistre des brouillons, puis soumet ; le collaborateur voit alors le compte rendu, le signe et peut ajouter un commentaire. Avant la soumission, le collaborateur ne voit rien de l'évaluation. Les RH peuvent rouvrir un entretien (motif obligatoire, signatures effacées).
- **Objectifs** : fixés par le manager ou les RH (jamais par la personne elle-même), suivis en pourcentage et en statut (en cours, atteint, non atteint, abandonné), alerte de retard ; le collaborateur met à jour sa progression.
- **Matrice 9-box** (RH et managers pour leur équipe) : performance issue de la note du dernier entretien, potentiel attribué par les RH, filtre par service, liste des personnes non positionnées.
- **Compte rendu en PDF**, historique des 3 derniers entretiens et objectifs en cours sur la fiche collaborateur, entretiens à conduire ou à signer sur l'accueil et dans le menu.
- Les formulaires du recrutement et des entretiens conservent la saisie en cas d'erreur (composant `useSoumission`).

## Lot 11 — Tableau de bord direction (`/pilotage`, RH)

Indicateurs sur 12 mois glissants : effectif actif et variation annuelle, turnover, taux d'absentéisme (maladie, absence non rémunérée, autres ; les CP et RTT sont exclus), masse salariale brute estimée et coût employeur, salaire, âge et ancienneté moyens, points d'attention, graphiques mensuels, tableau par service, export CSV.

Choix : une sortie est une sortie déclarée (`dateSortie`, `motifSortie`, migration 0010) ou la fin d'un contrat à échéance (CDD, stage, alternance, freelance) dont la date est dépassée. La page « Effectifs » conserve son comptage historique. Les RH déclarent ou annulent une sortie depuis la fiche du collaborateur (tracé dans le journal d'audit).

## Lot 12 — Exports Excel et PDF

`/api/export/{collaborateurs|absences|pilotage}?format=xlsx|pdf`. Boutons sur la liste des collaborateurs, le suivi des absences et le tableau de bord direction. Les données sont toujours limitées à la portée de l'utilisateur ; le salaire n'est exporté que pour les RH, la nature « maladie » est masquée aux managers, le tableau de bord est réservé aux RH. Les cellules texte commençant par `=`, `+`, `-` ou `@` sont neutralisées (injection de formule). Chaque export est tracé dans le journal d'activité. Bibliothèque ajoutée : `exceljs`.

## Lot 13 — Calendrier d'équipe unifié

`/calendrier` affiche désormais, sur une même grille mensuelle : absences (validées et en attente), formations (inscriptions actives), entretiens annuels datés et entretiens de recrutement planifiés. Filtre par catégorie (cases à cocher) et par service (RH), agenda textuel du mois sous la grille (lisible au clavier et sur mobile), export iCalendar `/api/calendrier/ics` (30 jours passés, 180 à venir). Portée : RH = toute l'entreprise, manager = son équipe, collaborateur = lui-même ; la nature « maladie » reste masquée aux managers ; les entretiens de recrutement ne sont visibles que des RH, du manager de l'offre et de l'intervieweur.

## Lot 14 — Centre de documents RH (`/documents`, RH)

- **Bibliothèque** : tous les documents des dossiers, avec recherche, filtres (catégorie, service, déposé/généré), pagination et téléchargement ; chaque téléchargement est tracé.
- **Modèles de courriers** : 6 modèles fournis (accueil, convocation à l'entretien annuel, accusé de réception de démission, rappel de visite médicale, changement de poste, attestation de présence en formation), modifiables, et création de modèles personnalisés. Variables `{{prenom}}`, `{{poste}}`, `{{date_embauche}}`, `{{anciennete}}`… (liste dans l'écran) plus trois champs libres (`{{date_evenement}}`, `{{lieu}}`, `{{precision}}`). Les variables inconnues sont refusées. Les modèles fournis ne sont créés qu'une fois et ne sont jamais écrasés (migration 0011, création au démarrage).
- **Génération** : choix d'un modèle et de destinataires (filtre par service, sélection multiple, 200 maximum), aperçu PDF, puis génération d'un PDF personnalisé par personne, archivé dans son dossier (catégorie « Courrier »).
- Les attestations existantes (travail, salaire, fin d'essai, avenant, convocation, fin de contrat) restent disponibles depuis la fiche du collaborateur.

## Lot 15 — Journal d'activité (`/journal`, RH)

Consultation du journal d'audit : synthèse (événements 24 h / 7 j, connexions et échecs, téléchargements, exports), filtres par catégorie, action, auteur, période et recherche libre, pagination (50 par page), libellés en français, détail résumé (les champs sensibles — mot de passe, hash, contenu — ne sont jamais affichés), export CSV du résultat filtré (5 000 lignes maximum, formules neutralisées). L'export du journal est lui-même tracé. Réservé aux RH (manager et collaborateur : accès refusé). Les bornes de dates utilisent l'heure de Paris hiver (UTC+1).

## Lot 16 — Accessibilité et affichage mobile

Audit automatisé avec axe-core (WCAG 2.1 A et AA) sur 56 combinaisons page × profil × format (bureau 1 280 px, mobile 375 px) : `node tests/e2e/audit-a11y.js` (option `--strict` pour échouer au premier écart). Corrections : lien d'évitement « Aller au contenu » ; contrastes (pastille de compteur, éléments en attente du calendrier sans transparence) ; bouton de menu mobile nommé ; tableaux défilants atteignables au clavier (`tabindex`, région nommée) ; organigramme repliable au clavier sans contrôles imbriqués ; cibles tactiles de 44 px minimum sur écran tactile ; respect de `prefers-reduced-motion` ; thème sombre vérifié. Aucun débordement horizontal de page en mobile. Test automatisé : `tests/e2e/lot16.js`.

## Lot 17 — Démarches RH en libre-service (`/demandes`, tous profils)

Un collaborateur demande une attestation de travail, une attestation de salaire ou adresse une demande libre aux RH. Les RH voient une file « À traiter » (compteur dans le menu et notification) et, en un clic, génèrent l'attestation (PDF archivé dans le dossier et téléchargeable par le demandeur), répondent ou refusent avec un motif. Le demandeur est notifié et suit l'état de ses demandes ; il peut annuler une demande en attente (2 demandes en attente maximum par type). Chacun ne voit que ses propres demandes ; les RH voient toutes. Migration 0012, actions tracées dans le journal d'activité.

## Lot 18 — Offboarding (`/sorties`, RH)

À la déclaration d'une sortie (fiche du collaborateur), une checklist de départ de 7 tâches est créée avec responsable et échéance : entretien de départ (RH), transmission des dossiers (manager), restitution du matériel (collaborateur), désactivation des accès (IT), solde de tout compte, documents de fin de contrat, désactivation du compte Octopus. Les RH cochent toutes les tâches ; le manager direct voit la checklist de son équipier et coche celles qui lui sont attribuées. La page « Sorties et départs » liste les départs à venir et effectués avec leur avancement, et signale les contrats à durée déterminée arrivés à échéance mais encore « en poste » (à régulariser). Un modèle « Convocation à l'entretien de départ » est ajouté au centre de documents. L'annulation d'une sortie supprime la checklist. Migration 0013.

## Lot 19 — Événements RH dans le calendrier

Nouvelle catégorie « Événements RH » dans le calendrier unifié : anniversaires d'ancienneté marquants (1 an, puis tous les 5 ans ; le 29 février est ramené au 28 les années non bissextiles), fins de période d'essai et fins de contrat à durée déterminée, dans la portée de chacun (RH : tous ; manager : son équipe ; collaborateur : lui-même). Les alertes de l'accueil continuent de signaler ces échéances à venir.

## Lot 21 — Compétences et GPEC

Page `/competences` (RH : toute l'entreprise ; manager : son équipe) :
- cartographie des compétences (graphique + carte de chaleur compétence × service) ;
- recherche « qui maîtrise… ? » (insensible à la casse et aux accents) ;
- compétences critiques (une seule personne) ;
- RH uniquement : personnes de 60 ans et plus, compétences détenues seulement par des personnes proches de la retraite, et suggestions de mobilité interne pour chaque offre publiée (profils couvrant au moins 50 % des compétences demandées).

Aucune migration. Tests : `tests/competences.test.ts` (3) et `tests/e2e/lot21.js` (12).

## Lot 22 — Application installable (PWA) et widgets d'accueil

- **Installable sur téléphone et ordinateur** : manifeste (`/manifest.webmanifest`), icônes (dont icône adaptative), mode plein écran, raccourcis « Poser une absence » et « Calendrier ». Sur mobile : menu du navigateur puis « Ajouter à l'écran d'accueil ».
- **Service worker** (`public/sw.js`) : met en cache uniquement les fichiers statiques (icônes, scripts, styles). **Aucune page ni donnée RH n'est conservée sur l'appareil** ; hors connexion, une page d'information s'affiche (`public/hors-ligne.html`).
- **Accueil** : widget « À venir dans les 14 jours » (absences, formations, entretiens, événements RH selon la portée de chacun) et, pour les RH uniquement, indicateurs sur 12 mois (turnover, absentéisme, masse salariale, fins de contrat).

Aucune migration. Test : `tests/e2e/lot22.js` (10 contrôles).


## Lots 23 à 28 — Paie complète 2026 (`/paie`, RH)

Deux moteurs coexistent, choisis à l'ouverture de chaque période (`paie_periodes.moteur`) : la **paie simplifiée** (cotisations forfaitaires, inchangée, les périodes déjà validées restent intactes) et la **paie complète 2026**, utilisée par défaut. Une période complète ne peut pas être traitée par les fonctions de la paie simplifiée, et réciproquement.

**Moteur réglementaire** (`src/lib/paie-reglementaire.ts`, fonctions pures, testées à la main sur des cas chiffrés) :
- Cotisations ligne par ligne, groupées par risque et par organisme : maladie, vieillesse plafonnée/déplafonnée, allocations familiales, accidents du travail, CSA, FNAL (selon l'effectif), versement mobilité, assurance chômage et AGS, Agirc-Arrco tranches 1 et 2, contribution d'équilibre général et technique, APEC et prévoyance cadres, prévoyance complémentaire et mutuelle (taux et forfaits **fictifs**), formation, taxe d'apprentissage, effort construction, dialogue social, forfait social. CSG déductible et non déductible et CRDS sur 98,25 % du brut (réintégration de la part patronale prévoyance/mutuelle).
- Réduction générale dégressive unique (formule 2026, SMIC retenu gelé comme le prévoit la règle), heures supplémentaires (majorations, réduction salariale de 11,31 %, déduction forfaitaire patronale, exonération fiscale plafonnée), heures complémentaires, absences non rémunérées, maladie (carence de 3 jours, indemnités journalières plafonnées à 1,4 SMIC, maintien de salaire employeur paramétrable), entrées et sorties en cours de mois, temps partiel, apprentis et stagiaires (franchises spécifiques), éléments non soumis, avantages en nature, titres-restaurant, remboursement de transport à 50 %.
- Prélèvement à la source : taux neutre (grille applicable au 1er mai 2026), personnalisé, individualisé ou aucun. Net imposable, montant net social, net à payer, coût employeur, **cumuls annuels** reconstitués d'un mois sur l'autre.
- Paramètres modifiables dans Paie > Paramètres de la paie complète (plafond de Sécurité sociale 4 005 €, SMIC, taux, etc.) ; les périodes validées conservent les paramètres du jour de la validation.

**Écrans** : dossiers de paie (NIR et IBAN contrôlés par leur clé, BIC, mode de paiement, PAS, mutuelle, titres-restaurant, éléments récurrents) ; préparation de la période (contrôles bloquants et avertissements, case « vérifié », import des absences et arrêts maladie depuis la GTA) ; saisie par agent avec aperçu complet du bulletin recalculé ; validation atomique ; bulletin PDF détaillé multi-pages archivé dans le dossier du salarié ; historique et cumuls par salarié ; simulateur du brut au net.

**Volet administratif (lot 26)** : retenues sur salaire (acomptes, avances, saisies, oppositions, pensions alimentaires) prélevées automatiquement dans l'ordre de priorité, avec le **barème 2026 de quotité saisissable** et le minimum insaisissable de 651,69 € ; solde de tout compte calculé selon le motif de sortie (congés payés, préavis non effectué, indemnité légale de licenciement ou de rupture conventionnelle, indemnité de fin de CDD, départ à la retraite) et intégré au bulletin de sortie ; certificat de travail, attestation employeur pour France Travail et reçu pour solde de tout compte générés en PDF.

**États de fin de mois (lot 27, `/paie/[période]/etats`)** : livre de paie Excel, récapitulatif des cotisations à payer par organisme, fichier de virements SEPA (`pain.001.001.03`, IBAN contrôlés, exclusions listées), écritures comptables (journal équilibré, comptes 641, 645, 421, 431, 437, 4421), aperçu DSN.

**Limites assumées** : simulation pédagogique, taux à vérifier avant tout usage réel ; réduction générale calculée mois par mois, sans régularisation annuelle ; prévoyance, mutuelle, SIRET, URSSAF et IBAN de l'entreprise **fictifs** ; salaire de référence des indemnités de rupture = salaire mensuel (pas de moyenne des 12 derniers mois), pas de forfait social sur les indemnités ; l'aperçu DSN n'est pas un fichier transmissible ; pas de personnes à charge dans le barème de saisie.

Les salariés reçoivent une notification à la validation de leur bulletin.

Migrations 0014 et 0015 (additives). Tests : `tests/paie-reglementaire.test.ts`, `paie-reg-db.test.ts`, `paie-solde.test.ts`, `paie-retenues-db.test.ts`, `paie-etats.test.ts` ; e2e `lot23.js` (25), `lot24.js` (10), `lot25.js` (16).

## Lots 29 à 31 — Cycles horaires, Guichet RH et robot

**Cycles horaires (SIRH, `/cycles`)** : un cycle est une suite de 1 à 12 semaines types (jours, heures, pause) qui se répète. Neuf cycles sont fournis (bureau 35 h et 39 h, équipes du matin, de l'après-midi, alternées, de nuit, magasin avec samedi, temps partiels 80 % et 50 %). Chaque cycle est contrôlé à la création : 10 h par jour, 48 h par semaine et 44 h en moyenne, 11 h de repos entre deux journées, pause de 20 minutes au-delà de 6 h, 6 jours consécutifs au plus ; alertes pour le dimanche, la nuit et le temps partiel de moins de 24 h. Un changement de cycle est daté, historisé, contrôlé (durée du contrat, temps partiel sans avenant, salariés mineurs, stagiaires, dates) et appliqué en tout ou rien pour plusieurs personnes. Chaque salarié voit son cycle et ses horaires des deux prochaines semaines ; le manager voit son équipe ; les RH saisissent, annulent et définissent les cycles. À la première mise en service, chaque salarié reçoit le cycle correspondant à son contrat.

**Accès des applications tierces (`/api/robot/v1`, `/cycles/robot`)** : clés à droits limités (authentification, lecture du référentiel, changement de cycle), conservées sous forme d'empreinte, révocables ; journal de chaque appel ; mode simulation ; une même référence de ticket n'est jamais appliquée deux fois ; rétroactivité limitée à 31 jours pour le robot.

**Guichet RH et robot (`guichet/`)** : application indépendante décrite dans `guichet/README.md`. Elle se déploie comme un second service (voir `render.yaml`) et annonce son adresse au SIRH, qui affiche alors un lien vers elle.

Migration 0016 (additive). Tests : `tests/cycles.test.ts`, `tests/cycles-db.test.ts`, `guichet/tests/guichet.test.ts` ; e2e `lot26.js` (30) et `lot27.js` (31, les deux applications ensemble).

## Lot 32 — Compléments de paie

**Import en masse des variables du mois** (fichier CSV, modèle téléchargeable depuis la page de paie, contrôle ligne par ligne avant application). **Bulletin rectificatif** : un bulletin validé peut être rectifié avec motif, l'ancien PDF est conservé et marqué « annulé et remplacé », le salarié est notifié (refus si un bulletin postérieur est déjà validé). **RGDU régularisée sur l'année** (cumul annuel, reprise en cas de hausse de salaire ; paramètre `rgdu.regularisation`, « progressive » par défaut). **Acquisition automatique des congés** : 2,08 jours de CP par mois (80 % en maladie, rien en absence non rémunérée) et RTT calculés à partir des heures du cycle au-delà de 35 h, crédités à la validation du bulletin.

Migration 0017 (additive). Test : `tests/paie-import.test.ts`. Limites : pas encore de test e2e dédié à l'import ni d'écran de saisie du rectificatif (fonction `rectifierBulletin` disponible côté serveur).

## Lots 33 à 36 : pilotage et contrôle de la paie

Analyse du cahier d'amélioration paie : ce qui existait déjà (saisie et import des variables, contrôles, validation, bulletins, rectificatifs, solde de tout compte, états, SEPA, aperçu DSN) a été conservé ; les fonctions manquantes ci-dessous ont été ajoutées sans changer de technologie (Next.js, Drizzle, PostgreSQL).

**Calendrier mensuel du bulletin (lot 33)** : tous les jours du mois (lettre du jour, code court TR, RE, FER, CP, RTT, MAL, AT, MAT, PAT, ABS, HC), couleurs doublées du code écrit, infobulle, légende ; uniquement des catégories génériques (jamais de motif médical) ; demi-journées, absences en heures, absences à cheval sur deux mois, jours de repos selon le cycle horaire, entrée ou sortie en cours de mois. Affiché sur l'aperçu et dans le PDF, figé dans le bulletin validé ; affichage paramétrable (toujours, seulement s'il y a une absence, jamais). API : `GET /api/paie/calendrier?periode=&collaborateur=` (RH, salarié, manager direct).

**Référentiel des règles sourcées et minima (lot 34, `/paie/regles`, `/paie/minima`)** : chaque règle a une origine (loi, IDCC 2216, accord, décision de l'employeur, paramètre individuel), une référence obligatoire, un lien, des dates de publication, d'effet et de fin, une population, une priorité et un statut (brouillon, à valider, validée, suspendue, expirée). Séparation des fonctions : l'auteur ne valide pas sa propre règle ; un rejet exige un motif. Une règle validée n'est jamais modifiée : une nouvelle version est créée et la précédente prend fin la veille. Règles concurrentes : la règle de plus haute priorité est appliquée et une alerte demande une validation humaine. Comparaison des minima (SMIC proratisé, minimum conventionnel `MIN_CONV`, minimum d'entreprise `MIN_ENT`, contrat, salaire versé) ; anomalie bloquante si le paramètre « minima bloquants » est activé. **La grille conventionnelle fournie est FICTIVE** (démonstration) : elle n'est jamais bloquante et doit être remplacée par la grille officielle après validation par un expert.

**Centre d'anomalies (lot 35, `/paie/anomalies`)** : bibliothèque de contrôles à code stable (net négatif, brut nul, SIRET ou classification absents, doublon exact de ligne, salaire sous le minimum, règles concurrentes, variation du brut et du net, prime élevée, absence longue, heures supplémentaires, dossier de paie modifié peu avant la paie…), seuils paramétrables et modulables par catégorie de salariés. Chaque anomalie a une priorité, des valeurs détectée et attendue, un propriétaire, un statut, un commentaire, une décision, un justificatif et une date de résolution ; une anomalie bloquante ne peut pas être « justifiée », seulement corrigée. Les contrôles sont enregistrés à la validation de la période (preuve). Export CSV journalisé.

**DataLab Paie (lot 36, `/paie/datalab`)** : tableur de contrôle en lecture seule, sans SQL : 8 vues autorisées (salariés, résultats, variables, absences GTA/paie, cotisations, minima, anomalies, rectifications), constructeur de requête (périodes, champs, 3 filtres, colonne calculée, regroupements, agrégations, tri, limite), tableau croisé, graphique, langage de formule contrôlé (IF, AND, OR, ABS, ROUND, MIN, MAX, SUM, AVG, COUNT, DIFFERENCE, PERCENT_CHANGE, PREVIOUS_MONTH, PREVIOUS_YEAR, CONTRACT_VALUE, CONVENTIONAL_MINIMUM, LEGAL_MINIMUM), 14 requêtes de contrôle prêtes à l'emploi, requêtes enregistrées et partagées (versionnées), export Excel, journal de chaque exécution et extraction ; 5 000 lignes et 3 secondes au plus ; IBAN et NIR jamais exposés. API : `POST /api/paie/datalab`, `GET /api/paie/datalab/export`.

Non réalisé, par choix : changement de pile (Prisma, Tailwind, AG Grid, Docker), authentification Entra ID et double facteur, DSN NEODeS réelle, rapprochements paie/comptabilité et paie/DSN dans le DataLab. Ces points demandent un environnement payant ou une validation d'expert.

Migration 0018 (additive). Tests : `tests/calendrier-paie.test.ts`, `tests/regles-paie.test.ts`, `tests/datalab.test.ts` ; e2e `lot28.js` (35 contrôles).

## Lots 37 à 41 : GTA Distribution (gestion des temps et des activités)

Menu « Temps et activités (GTA) » (salarié : « Mes temps »). Pile inchangée (Next.js, Drizzle, PostgreSQL) ; la matrice de saisie est un composant maison, sans AG Grid.

**Badgeages et moteur de calcul (lot 37)** : mouvements (`gta_badgeages`) jamais modifiés ni effacés : une correction crée une nouvelle version, une suppression change le statut. Calcul journalier pur et déterministe (`src/lib/gta-temps.ts`) : planning prévu (cycle horaire ou planning ponctuel), présence, pauses (pause prévue déduite si non badgée), retard et départ anticipé avec tolérances, écrêtage, arrondi, temps validé et payé, heures de nuit, du dimanche et fériées ; heures supplémentaires (25 % puis 50 %) et complémentaires (10 % puis 25 %) calculées à la semaine civile. Anomalies à cinq niveaux (information → bloquante) : sortie manquante, sortie sans entrée, doubles badgeages, journée sans badgeage, pause insuffisante, durée journalière ou hebdomadaire, amplitude, repos quotidien, travail hors planning, badgeage pendant une absence ou futur, temps partiel atteignant la durée légale. « Détail du calcul » en 7 étapes. Les valeurs (11 h, 10 h, 48 h, 13 h, 6 h / 20 min, 21 h-6 h, 35 h, tolérances, arrondi, majorations, indemnités) sont dans le **référentiel des règles sourcées** (codes `GTA_*`, catégorie « Temps de travail »), marquées **fictives / à valider** ; une règle validée par un expert les remplace, avec sa source ; les règles concurrentes sont signalées. Badgeages de démonstration **fictifs** générés une fois (45 jours).

**Journée salarié (lot 38, `/gta/journee`)** : recherche par matricule ou nom, navigation par jour, bandeau de compteurs, cartes planning prévu (modifiable avec motif), temps réalisés (ajout, correction, suppression motivés), absences et consignes, variables saisies, anomalies avec action corrective, simulation sans enregistrement, validation (manager : « validée manager », RH : « validée GTA ») ou rejet motivé, historique complet. Le salarié consulte ; le manager agit sur son équipe (pas sur ses propres temps) ; toute modification d'une journée validée lève la validation et est tracée.

**Saisie en masse (lot 39, `/gta/saisie-masse`)** : périmètre (service, manager, salariés), période (aujourd'hui, hier, semaine, semaine précédente, mois, mois précédent, personnalisée), jours de la semaine ; modes horaires, badgeages, variables (modifiables) et absences, compteurs, anomalies (consultation). Saisie au clavier, copier-coller d'un bloc Excel, glisser-déposer, recopie à droite ou vers le bas, remplissage par période (jours de la semaine, jours travaillés, durée planifiée), annuler et rétablir, import et export XLSX. Prévisualisation obligatoire (salariés, journées, cellules, anciennes et nouvelles valeurs, anomalies, effets sur les compteurs et les variables de paie), commentaire collectif obligatoire, **identifiant de traitement unique** porté par chaque ligne, annulation d'un traitement complet. Code couleur doublé d'un code court, d'une infobulle et d'un texte accessible ; cellules validées verrouillées pour les managers.

**Périodes, anomalies, compteurs, tableau de bord (lot 40)** : `/gta/periodes` (validation collective, centre d'anomalies GTA filtrable, clôture une fois le mois terminé, sans anomalie bloquante et toutes journées validées, réouverture motivée), `/gta/compteurs` (cumuls mensuels, soldes et mouvements CP/RTT, régularisation motivée et datée créant un mouvement), `/gta` (indicateurs et graphiques filtrables par mois, service et manager).

**Export vers la paie, MANUEL (lot 41)** : dans la période de paie, « Prévisualiser l'import GTA » puis « Confirmer l'import dans la paie ». Possible seulement si la période GTA du mois est clôturée. Rapprochement GTA/paie, rejets listés (matricule non payé), heures sup./compl. remplacées, lignes `[GTA]` d'un import précédent remplacées (pas de doublon), journalisation. Valorisation : taux horaire temps plein × majoration du référentiel.

Non réalisé : SSO, double authentification, Redis, Docker, géolocalisation, badgeuses physiques réelles, saisie collective d'absences dans la matrice (les absences passent par le circuit de demande et de validation, pour respecter les soldes), multi-établissements (un seul établissement dans les données). Migration 0019 (additive). Tests : `tests/gta-temps.test.ts`, `tests/gta-distribution.test.ts` ; e2e `lot29.js` (31 contrôles).

## Lot 42 : Assistant RH (chatbot du portail salarié)

Menu « Assistant RH » et bouton flottant sur toutes les pages (`/assistant`). L'assistant fonctionne **dans le SIRH, sans service externe ni intelligence artificielle payante** : les questions sont analysées localement (mots-clés, synonymes, accents et fautes de frappe courantes tolérés), aucune donnée n'est envoyée à un tiers.

- **Situation personnelle**, lue en direct dans le SIRH et **uniquement pour le salarié connecté** (même un manager ou la RH n'obtient que sa propre situation ; une question sur un autre salarié est refusée) : solde de congés payés et de RTT (avec congés validés à venir, demandes en attente et derniers mouvements), acquisition des congés, demandes d'absence, contrat, ancienneté, période d'essai, temps de travail, poste et classification, salaire contractuel, dernier bulletin, manager, horaires de la semaine (cycle et GTA), heures supplémentaires du mois, visite médicale, formations, entretien, mutuelle, minimum conventionnel. Chaque réponse renvoie vers l'écran utile.
- **Convention collective IDCC 2216 et Code du travail** : base de 23 fiches (pause rémunérée de 5 %, prime annuelle, primes conventionnelles, événements familiaux, enfant malade, congés payés, RTT, heures supplémentaires, dimanche, jours fériés, nuit, durées maximales et repos, période d'essai, préavis, maladie, temps partiel, classification, mutuelle, visite médicale, entretien professionnel, transport, don de jours). Chaque réponse cite ses sources et rappelle qu'elle est indicative.
- **Escalade** : quand l'assistant ne sait pas répondre, il propose de transmettre la question à la RH ; elle arrive dans « Démarches RH » (type « Autre demande ») et la réponse revient dans le portail.
- **Confidentialité** : les questions ne sont pas conservées ; seul le type de question est journalisé (statistiques d'usage).

Limites : compréhension par mots-clés (une formulation très inhabituelle peut ne pas être comprise ; l'assistant le dit et propose la RH) ; les contenus conventionnels sont des repères à vérifier, à faire valider par la RH avant un usage réel. Tests : `tests/assistant.test.ts` ; e2e `lot30.js` (16 contrôles).


## Lots 43-44 : connexion, Octo, profil, paramètres, menu

- **Page d'accueil = page de connexion**, avec **raccourcis de démonstration** (Administrateur RH, Manager, Salarié) qui ouvrent une session sans afficher de mot de passe. Désactivables en production réelle avec la variable `DEMO_RACCOURCIS=0`.
- **Octo** (ancien « Assistant RH ») s'ouvre en **mini-fenêtre** depuis le bouton en bas à droite de toutes les pages (Échap pour fermer, « Agrandir » pour la pleine page).
- **Mon profil** (clic sur son nom en haut à droite) : données personnelles, contacts RH, manager, équipe (collaborateurs directs et collègues).
- **Paramètres** (roue dentée) : langue (français ou anglais pour l'enveloppe de l'application : menu, barre supérieure, profil, paramètres), photo de profil (redimensionnée dans le navigateur, 300 Ko au plus), abonnements aux alertes.
- **Menu latéral** : étoile pour mettre un module en favori (catégorie « Favoris » en tête), catégories repliables ; choix mémorisés dans le profil de l'utilisateur.

Migration 0020 (préférences, informations personnelles). Tests : `tests/preferences.test.ts` ; e2e `lot31.js` (11 contrôles).

## Lot 45 : volet droit (CSE, planning, actualités)

- **Volet droit rétractable** sur toutes les pages : bouton ‹ / › ; l'état replié ou déployé est mémorisé par utilisateur. Sur mobile, le volet passe sous le contenu.
- **Mon planning** : aujourd'hui et demain (horaires prévus, absences, repos, formations). Un clic ouvre la journée dans la GTA.
- **Actualités** : les vignettes défilent seules (pause au survol, arrêt si l'utilisateur limite les animations) et se parcourent avec les boutons précédent / suivant. Seuls les thèmes cochés dans *Paramètres → alertes* s'affichent : actualités, séminaires, sécurité (référents incendie), formations à venir, postes internes publiés. Page `/actualites` avec détail ; la RH y publie.
- **Offres du CSE** : parcs, concerts, dîners-spectacles, musées, matchs, coffrets. Page `/ce`. **Catalogue fictif** (partenaires et prix inventés).
- Base : table `actualites` (migration 0021) ; 6 actualités fictives ajoutées au démarrage si la table est vide (aucune donnée existante modifiée).
- Tests : `tests/volet.test.ts`, `tests/e2e/lot32.js` (13 contrôles). Correctif : débordement de la barre du haut sur mobile.

## Lot 46 : santé et bien-être (risques psychosociaux)

- **Bulle « Besoin d'aide ? »** en tête du volet droit (cœur visible même volet replié) et page `/bien-etre` (menu *Mon espace*).
- **Lignes d'écoute** vérifiées sur sante.fr : 15/112, **3114** (prévention du suicide, 24 h/24), **Croix-Rouge écoute 0 800 858 858**, **ARS Île-de-France**, 3919, médecine du travail (visite à la demande du salarié).
- **Signalement confidentiel à la RH** (harcèlement moral, sexuel ou agissement sexiste, autre souffrance), en tant que personne concernée ou témoin. Le manager n'est pas informé.
- **Manager** : il peut signaler la détresse d'un membre de **son équipe**, et seulement de son équipe.
- **RH** : `/bien-etre/signalements` (RH seule) ; elle note le suivi et change l'état (reçu → pris en charge → clos). Elle ne peut pas traiter son propre signalement. L'auteur est notifié.
- **Confidentialité** : le journal d'audit et les notifications ne contiennent ni description ni nom. Cadre légal rappelé : L1152-1, L1153-1, L4121-1, référents harcèlement.
- Octo oriente vers cette page (questions « harcèlement », « stress », « épuisement »…).
- Base : table `rps_signalements` (migration 0022). Tests : `tests/rps.test.ts`, `tests/e2e/lot33.js` (12 contrôles).

## Lot 47 : règlement intérieur

- Page `/reglement-interieur` (menu *Mon espace* et lien depuis *Mon profil*) : texte en ligne, **PDF téléchargeable** et bouton « J'ai pris connaissance ». La RH voit combien de comptes ont pris connaissance du texte.
- Le PDF reprend **l'adresse de l'entreprise** (paramètres) et porte une **signature électronique simulée du PDG** : paraphe, nom, fonction, date et empreinte SHA-256 du texte. Mention « sans valeur juridique ». Par défaut, la signataire est fictive (Claire Morel) ; on peut la changer avec les paramètres `entreprise_pdg` et `entreprise_pdg_fonction`.
- Contenu type conforme à l'article L1321-1 : hygiène et sécurité, discipline, échelle des sanctions, droits de la défense (L1332-2, L1332-4), harcèlement et agissements sexistes (L1321-2). **Texte fictif** : un vrai règlement doit passer par l'avis du CSE, l'inspection du travail et le greffe du conseil de prud'hommes.
- Les téléchargements et les prises de connaissance sont tracés dans le journal, qui affiche désormais aussi des libellés pour les nouvelles actions.
- Tests : `tests/reglement-interieur.test.ts`, `tests/e2e/lot34.js`.

## Lot 48 : déclarations dans Démarches RH

- Page `/demandes/declarations`, accessible depuis Démarches RH et depuis *Mon profil* (« Déclarer un changement »). On peut déclarer :
  - un changement de **nom d'usage** ;
  - de nouvelles **coordonnées bancaires** : l'IBAN est contrôlé par sa clé modulo 97, le BIC par son format ;
  - un changement d'**adresse** ;
  - une **naissance ou adoption** ;
  - un changement de **situation familiale** ;
  - de nouvelles **coordonnées personnelles** (téléphone, e-mail, personne à prévenir).
- **Justificatif** obligatoire selon le cas (RIB, acte d'état civil…). Son type réel est vérifié (PDF, PNG, JPEG, Word) et il est classé dans le dossier à la validation.
- **Validation RH** obligatoire : rien n'est appliqué avant. À la validation, les informations personnelles et le dossier de paie (IBAN, BIC, situation familiale) sont mis à jour, et **l'ancienne valeur est conservée** dans la déclaration. Le refus exige un motif. La RH ne valide pas sa propre déclaration.
- Confidentialité : l'IBAN est masqué pour le salarié (FR76 **** **** 0189) et n'apparaît jamais dans le journal.
- Le compteur « Démarches RH » du menu inclut les déclarations à valider. Rappels légaux affichés : congé de naissance, congé de paternité, congé pour mariage ou PACS.
- Base : table `declarations` (migration 0023). Tests : `tests/declarations.test.ts`, `tests/e2e/lot35.js` (11 contrôles).

## Lot 49 : dossier en onglets, calendrier, organigramme, tableau de bord, absences

- **Dossier collaborateur en 8 onglets**, chacun accessible par une adresse (`?onglet=`) :
  - Synthèse ;
  - Historique carrière : frise avec embauche, contrats et avenants, cycles, changements d'état civil, fin de contrat, sortie et checklist ;
  - Historique rémunération : salaire de base, bulletins, courbe du net ;
  - Congés et présence : soldes, absences, cycle, lien GTA ;
  - Infos personnelles : adresse, téléphone, situation, enfants, personne à prévenir, déclarations ;
  - Documents ;
  - Compétences et évolution : compétences, formation, habilitations ;
  - Performance : entretiens, objectifs.

  Chaque profil ne voit que ses onglets autorisés : le manager n'a ni rémunération ni infos personnelles, et une adresse interdite ramène à la synthèse.
- **Référentiel d'organisation fictif** (`src/lib/organisation.ts`) : établissement, société, BU et CSP sont déduits du service, de la classification et du matricule, faute de ces données dans le fichier source. En réel, ils viendront du poste (module Entrée).
- **Calendrier** : filtres **localisation** et **CSP** en plus du service. Un clic sur un nom (grille ou agenda) ouvre le dossier sur l'onglet utile : absence → congés, formation → compétences, entretien → performance, événement RH → carrière.
- **Organigramme** : **barre de recherche** (nom, matricule, manager, service, poste, société, établissement) et filtre société. Les résultats affichent la chaîne hiérarchique et sont surlignés dans l'arbre.
- **Tableau de bord** : filtres **service, société, établissement, manager**. Tous les indicateurs sont recalculés sur la population filtrée.
- **Absences en arborescence** : sous-menu « Mes absences » / « Absences de mon équipe » (ou « Absences de l'entreprise » pour la RH), et onglets en haut des deux pages.
- Correctifs constatés pendant la campagne complète :
  - débordement horizontal sur mobile (volet droit) ;
  - tests e2e ajustés au nouveau libellé « Paramètres » et aux boutons « Ajouter aux favoris ».
- Tests : `tests/e2e/lot36.js` (15 contrôles) ; les suites existantes pointent vers les bons onglets.

## Lot 50 : prime mobilité

- Page `/mobilite` (menu *Mon espace*). Le **simulateur** compare six modes de trajet pour la distance du salarié : transports en commun, train, voiture, vélo, vélo électrique, marche. Pour chacun il affiche le montant mensuel, le détail et l'empreinte CO₂ annuelle.
- **Données actualisées chaque jour**, avec une valeur de repli si le service ne répond pas. L'application reste utilisable hors ligne, et `MOBILITE_HORS_LIGNE=1` coupe tout appel externe.
  - Prix moyen du carburant en Île-de-France : flux officiel *Prix des carburants*, data.economie.gouv.fr, mis en cache une fois par jour.
  - Distance domicile-travail : adresse géocodée par la Géoplateforme IGN, puis itinéraire routier OSRM, mis en cache par adresse. Sinon, estimation à vol d'oiseau × 1,3, ou saisie manuelle. Waze n'a pas d'API publique.
  - Tarifs Navigo 2026 : 90,80 € toutes zones.
- **Règles de calcul.** Les taux de l'entreprise sont fictifs ; les plafonds sont réels.
  - Abonnement transport : remboursement de 50 %.
  - Voiture : 50 % des frais de carburant ou de recharge, dans la limite du plafond exonéré (1 000 €/an en 2026, puis droit commun).
  - Vélo et vélo électrique : forfait mobilités durables + **prime verte de 20 €/mois**.
  - Marche : budget équipement + prime verte, **soumis à cotisations** (hors forfait mobilités durables).
- **Circuit** : le salarié choisit, le **N+1 valide** (la RH le fait pour les personnes sans manager), et l'application en paie démarre **au 1er du mois suivant**. Concrètement :
  - les éléments de paie « Mobilité : … » sont créés et les précédents clôturés ;
  - l'abonnement transport est inscrit au dossier de paie ;
  - les choix sont versionnés, jamais écrasés.
- **RH** :
  - bouton d'actualisation mensuelle des primes carburant au prix du jour (nouvelle version si le montant change) ;
  - **indicateurs RSE** : part de mobilité douce, CO₂ estimé et évité par rapport au tout-voiture (facteurs ADEME, ordres de grandeur), budget mensuel, répartition des modes.
- Base : table `mobilite_choix` (migration 0024). Tests : `tests/mobilite.test.ts`, `tests/e2e/lot37.js` (10 contrôles).

## Lot 51 : module Entrée (Pilotage)

- Page `/entree` (menu *Pilotage → Entrées*, RH et managers).
- **Postes**. Le référentiel compte 103 postes, créés au démarrage à partir des collaborateurs, dont 3 postes ouverts fictifs.
  - Chaque poste porte un **code poste** (automatique `SERVICE-001` ou saisi), un service, une BU, un établissement, une CSP, une classification, un type de contrat, un salaire de référence et un **manager du poste**.
  - On peut le **dupliquer** (nouveau code), le fermer ou le rouvrir, et filtrer la liste.
- **Contrats d'embauche** créés sur un poste ouvert, à partir d'un **candidat du module Recrutement** (préremplissage) ou d'une saisie libre.
  - Contrôles : SMIC au prorata, CDD de 18 mois maximum (L1242-8-1), date de fin selon le contrat, 16 ans minimum, un seul contrat en cours par poste.
- **Circuit** : validation RH → validation du **manager du poste** (la RH le supplée s'il n'y en a pas) → **signature du RRH** → **e-mail au salarié** avec un lien de signature unique, valable 14 jours → **signature électronique** sur la page publique `/signature/<lien>`.
  - Le salarié signe en saisissant son nom et en cochant « lu et approuvé ». Une empreinte SHA-256 du contrat est enregistrée.
  - L'e-mail et la signature sont **simulés**, sans valeur juridique.
- **Création du profil salarié** depuis le contrat signé :
  - matricule suivant et e-mail professionnel unique ;
  - poste, classification, salaire et manager repris du poste et du contrat ;
  - e-mail personnel enregistré dans les infos personnelles ;
  - **contrat PDF signé archivé** dans les documents ;
  - poste marqué pourvu, candidat passé « intégré », cycle horaire initial affecté, notification au manager.
  - Le compte de connexion se crée ensuite dans *Comptes* : aucun mot de passe n'est généré ici.
- Chaque étape est horodatée dans le contrat (historique) et tracée au journal.
- Base : tables `postes` et `contrats_embauche` (migration 0025). Tests : `tests/entree.test.ts`, `tests/e2e/lot38.js` (14 contrôles).

## Lot 52 : coffre-fort numérique

- **Service distinct du SIRH** (simulation d'un prestataire externe) sous `/coffre`. Il a sa propre mise en page, sans menu Octopus, et son propre cookie de session (30 min, limité à `/coffre`). Une session SIRH ne donne pas accès au coffre.
- **Activation depuis le portail** (`/coffre-fort`, menu *Mon espace*) :
  1. le salarié indique son **e-mail personnel** (les adresses `@entreprise.fr` sont refusées) ;
  2. il reçoit un **e-mail d'invitation simulé** contenant un lien unique valable 7 jours ;
  3. il choisit **son mot de passe** : 12 caractères minimum, lettres et chiffres, sans son identifiant. Le mot de passe est chiffré (scrypt) et n'a aucun lien avec le compte SIRH.
- **Documents déposés en copie** : bulletins de paie, contrats et avenants, attestations, et une synthèse des visites médicales (dates et types uniquement, sans information médicale). Les justificatifs médicaux ne sont pas déposés. Pas de doublon.
- Le salarié dépose ses nouveaux documents en un clic ; la RH fait un **dépôt groupé** après la paie.
- **Accès après le départ** : le coffre reste accessible même si le compte SIRH est désactivé ou si le document d'origine est supprimé, grâce à la copie. Ce cas est vérifié par les tests.
- Base : tables `coffre_comptes` et `coffre_documents` (migration 0026). Tests : `tests/coffre.test.ts`, `tests/e2e/lot39.js` (10 contrôles).

## Lot 53 : application mobile par QR code, menu « Services »

- Page `/application` : **QR code** à scanner avec le téléphone (vers `/login`) et consignes d'installation iPhone (Safari) et Android (Chrome). Un bouton « Installer l'application » apparaît sur les navigateurs compatibles. Un second QR code donne accès au coffre-fort.
- Le QR code est aussi proposé sur la **page de connexion** (« Installer l'application sur mon téléphone »).
- L'application web installable (manifeste et service worker du lot 22) offre une icône sur l'écran d'accueil, le plein écran, des raccourcis et une page hors ligne.
- Les QR codes sont générés côté serveur avec la bibliothèque libre `qrcode`. L'adresse vient de `PUBLIC_URL` ou, à défaut, des en-têtes de la requête (Render).
- Nouvelle catégorie de menu **Services** : prime mobilité, santé et bien-être, coffre-fort, règlement intérieur, actualités, offres du CSE, application mobile.
- Test : `tests/e2e/lot40.js`.

## Lot 54 : deux environnements, recette et production

- **Production** : `octopus-sirh` sur la base PostgreSQL Render (`DATABASE_URL`). Rien ne change.
- **Recette** : nouveau service `octopus-sirh-recette` dans `render.yaml`. C'est le même code avec `ENVIRONNEMENT=recette`, démarré par `npm run start:recette`.
  - En recette, l'application **n'utilise jamais `DATABASE_URL`** : un garde-fou dans `src/lib/environnement.ts` est vérifié par un test, et le script refuse de démarrer si la base de recette est celle de production.
  - Base de recette : `DATABASE_URL_RECETTE` si elle est renseignée (une autre base PostgreSQL, par exemple chez un hébergeur gratuit, car l'offre gratuite Render n'autorise qu'une base). Sinon, base embarquée PGlite (`.data-recette`), **réinitialisée à chaque déploiement** : c'est une recette « jetable », rechargée avec le CSV et les données de démonstration.
  - Les mots de passe de démonstration sont les mêmes qu'en production (empreintes uniquement) ; les raccourcis de connexion RH, Manager et Salarié fonctionnent.
  - Un **bandeau RECETTE** rayé s'affiche en haut de chaque page, avec le titre d'onglet « [RECETTE] » et une étiquette à côté du logo.
- Usage conseillé : déployer et tester en recette, puis promouvoir en production. Sur Render, chaque service suit la branche `main` ; pour une vraie promotion, faire pointer la recette sur une branche `recette`.
- Offre gratuite Render : les services gratuits se mettent en veille après inactivité, et les heures d'instance sont partagées entre les trois services.

## Lot 55 : DataLab et centre d'anomalies de paie

- **Contrôles DataLab → centre d'anomalies** : un bouton exécute les requêtes de contrôle du DataLab sur la période. Il couvre notamment les minima, les variations de brut, le net négatif, les absences GTA non reprises, les primes inhabituelles et les rappels sans commentaire.
  - Chaque salarié détecté devient une anomalie (code `DL_…`, priorité alerte) avec le détail des valeurs.
  - Les anomalies DataLab qui ne ressortent plus sont résolues automatiquement, sans doublon. Les contrôles du calcul ne les effacent pas.
- **Synthèse par contrôle** : nombre à traiter, bloquantes, justifiées et total. Un lien filtre la liste sur un contrôle.
- **Récurrence** : badge « récurrente » quand la même anomalie (même salarié, même contrôle) existait déjà le mois précédent.
- **Actions groupées** sur les anomalies cochées : prise en charge, ou justification avec une décision commune. Les alertes seulement : une anomalie bloquante doit toujours être corrigée. Les actions sont tracées au journal.
- La **« fiche de paie modèle »** (autre présentation du bulletin) attend le modèle fourni par l'utilisateur.
- Tests : `tests/datalab.test.ts` (complété) et `tests/e2e/lot28.js` (38 contrôles).

## Correctifs du 19 novembre 2026

- **Mode de déplacement dans le dossier** : le mode choisi pour la prime mobilité (vélo, à pied, transports…) apparaît dans l'onglet *Synthèse* du dossier collaborateur et dans *Mon profil*. On y voit aussi le montant de la prime (pour les profils autorisés à voir la rémunération), la date d'effet, l'éventuel choix en attente et un lien pour le modifier.
- **Langue anglaise sur les écrans** : en plus du menu, les écrans sont traduits (accueil, absences, calendrier, profil, paramètres, dossier, démarches et déclarations, formation, entretiens, prime mobilité, santé et bien-être, actualités, offres du CSE, coffre-fort, application, Octo, organigramme, notifications, gestion des temps, volet droit).
  - Fonctionnement : un dictionnaire (`src/lib/i18n-pages-en.ts`) est appliqué dans le navigateur, y compris aux contenus chargés après coup.
  - Restent en français : les données (noms, intitulés de postes, organismes) et les textes juridiques longs.
- **Échéances toujours à venir** : chaque jour, si un événement de démonstration récurrent n'a plus de date future (séminaire des managers, petit-déjeuner d'accueil, exercice d'évacuation), une nouvelle occurrence est **ajoutée**. De même, chaque formation garde au moins une session future. Rien n'est modifié ni supprimé, et la démonstration reste vivante quelle que soit la date de présentation.
- **Cloche des notifications rafraîchie** :
  - ouvrir une notification la marque comme lue et met à jour le compteur ;
  - après une action (validation ou refus d'une absence, d'une formation, d'un choix de mobilité, d'une déclaration, d'un contrat, suivi d'un signalement, entretien), les notifications qui menaient à cette page sont soldées et le compteur se met à jour sans recharger.
- **Menu** : replier une catégorie ou ajouter un favori reste acquis à l'écran (l'état ne se rétablissait plus à l'ancien après l'enregistrement).
- Test : `tests/e2e/lot41.js` (11 contrôles), `tests/volet.test.ts` complété.

## Lot 56 : RGPD

- **Bandeau RGPD fixe** en bas de chaque écran, sur le portail et sur les pages publiques (connexion, signature de contrat, coffre-fort). Il reste visible sans défiler, même sur mobile, et ne s'imprime pas. Il contient :
  - **RGPD** (page dédiée) ;
  - Charte des données ;
  - Mes droits ;
  - lien direct vers le **règlement (UE) 2016/679** (EUR-Lex) ;
  - CNIL ;
  - contact du DPO (fictif).
- **Charte de protection des données personnelles** : le modèle fourni est repris intégralement (articles 1 à 17) et complété avec les informations du règlement intérieur. On y trouve la société, l'adresse, la version, la date d'application, la signature de la PDG, le renvoi aux articles 6, 7 et 8 du RI, le DPO, le délai de réponse d'un mois et la notification CNIL sous 72 h.
  - La charte est **téléchargeable en PDF**.
  - Le salarié la **signe électroniquement** : prénom et nom saisis à l'identique, case « Lu et approuvé », empreinte SHA-256. Le **PDF signé est classé dans son dossier** (nouvelle catégorie « Charte »), donc aussi dans son coffre-fort, et il est exportable et imprimable.
- **Droits des personnes** :
  - téléchargement de toutes ses données en JSON (accès et portabilité), sans mot de passe ni contenu de fichier ;
  - formulaire d'exercice des droits (accès, rectification, effacement, limitation, opposition, portabilité), transmis à la RH et au DPO et suivi dans Démarches RH (nouveau type « Exercice de mes droits RGPD »).
- **Registre des traitements du SIRH** (art. 30) : finalités, bases légales, données et durées de conservation, d'après le référentiel CNIL RH du 2 avril 2026 et le Code du travail. À valider par un DPO réel.
- **RH** : taux de signature de la charte et relance des non-signataires par notification.
- Page publique `/confidentialite` (sans connexion). Libellés traduits en anglais.
- Base : table `signatures_documents` (migration 0027). Tests : `tests/rgpd.test.ts`, `tests/e2e/lot42.js` (13 contrôles).

## Lot 57 : gestionnaire de rendez-vous

- Page `/rendez-vous` (menu *Mon espace*) : propositions à répondre, rendez-vous organisés et rendez-vous à venir.
- **Proposer un rendez-vous** (manager pour son équipe, RH pour tout le personnel). On choisit :
  - l'objet ;
  - le type : RH, projet, réunion, entretien, autre ;
  - la modalité : sur place (lieu), en visio, par téléphone ;
  - la durée ;
  - un ou plusieurs participants.
- **Créneaux suggérés d'après le calendrier de l'organisateur** : jours ouvrés, 9 h-12 h et 14 h-18 h, hors week-ends, jours fériés, absences et rendez-vous déjà pris, au plus 3 par jour. On peut aussi ajouter des créneaux libres. Un créneau en conflit avec l'agenda de l'organisateur est refusé.
- **Deux organisations** :
  - **un rendez-vous par personne** : chacun réserve son créneau, comme sur Doctolib, et un créneau pris n'est plus proposé aux autres ;
  - **un rendez-vous commun** : chacun vote, puis l'organisateur retient un créneau (par défaut le plus choisi).
- Le collaborateur reçoit une **alerte** (notification et proposition « À choisir » dans son calendrier). Il choisit son créneau, ou indique « aucun ne convient » avec ses disponibilités.
- **Validation par l'organisateur** : le rendez-vous est alors **inséré automatiquement dans le calendrier** des personnes concernées (nouvelle catégorie « Mes rendez-vous », lien direct vers le rendez-vous) et dans l'export iCalendar (.ics).
- **Visio** : un lien Jitsi Meet est créé automatiquement (gratuit, sans compte), sauf si l'organisateur colle un lien Teams, Zoom, Google Meet ou Whereby. Le bouton « Rejoindre la visio » est actif une fois le rendez-vous confirmé.
- **Modifier** (objet, modalité, lieu, lien, message), **reporter** (nouveaux créneaux, les anciens sont conservés mais désactivés, chacun rechoisit) et **supprimer** (motif obligatoire) : chaque action **notifie les participants** et s'inscrit dans l'historique daté du rendez-vous et au journal.
- Fuseau horaire de Paris géré (heures d'été et d'hiver).
- Base : tables `rendez_vous`, `rdv_creneaux` et `rdv_participants` (migration 0028). Tests : `tests/rdv.test.ts`, `tests/e2e/lot43.js` (12 contrôles).

## Lot 58 : retranscription d'entretien

- Depuis un rendez-vous confirmé, bouton **Enregistrement et compte-rendu** (page `/rendez-vous/[id]/entretien`). Le lien de visio (Jitsi, ou Teams/Zoom collé) y est repris.
- **Accords** : l'organisateur propose l'enregistrement après une information RGPD (finalité, consentement libre, reconnaissance vocale, IA, droit d'arrêt, effacement). Chaque personne présente accepte ou refuse ; chaque décision est **horodatée**. Sans l'accord de tous, aucune captation : l'entretien a lieu normalement.
- **Captation** : reconnaissance vocale du navigateur de l'organisateur (Chrome ou Edge, en français ; Chrome transmet le son à Google pour la transcription, ce qui est annoncé). Aucun fichier audio n'est conservé. Si le navigateur ne la propose pas, l'organisateur saisit des notes.
- **Arrêt à la demande** : tout participant clique sur « Arrêter la captation ». Elle s'interrompt aussitôt, aucun texte n'est plus accepté et la reprise est bloquée tant que la personne n'a pas levé sa demande. L'entretien continue. Retirer son accord a le même effet.
- **Compte-rendu** : en fin d'entretien, le formulaire RH type est pré-rempli (points abordés, bilan, difficultés, objectifs, formation, évolution, conclusions, commentaires) :
  - par l'IA Claude si la variable `ANTHROPIC_API_KEY` est définie sur Render (service payant, facultatif ; modèle réglable par `ANTHROPIC_MODEL`) ;
  - sinon par un tri local par mots-clés, sans IA externe.
  - Le manager le modifie à l'écran ou le **télécharge en Word (.docx)**.
- **Mentions automatiques** dans le Word et le PDF : accords à l'enregistrement et à la retranscription (noms et heures), plages de captation, arrêts demandés, mode de rédaction (IA Claude ou traitement local) et prises de connaissance.
- **Prise de connaissance** : après finalisation, chaque personne présente est notifiée et confirme sa lecture (horodatée, avec un commentaire facultatif ajouté au compte-rendu). Quand tout le monde l'a fait, le **PDF est versé dans le dossier** de chaque participant (catégorie « Entretien »), et la transcription brute est effacée. Le salarié peut l'ouvrir, le télécharger et l'imprimer.
- Limite : pour un rendez-vous « un par personne » avec plusieurs invités, l'enregistrement est refusé (un entretien = un rendez-vous).
- Base : table `entretiens_rdv` (migration 0029). Tests : `tests/entretien.test.ts`, `tests/e2e/lot44.js` (15 contrôles).

## Lot 59 : module Reporting

- Menu **Pilotage > Reporting** (RH et managers), deux onglets : **Mes rapports** et **Créer un nouveau rapport**.
- **Colonnes** : 54 informations, groupées et cherchables : identité, poste et organisation (service, entreprise, localisation, CSP, manager), contrat, rémunération, temps et congés, informations personnelles, formation, carrière et entretiens, santé et sécurité.
- **Filtres de population** : présents à une date, présents sur une période, entrées, sorties ou tous ; puis service, entreprise, localisation, CSP, type de contrat, manager et recherche libre.
- **Boutons** :
  - **Prévisualiser** : affiche les 10 premières lignes et le total.
  - **Exporter en Excel** : tableau filtrable, plus un onglet qui rappelle les paramètres.
  - **Enregistrer** : titre, description et partage avec des personnes ou des services.
- **Rapports enregistrés** :
  - à la régénération, les filtres sont repris et restent modifiables, avec une date ou une période selon les colonnes choisies ;
  - **Dupliquer** crée une copie modifiable, qui s'enregistre comme nouveau rapport ;
  - seul l'auteur peut modifier ou supprimer un rapport.
- **Droits et partage** :
  - chaque personne génère un rapport avec ses propres droits : un manager ne voit que son équipe, jamais les colonnes réservées aux RH (salaire, données personnelles, potentiel) ;
  - le partage est possible avec les RH et les managers, qui reçoivent une notification.
- Table `rapports` (migration 0030). Tests : `tests/reporting.test.ts`, `tests/e2e/lot45.js` (18 contrôles).

## Lot 60 : correctifs Rendez-vous et Absences

**Proposer un rendez-vous**
- Le formulaire prend toute la largeur disponible.
- Les participants ont une barre de recherche (nom, poste, service).
- La durée se saisit librement, de 15 à 240 minutes, avec des valeurs proposées.
- **Créneaux communs** : une fois les participants cochés, les créneaux libres pour tous apparaissent en vert. Un participant compte comme indisponible s'il a une absence validée ou demandée, ou un autre rendez-vous confirmé. On peut n'afficher que ces créneaux communs.
- **Rendez-vous imposé** : un seul créneau, sans vote. Il est confirmé d'office et inscrit dans les calendriers. Le reporter le reconfirme directement sur le nouveau créneau.
- **Pièces jointes et liens** : jusqu'à 5 fichiers (PDF, images ou Word, 5 Mo chacun, format vérifié sur le contenu) et 10 liens https. Ils sont visibles de l'organisateur et des participants uniquement.

**Absences**
- Nouveaux types : Congé Compte Épargne Temps, Activité syndicale, Congé Événement familial.
- Activité syndicale demande sa nature : heures de délégation, formation syndicale ou exercice d'un mandat.
- Événement familial demande son motif, parmi 11 (mariage ou PACS, naissance, décès d'un proche…).
- **Pièce justificative obligatoire** pour un événement familial ou une maladie. Elle est rangée dans le dossier du salarié. L'arrêt maladie reste visible des seuls RH : le manager voit seulement « Fourni ».

**Absences de l'entreprise** (et de mon équipe)
- Les commentaires « [démo] données fictives » s'affichent sous forme d'exemples réalistes, sans modifier les données.
- Nouvelles colonnes : date d'envoi et justificatif.
- Nouvelle liste « Toutes les demandes » : filtres (collaborateur, service, type, statut, date d'envoi, période), tri (date d'envoi, collaborateur, service, début) et 15 demandes par page.

Migration 0031. Tests : `tests/rdv-lot60.test.ts`, `tests/absences-lot60.test.ts`, `tests/e2e/lot46.js` (18 contrôles).

## Lot 61 : ajustements d'écrans

- **Cycles horaires** : le tableau « Cycles de tous les salariés » prend toute la largeur, avec des colonnes équilibrées. Le bloc « Changer le cycle des personnes cochées » est passé au-dessus du tableau.
- **GTA** :
  - **Saisie en masse** : le formulaire de requête prend toute la largeur. La matrice se filtre par service, établissement, entreprise, manager et salarié, et se trie par salarié, service, établissement, entreprise ou manager. Chaque ligne affiche l'établissement et le manager.
  - **Anomalies, validation et clôture** : le tableau des salariés prend toute la largeur.
- **Calendrier** :
  - pastilles de couleur dans « Afficher », avec une légende détaillée pour les absences ;
  - recherche d'un salarié ;
  - les rendez-vous passent en bleu pour se distinguer des événements RH.
- **Organigramme** :
  - centré ;
  - photo du profil, ou initiales sur fond de couleur ;
  - e-mail professionnel et ligne professionnelle, fictive : le numéro personnel n'est jamais affiché (RGPD).
- **Santé et bien-être** : les options « Vous êtes » sont alignées. Le signalement accepte jusqu'à 5 pièces jointes, lisibles par les RH et l'auteur uniquement ; chaque consultation est journalisée.
- **Alertes** : quatre nouvelles sortes d'alertes, calculées sur les données :
  - visite médicale à planifier ou en retard ;
  - habilitation à renouveler ou expirée ;
  - reliquat de congés payés (15 jours ou plus avant le 31 mai) ;
  - entretien professionnel tous les 2 ans.
- **Sorties** : recherche, filtres (service, contrat, dates de sortie), tri, et 10 départs par page.

Migration 0032. Tests : `tests/alertes-lot61.test.ts`, `tests/e2e/lot47.js` (18 contrôles).

## Lot 62 : exports PowerPoint et Excel

- **Tableau de bord direction > Exporter en PowerPoint** : une présentation 16:9 qui reprend les filtres de la page. Elle contient :
  - une couverture et une diapositive de 7 chiffres clés ;
  - des graphiques natifs, donc modifiables dans PowerPoint : effectif, entrées et sorties, masse salariale, absentéisme, contrats, services ;
  - le tableau des indicateurs par service.
- **Tableau de bord des effectifs** :
  - **Exporter en PowerPoint** : chiffres clés, contrats, pyramide des âges, effectif et ancienneté par service ;
  - **Exporter en Excel** : liste complète des personnes en poste (identité, poste, service, entreprise, localisation, CSP, manager, contrat, ancienneté, temps de travail, âge, salaires, soldes), via le moteur du Reporting.
- Réservé aux RH. Chaque export est journalisé. Librairie `pptxgenjs`. Tests : `tests/pptx.test.ts`, `tests/e2e/lot48.js` (7 contrôles).

## Lot 63 : Entrées (postes et circuit du contrat)

**Postes**
- Onglets : Postes, **Postes à pourvoir** (ouverts sans salarié rattaché), **Créer un poste**, Contrats.
- Création d'un poste :
  - la classification se choisit parmi celles de l'entreprise ;
  - le salaire de référence se saisit en **annuel brut** (conservé en mensuel comme dans le dossier salarié) ;
  - le manager se choisit dans une liste déroulante, avec une recherche par nom ;
  - une fiche de poste est facultative.
- Cliquer sur un code poste ouvre son détail : caractéristiques, **fiche de poste** (un modèle est proposé, modifiable par la RH), **salariés rattachés** et contrats.

**Nouveau contrat**
- Il reprend les éléments du poste : CSP, classification, service, localisation, manager.
- Le salaire se saisit en annuel brut.
- **Période d'essai calculée automatiquement** :
  - CDI selon la CSP : employé 2 mois, agent de maîtrise 3 mois, cadre 4 mois. Ce sont les valeurs du cahier des charges, à vérifier avec la convention.
  - CDD : 1 jour par semaine, plafonné à 2 semaines ou à 1 mois (art. L1242-10).
  - Alternance : 45 jours.

**Étape « Création du contrat »**, avant la validation RH
- La RH en charge complète les informations et prévisualise le contrat.
- Elle peut **inviter d'autres RH ou le manager** à la rédaction ; les invités reçoivent une alerte et un courriel.
- **Lien pour le futur salarié** (30 jours, page publique `/embauche/...`), envoyé par un bouton avec un message proposé et modifiable. Le futur salarié y saisit :
  - nationalité, avec passeport ou titre de séjour obligatoire s'il n'est pas français ;
  - date et lieu de naissance, numéro de sécurité sociale (clé contrôlée, masqué à l'affichage) ;
  - photo, téléphone, adresse, contact d'urgence, situation familiale.
- Ces informations alimentent le contrat, puis le dossier à la création du profil (informations personnelles et pièces).

**Circuit**
- Création → validation RH → validation du manager → signature du RRH → signature du salarié → création du profil.
- Chaque étape affiche le nom des personnes concernées. Le responsable reçoit une **alerte et un courriel**. Il n'y a pas de vrai courriel : chaque envoi est tracé dans le contrat.
- Une fois envoyé en validation, le contrat est **en lecture seule**. Un **rejet** le renvoie en création, avec le motif affiché.

**Aperçu et commentaires**
- Aperçu du contrat à l'écran : on **surligne un passage pour le commenter**, et les commentaires restent surlignés et numérotés.
- **PDF téléchargeable**, avec le filigrane « PROJET » tant que le contrat n'est pas signé.

Migration 0033. Tests : `tests/entree-lot63.test.ts`, `tests/entree.test.ts` (mis à jour), `tests/e2e/lot49.js` (22 contrôles), `tests/e2e/lot38.js` (adapté).

## Lot 64 : interface entièrement en anglais

- Quand la langue choisie est l'anglais (Paramètres), **tous les écrans** s'affichent en anglais britannique, page Paramètres comprise. Cela couvre les modules, les formulaires, les messages, la charte RGPD, le règlement intérieur et les infobulles.
- **Dictionnaire** : environ 1 600 textes supplémentaires dans `src/lib/i18n-pages-en-2.ts`.
- **Textes contenant des nombres** : ils passent par des modèles (`MODELES_EN`, où « # » remplace chaque nombre).
- **Phrases composées avec une partie variable** : elles passent par des motifs (`MOTIFS_EN_2`).
- Les données saisies (noms, intitulés de poste, contenus d'actualités) restent telles quelles.
- **Outil de contrôle** : `tests/e2e/zz-crawl.js` parcourt une centaine d'écrans en anglais et liste les textes restés en français. Il n'est pas lancé dans la campagne.
- Test : `tests/e2e/lot50.js` (12 contrôles : mots attendus en anglais et moins de 5 % de lignes en français par écran).

## Lot 65 : codes emploi, positions et grille de rémunération

- **Codes Emploi** (ancien onglet « Postes ») : un emploi regroupe plusieurs positions, donc plusieurs salariés. Les emplois sont créés automatiquement à partir des postes existants (même intitulé, même service), sans rien écraser. Leur code est de la forme `EMP-SERVICE-001`.
  - **Colonnes** : code grille (lien vers la grille), nombre de positions (occupées, à pourvoir), emploi du manager (lien vers sa page) et colonne **« Ajouter une position »**. Les colonnes Statut et Salaire de référence ont été retirées.
  - **Bouton « + »** : il ouvre une fenêtre où l'on vérifie ou complète l'établissement, le manager, le type de contrat et le salaire.
    - Sans salarié choisi, la position va dans **« Positions à pourvoir »**.
    - Avec un salarié, la position est pourvue. S'il occupait une autre position, celle-ci redevient à pourvoir (mobilité).
  - **Export Excel** : `/api/entree/emplois`.
- **Page d'un code emploi** (`/entree/emplois/[id]`) : grille, emploi du manager, emplois encadrés, positions. La fiche de l'emploi est en 4 rubriques : Mission principale, Activités, Compétences attendues, Conditions d'exercice.
- **Créer un Emploi** :
  - on peut partir d'un emploi existant, choisi par recherche et liste déroulante, et en recopier les informations et la fiche ;
  - pas de date de fin pour un CDI : la date de fin prévue n'apparaît que pour les autres contrats.
- **Grille Rémunération** : 10 niveaux en salaire annuel brut, le code 10 correspondant au management et à la direction. Sous chaque niveau sont listés les codes emploi rattachés.
- **Codes Positions** : toutes les positions, chacune avec un code unique dans l'entreprise. Filtres : code emploi, entreprise, manager, service, statut, texte. Export Excel avec les filtres (`/api/entree/positions`).
- **Positions à pourvoir** (ancien « Postes à pourvoir ») : colonnes Code position et Code emploi.
- **Technique** : table `emplois` et colonne `postes.id_emploi` (migration 0034). La table `postes` porte désormais les positions.
- **Tests** : `tests/entree-lot65.test.ts`, e2e `tests/e2e/lot51.js` (15 contrôles), lots 38, 49 et 50 adaptés.

## Lot 66 : contrats d'embauche (rédaction directe, lien, interlocuteurs)

- **Rédiger le contrat** : à l'étape « Création du contrat », la RH ou un rédacteur invité modifie directement le texte du contrat (préambule et chaque article). Il peut aussi ajouter des clauses particulières, qui deviennent un article supplémentaire.
  - Seuls les passages modifiés sont conservés (`contrats_embauche.texte_modifie`, migration 0035). Ils sont signalés « rédigé à la main » dans l'aperçu.
  - Les autres passages restent générés automatiquement.
  - « Rétablir le texte automatique » revient au modèle.
- **Informations du futur salarié** :
  - le lien complet est affiché avec un bouton **« Copier le lien »** ;
  - le courriel généré contient le lien complet (adresse du site comprise), à l'endroit marqué `{lien}` dans le message ;
  - les informations transmises s'affichent dans ce même bloc et mettent le contrat à jour : date de naissance, et préambule régénéré (identité, adresse, NIR masqué).
- **Une seule personne nommée par étape** : elle est la seule prévenue (alerte et courriel).
  - Création, validation RH, contrat signé : la RH en charge.
  - Validation manager : le manager de la position.
  - Signature : le RRH (utilisateur RH dont le poste est DRH ou RRH, sinon la RH en charge).
  - Signature électronique : le futur salarié.
- **Remerciement** : après « Transmettre mes informations », la page affiche « Merci pour ces informations ! Vous recevrez votre contrat prochainement, pour toutes questions n'hésitez pas à contacter » suivi du nom et de l'e-mail de la RH en charge. Un bouton permet de corriger ses informations.
- **Tests** : `tests/entree-lot66.test.ts`, e2e `tests/e2e/lot49.js` (30 contrôles).

## Lot 67 : reporting, rendez-vous et calendrier

- **Reporting**
  - Chaque groupe de cases a un bouton **« Tout cocher »** (vert) et un bouton **« Tout décocher »** (rouge), côte à côte.
  - **Manager** : barre de recherche et liste déroulante.
  - **« Nom, matricule ou poste »** : des suggestions s'affichent pendant la saisie (dès 2 lettres, au clavier ou à la souris). On peut choisir une ou plusieurs personnes, affichées en pastilles qu'on retire d'un clic (filtre `f_personnes`). Le texte libre reste un filtre.
  - **Dates et période vides par défaut** : le calcul utilise alors la date du jour et la période du 1er janvier à aujourd'hui. Seules les dates saisies sont conservées dans l'adresse et après enregistrement.
  - **Partage avec un service** : tout le service (RH et managers) ou seulement ses managers (valeur `SERVICE:managers`).
  - **Suppression** directement depuis « Mes rapports » (icône corbeille).
- **Rendez-vous**
  - L'organisation se choisit avec trois cartes courtes : Individuel, Collectif, Imposé, avec une ligne d'explication chacune, au lieu d'une liste de phrases.
  - Les créneaux proposés sont regroupés par jour (en-tête avec le nombre de créneaux), avec une légende : libre pour tous, au moins un indisponible.
- **Calendrier**
  - Libellés courts et harmonisés : Absences, Formations, Entretiens annuels, Recrutement, Événements RH, Rendez-vous. Le détail apparaît en infobulle.
  - Une couleur distincte par catégorie, identique dans la légende, la grille et l'agenda, avec un liseré à gauche des événements.
  - Les absences sont déclinées : congés payés, RTT, maladie, autres.
- **Tests** : `tests/reporting-lot67.test.ts`, e2e `tests/e2e/lot52.js` (17 contrôles), lots 45 et 46 adaptés.

## Lot 68 : menu en arbre, interface harmonisée, identité visuelle, organigramme

- **Menu latéral en arbre** : domaine → fonctionnalités → sous-pages, filtré selon le rôle.
  - Domaines : Portail RH, Administration du personnel, Temps et activités (GTA), Paie, Talents, Services et avantages, Pilotage, Administration.
  - Chaque domaine se replie (état mémorisé). Les fonctionnalités à sous-pages ont une flèche de dépliage : Entrées, Documents, Absences, Cycles, GTA, Paie (11 sous-pages), Recrutement, Formation, Entretiens, Démarches.
  - Une branche est ouverte d'office quand on s'y trouve. La sous-page active est mise en évidence et les favoris sont conservés.
- **Interface harmonisée** :
  - toutes les pages ont la même largeur (1 400 px maximum, centrée) et les mêmes marges : fini les pages collées à gauche ou centrées selon le module ;
  - palette bleu électrique reprise du visuel Octopus, ombres douces, coins arrondis, barre du haut en verre dépoli, indicateurs à liseré dégradé, survol des lignes de tableau ;
  - espacements uniformes entre titres et tableaux.
- **Identité visuelle** :
  - le visuel Octopus illustre la page de connexion, avec un fondu en haut et en bas ;
  - la mascotte, détourée, sert de logo dans le menu et d'icône d'application (PWA : 192 px, 512 px, icône « maskable » et icône Apple). Le manifeste passe aux couleurs nuit (`#03122b`).
- **Organigramme en cartes**, au format classique :
  - la direction en haut, ses rattachés directs en colonnes reliées par une barre, puis les équipes empilées et repliables sous chaque responsable ;
  - chaque carte montre la photo ou les initiales, le nom, la fonction entre parenthèses, le service, et l'e-mail et le téléphone au survol ;
  - l'organigramme s'ouvre centré sur la direction.
- **Tests** : e2e `tests/e2e/lot53.js` (10 contrôles), lots 31 et 40 adaptés ; outil de captures `tests/e2e/zz-captures.js` (hors campagne).

## Lot 69 : Entrée, contrats, lien du futur salarié, signature

- **Module Entrée**
  - Plus de description sous le titre.
  - La description de la grille est raccourcie : « Grille interne de rémunération (salaire annuel brut, base temps plein) ».
  - L'onglet « Créer un Emploi » disparaît. Les Codes Emploi s'ouvrent sur « Souhaitez-vous créer un nouveau code emploi ? » avec un bouton **+**. Le bouton ouvre la création dans une fenêtre repensée en 4 blocs : partir d'un emploi existant, identification, rémunération et contrat, fiche. L'ancienne adresse `?vue=creer` ouvre directement cette fenêtre.
  - **Codes position** au format `POS-00001`, distincts des codes emploi. Les codes existants sont renumérotés une seule fois (journal « positions_recodees »), et un code position ne peut pas commencer par `EMP-`.
  - **Positions à pourvoir** : colonne corbeille. La position est effacée si aucun contrat ne s'y rattache, sinon fermée. La corbeille est remplacée par « — » si un contrat est en cours.
  - **Référentiel des codes emploi** fourni par la RH (50 emplois, intitulés et codes grille, `REFERENTIEL_EMPLOIS`). Il est appliqué une seule fois, positions comprises (journal « referentiel_emplois »). Les modifications ultérieures de la RH ne sont pas écrasées.
- **Contrats**
  - **Jamais de date de fin en CDI** : le champ est absent du formulaire et masqué par CSS même avant le chargement du script, la date de fin est ignorée côté serveur et non affichée.
  - Salaire vide par défaut (le salaire de référence de la position est rappelé en aide).
  - Plus de date de naissance à saisir : le futur salarié la fournit.
- **Étape « 1. Création du contrat » en onglets** : Compléter les informations, Récupérer les informations du salarié, Rédiger le contrat (avec la co-rédaction), Prévisualiser le contrat (avec les commentaires).
- **Lien du futur salarié**
  - Page repensée en 4 blocs numérotés : identité, coordonnées, contact d'urgence, pièces.
  - Pièces déposées dans des zones cliquables avec aperçu (photo ronde, image ou PDF).
  - **Contact d'urgence en 4 champs** : nom, lien, téléphone, e-mail facultatif. Une ligne de synthèse alimente le dossier salarié.
  - **Envoi réparé** :
    - le formulaire n'est plus vidé en cas d'erreur (saisies et fichiers conservés) ;
    - les photos du téléphone (lourdes ou en HEIC) sont converties en JPEG de 1 800 px au plus avant l'envoi.
  - Après « Transmettre », les informations et les vignettes des pièces apparaissent dans l'onglet « Récupérer les informations du salarié », et le contrat est mis à jour.
- **Signature par le salarié**
  - Le lien affiche le contrat en PDF (cadre sur ordinateur, texte lisible sur téléphone) avec un bouton « Ouvrir le PDF » (`/api/signature/[jeton]/pdf`).
  - Il recueille une **signature manuscrite** à la souris ou au doigt (composant `SignatureManuscrite`, réutilisable).
  - « Signer électroniquement » transmet la signature à Octopus : statut « signé », alerte à la RH, image insérée dans le PDF du contrat.
  - `X-Frame-Options` passe à `SAMEORIGIN` pour permettre l'aperçu du PDF dans la page.
- **Tests** : `tests/entree-lot69.test.ts`, e2e lots 38, 49 et 51 adaptés (signature dessinée, onglets, corbeille, codes POS-, référentiel).

## Lot 70 : Sorties (motifs, démarche, délais, checklist d'offboarding)

- **Ajouter une sortie** depuis le module Sorties (bouton +, fenêtre en 3 blocs) :
  - on choisit le collaborateur, le motif et la date de notification ;
  - la démarche, les délais à respecter et la checklist s'affichent aussitôt, avant l'enregistrement ;
  - la date de sortie est conseillée : notification + préavis, ou délais de la rupture conventionnelle, ou terme du CDD.
- **10 motifs**, dont le nouveau « Licenciement économique ». Pour chaque motif, la démarche est décrite étape par étape et les délais sont précisés :
  - préavis selon la convention collective IDCC 2216 et la catégorie : démission 1, 2 ou 3 mois ; licenciement 1 ou 2 mois pour un employé selon l'ancienneté, 2 mois pour un agent de maîtrise, 3 mois pour un cadre ; retraite jusqu'à 6 mois pour un cadre ;
  - rupture conventionnelle : rétractation de 15 jours calendaires, homologation de 15 jours ouvrables ;
  - licenciement : délais de convocation et de notification ; licenciement économique : CSP, information de la DREETS, priorité de réembauche ;
  - délais de prévenance de la période d'essai, indemnité de fin de CDD.
  - Fonctions pures : `procedureSortie`, `preavisMois`, `sortieConseillee` (`src/lib/offboarding.ts`). Le contenu est indicatif, à faire valider par un juriste.
- **Checklist d'offboarding selon le motif**, en 6 catégories : légal, administratif, paie, matériel, accès, humain. Elle couvre notamment le certificat de travail, l'attestation France Travail, le solde de tout compte, la DSN de fin de contrat (dans les 5 jours), la portabilité mutuelle et prévoyance, la restitution du matériel et du badge, la coupure des accès, l'entretien de départ et la passation. Chaque tâche a son responsable et son échéance, calculée à partir de la date de sortie (colonne `offboarding_taches.categorie`, migration 0036).
- **Page d'une sortie** (`/sorties/[id]`) : motif, date, catégorie, avancement, démarche et délais, checklist par catégorie à cocher. La liste des départs y renvoie par « Démarche et checklist », et le dossier salarié affiche aussi la checklist par catégorie.
- **Tests** : `tests/offboarding-lot70.test.ts`, e2e `tests/e2e/lot54.js` (9 contrôles), lot 18 adapté.

## Lot 71 : mobile, calendrier, recherche dans le menu, signature manuscrite, organigramme PDF

- **Mobile** : le menu latéral se referme automatiquement dès qu'une page est choisie (clic sur un lien ou changement de page).
- **Recherche dans le menu**, au-dessus des favoris : elle trouve fonctionnalités et sous-pages sans tenir compte des accents ni des majuscules, et affiche le chemin dans l'arborescence (ex. « Paie › Dossiers de paie »). Entrée ouvre le premier résultat, Échap efface.
- **Calendrier au mois, à la semaine ou au jour**, sur ordinateur comme sur téléphone (`?vue=mois|semaine|jour&date=`) :
  - navigation précédent / suivant adaptée à la vue, bouton « Aujourd'hui » ;
  - un clic sur un numéro de jour ouvre la vue du jour ;
  - la semaine s'affiche en 7 colonnes de cartes (une colonne par ligne sur téléphone) ;
  - le jour sépare « Toute la journée » et « Horaires ».
- **Signature manuscrite** à la souris ou au doigt (composant `SignatureManuscrite`), insérée dans l'encart prévu du PDF :
  - **charte RGPD** : elle remplace la saisie du nom ;
  - **règlement intérieur** : on ne fait plus seulement « J'ai pris connaissance », on signe ; l'exemplaire signé est classé dans le dossier et la signature vaut prise de connaissance ;
  - **contrat de travail** (lot 69).
  - Image contrôlée côté serveur (`src/lib/signature-image.ts`), colonne `signatures_documents.image` (migration 0037).
- **Organigramme téléchargeable en PDF** (`/api/organigramme`, mêmes filtres que la page) : A3 paysage. Une vue d'ensemble montre la direction et ses rattachés reliés par une barre, puis chaque branche a sa page avec les équipes empilées, au format cartes (initiales colorées, nom, fonction, service).
- **Prime mobilité, valorisation RSE** : le graphique passe en barres horizontales triées, avec les libellés lisibles en entier (plus de chevauchement sur l'axe des abscisses).
- **Tests** : `tests/lot71.test.ts`, e2e `tests/e2e/lot55.js` (12 contrôles), lot 42 adapté (charte signée à la main).

## Entreprise Nereis

L'entreprise fictive s'appelle désormais **Nereis** (Octopus reste le nom du logiciel).
- Nom par défaut de l'entreprise : « Nereis (société fictive) », repris dans l'en-tête de tous les PDF (attestations, bulletins, contrats, charte RGPD, règlement intérieur, organigramme), le bas du menu et le texte des chartes.
- Sociétés de l'organisation : « Nereis Distribution » et « Nereis Logistique » (organigramme, filtres, reporting, saisie en masse GTA, positions). Les rapports enregistrés avec l'ancien nom (« Octopus Distribution / Logistique ») continuent de filtrer correctement.
- Au démarrage (production et recette), le nom enregistré dans Réglages est remplacé **une seule fois** s'il vaut encore l'ancien nom par défaut ; un nom saisi par les RH est conservé. L'opération est tracée au journal (« Entreprise renommée (Nereis) »).
- Inchangés : les adresses de connexion `@entreprise.fr` et les mots de passe ; les documents déjà générés et signés gardent le nom de leur date.

Aucune migration. Test : `tests/nereis.test.ts`.

## Correctif du 25/11 — caractères dans les PDF

Les montants formatés à la française (« 24 600,00 ») et le numéro de sécurité sociale masqué (« •••• ») s'affichaient avec des « ? » dans les PDF : les polices standard des PDF ne connaissent ni les espaces insécables ni les puces. Les 12 générateurs de PDF remplacent désormais ces caractères (espace normale, astérisque). Défaut trouvé en relisant les PDF, pas par les tests : test ajouté `tests/pdf-caracteres.test.ts`. Tests e2e lot 36 (société Nereis) et lot 42 (export RGPD indépendant de l'ordre des parcours) mis à jour.

## Lot 72 — Contrat, compte du nouveau salarié, signatures PDF, espacements

**Module Entrée, création du contrat**
- **Numéro de sécurité sociale non bloquant** : le futur salarié peut transmettre ses informations sans NIR ou avec un NIR incohérent ; la RH voit « non communiqué » ou « (à vérifier) ». Laissé vide lors d'une correction, le numéro déjà transmis est conservé.
- **Formulaire du futur salarié aéré** : libellés au-dessus des champs, blocs et colonnes espacés, champs de 44 px de haut (confort sur téléphone).
- **« Prévisualiser et envoyer le contrat »** (ancien « Envoyer en validation RH ») : bouton présent uniquement dans l'onglet « Prévisualiser le contrat ».
- **Clauses supplémentaires** dans « Rédiger le contrat » : ajout libre ou à partir de 8 modèles (mobilité, confidentialité, exclusivité, non-concurrence, télétravail, dédit-formation, véhicule de fonction, rémunération variable) ; chaque clause devient un article numéroté. Modèles indicatifs, à faire valider.
- **Rétablir le texte automatique** : confirmation dans une fenêtre ; seuls le préambule et les articles reviennent au texte généré, les clauses ajoutées sont conservées ; « Annuler le rétablissement » restaure la version rédigée. Chaque article modifié a aussi son bouton « Revenir au texte automatique ».
- **« Récupérer les informations du salarié »** : sous la carte du lien et du courriel, une carte « Informations complétées par le futur salarié » (en attente, puis réponses et pièces dès la transmission).
- **Compte de connexion créé avec le profil** : la création du profil salarié crée aussi le compte (rôle collaborateur, mot de passe provisoire affiché une seule fois, à changer à la première connexion). Le salarié apparaît dans **Comptes**, qui propose aussi « Créer le compte » pour tout salarié encore sans compte.

**Signatures des documents PDF** : les deux encarts (salarié et direction) ont la même largeur et sont séparés de 20 points (`encartsSignature`) ; l'encart de la direction n'est plus coupé quand le salarié a signé le règlement intérieur. Charte RGPD et contrat vérifiés.

**Espacements** : les blocs empilés d'une page (cartes, sections, tableaux, formulaires, détails) sont séparés de 18 px, sans toucher l'alignement des blocs côte à côte ; une tuile d'indicateur « en alerte » n'est plus décalée de 8 px. Outil de contrôle : `tests/e2e/zz-espaces.js` parcourt les pages du menu (RH, manager, collaborateur, mobile) et signale les blocs qui se touchent, se chevauchent ou sont décalés.

Aucune migration. Tests : `tests/entree-lot72.test.ts`, `tests/e2e/lot56.js` (15 contrôles), lot 38 et lot 49 mis à jour.

## Lot 73 — Logo Nereis sur tous les documents

- **Logo de la société** (`public/nereis-logo.png`, fond transparent) en haut à droite de chaque page des PDF générés : bulletins de paie (simulation et régularisation), contrats et avenants, courriers, attestations, charte RGPD, règlement intérieur, bilan de formation, tableau de bord des effectifs, organigramme, entretiens, export RGPD, offres de recrutement, exports PDF, documents du coffre-fort. Fonction commune `ajouterLogo` (`src/lib/logo-pdf.ts`).
- **Présentations PowerPoint** : logo sur le masque de diapositive et sur la couverture ; pied de page « Nereis · Octopus SIRH ». **Comptes rendus d'entretien Word** : logo dans l'en-tête.
- **Page de connexion** : logo Nereis au-dessus du nom de l'application.
- **Documents déjà générés** : au démarrage (production et recette), une seule fois, les PDF générés par l'application et ceux du coffre-fort (bulletins, attestations, contrats) reçoivent le nouveau nom (« Octopus Distribution » devient « Nereis ») et le logo. Les fichiers déposés par les utilisateurs ne sont pas modifiés ; un PDF illisible est laissé tel quel. Opération tracée au journal (« Documents mis à jour (nom et logo Nereis) »).

Aucune migration ; mots de passe et comptes inchangés. Test : `tests/logo-lot73.test.ts`.

## Lot 74 — Bulletin de paie clarifié, bulletin expliqué, coffre-fort en accès direct

**Nouveau modèle de bulletin** (paie complète, `src/lib/bulletin-reg-pdf.ts`), inspiré de la mise en page d'un bulletin « clarifié » réel (seule la mise en page est reprise, aucune donnée) :
- en-tête : bloc employeur encadré (raison sociale, adresse, SIRET, code NAF, URSSAF), titre, période, date de règlement, IBAN masqué, logo Nereis ;
- identité du salarié (matricule, n° de Sécurité sociale, entrée, ancienneté, statut, emploi, classification, contrat, service) et adresse postale en bloc destinataire ;
- tableau unique Libellé / Base / Salarié (taux, montant) / Employeur (taux, montant), organisé par risque (santé, accidents du travail, retraite, famille, chômage, prévoyance, autres contributions, CSG/CRDS), total des cotisations, montant net social ; calendrier du mois en colonne à droite (congés, absences, fériés, repos) ;
- bloc final : net à payer avant impôt, allègements et total versé par l'employeur, prélèvement à la source (base, taux, montant), net à payer au salarié, cumuls mois / année, compteurs de congés payés et de RTT ;
- sur deux pages si nécessaire : l'en-tête est répété et le bloc final figure sur la dernière page.

**Bulletin expliqué** : le même bulletin suivi d'une page « Comprendre mon bulletin » : la somme reçue, la répartition du brut (versé, cotisations, impôt, autres), les 5 étapes du brut au net avec les montants du salarié, à quoi sert chaque famille de cotisations (part salarié et part employeur), et des points à retenir (coût employeur, net social, congés, conservation, contact RH). Il est recalculé à partir du détail figé à la validation : montants identiques au bulletin officiel. Lien « Version expliquée » sur chaque bulletin du dossier (RH ou salarié concerné). Texte : `src/lib/bulletin-explication.ts`.

**Coffre-fort numérique** :
- **accès direct** depuis le portail : bouton « Mon coffre-fort » en tête du dossier personnel et rubrique « Accès direct » de la page Coffre-fort. Le salarié connecté ouvre son coffre sans ressaisir d'identifiant ; le coffre est créé au premier accès et alimenté. L'activation par e-mail personnel et mot de passe reste proposée (« Garder l'accès après mon départ ») ;
- le coffre contient les bulletins **et** les bulletins expliqués (pastille « avec explications »), les contrats, attestations et le suivi des visites, sans doublon ;
- dépôt automatique dans les coffres ouverts après chaque validation de paie ;
- **profils de démonstration** (RH, manager, salariés) : coffre ouvert et alimenté au démarrage, une seule fois, tracé au journal (« Coffres-forts des profils de démonstration ouverts »). Aucun mot de passe créé ni modifié.

Aucune migration. Tests : `tests/bulletin-lot74.test.ts`, `tests/e2e/lot57.js` (13 contrôles, après `lot23`), lot 39 mis à jour.

## Lot 75 — Paie : onglets simplifiés, saisie des variables, écarts M / M-1, DataLab en tableur

- **Navigation de la paie en 4 onglets** (`src/app/(app)/paie/onglets-paie.tsx`) : *Mois en cours* (tableau de bord, saisie des variables), *Contrôles* (écarts M / M-1, anomalies, minima), *Analyses* (DataLab, masse salariale, simulateur), *Paramétrage* (dossiers, retenues, règles, paie complète, paie simplifiée). Le menu latéral passe de 11 à 6 entrées ; les deux rangées de liens de la page Paie disparaissent.
- **Saisie des variables** (`/paie/variables`) : prime, remboursement de frais, retenue sur le brut, avantage en nature, heures supplémentaires à 25 % et 50 %, absence non rémunérée, acompte ; pour **un salarié** ou **en masse** (filtre par service, recherche, « cocher les affichés »). Un même libellé remplace la saisie précédente (pas de doublon) ; les bornes du moteur de paie s'appliquent ; l'acompte crée une retenue prélevée sur le net du mois. Récapitulatif des variables du mois avec lien vers chaque bulletin à revérifier. Saisie tracée au journal.
- **Écarts M / M-1** (`/paie/ecarts`) : chaque bulletin comparé au mois précédent (calcul provisoire si le mois est en cours). Surlignage orange à partir de 5 % ou 100 € d'écart sur le net, rouge à partir de 20 % et 100 € ; entrées et sorties signalées ; **explication automatique** par les rubriques qui ont le plus bougé (nouvelle prime, heures, rubrique disparue, taux de prélèvement) ; **commentaire** du gestionnaire enregistré par salarié et tracé ; indicateurs du mois (masse brute, net, coût, effectif) comparés au mois précédent ; filtre « à examiner » par défaut.
- **DataLab simplifié** : le DataLab s'ouvre sur un **tableur** (une ligne par salarié, une colonne par rubrique, comme dans Excel) : familles de colonnes (totaux, rémunération, cotisations salariales, patronales, net), **filtre par rubrique**, recherche, service, tri par clic sur l'en-tête, ligne de total, export Excel avec les mêmes filtres (journalisé). Le constructeur de requêtes reste disponible en « mode avancé ».
- Période validée : lien « Expliqué » à côté de chaque bulletin PDF et accès aux écarts.

Aucune migration (commentaires des écarts stockés dans les paramètres). Tests : `tests/paie-lot75.test.ts`, `tests/e2e/lot58.js` (18 contrôles, après `lot23`).

## Lot 76 — GTA : badgeages de l'année, badgeuse virtuelle, validation envoyée en paie

- **Badgeages 2026 pour tous les salariés** (`genererBadgeagesAnnee`, `src/lib/gta-demo.ts`), à la demande de l'équipe projet : du 1er janvier à la veille de la date de référence, d'après le planning de chacun (cycles, jours fériés et absences validées respectés). Chaque salarié a un **profil** qui varie ses variables : ponctuel, heures supplémentaires fréquentes, retards, arrivée matinale, pauses courtes, badgeage sur mobile ; plus quelques dépassements et départs anticipés pour tous. Les anomalies bloquantes (oubli de sortie, journée sans badgeage) ne sont générées que pour le mois en cours. Exécution unique au démarrage (production et recette), tracée au journal avec la répartition des profils ; les journées qui avaient déjà des badgeages ne sont pas touchées.
- **« Valider la GTA et l'envoyer en paie »** (page Anomalies et clôture de la GTA, `src/lib/gta-vers-paie-db.ts`). Le bouton enchaîne, en un clic :
  1. validation des journées sans anomalie bloquante ;
  2. clôture de la période ;
  3. ouverture de la paie complète du mois si besoin ;
  4. import des variables sans doublon.

  S'il reste une anomalie bloquante, rien n'est envoyé et le message liste les salariés à corriger. Le bouton est refusé pour un mois non terminé ou une paie déjà validée.
- **Badgeuse virtuelle** (accueil et « Ma journée », `src/components/badgeuse-virtuelle.tsx`) :
  - horloge à la seconde ;
  - état « présent depuis… » ;
  - temps badgé qui défile ;
  - bouton « Badger mon entrée / ma sortie » ;
  - liste des badgeages du jour.

  L'état est rafraîchi toutes les 20 secondes et au retour sur l'onglet, ce qui le synchronise entre le téléphone et l'ordinateur. L'heure vient du serveur (Paris) et n'est jamais saisie. Le sens alterne automatiquement. Un double clic dans la même minute est refusé, comme le badgeage sur une période clôturée. Le badge est visible dans la GTA (origine « virtuel ») et tracé au journal.

Aucune migration. Tests : `tests/gta-lot76.test.ts`, `tests/e2e/lot59.js`.

## Lot 77 — Données : CDD prolongés, visites médicales, offres reliées aux positions

Données demandées par l'équipe projet, appliquées **une seule fois** au démarrage (production, recette et base de démonstration), chacune tracée au journal (`src/lib/donnees-lot77-db.ts`) :
- **CDD échus prolongés au 31/12/2028** : les 19 CDD du fichier `data/collaborateurs.csv` avaient tous une date de fin dépassée ; le fichier et la base sont mis à jour (le journal garde l'ancienne date de chaque salarié). Les CDD redeviennent payables et suivis normalement.
- **Visites médicales réalisées** pour la plupart des salariés (environ 85 %, sans freelances) : visite d'embauche dans le mois suivant l'entrée, puis visite périodique au cours des trois dernières années ; jamais de date future ; les salariés qui avaient déjà une visite ne sont pas touchés.
- **Chaque offre de recrutement est reliée à une position à pourvoir du module Entrée** (nouvelle colonne `recrutement_offres.id_poste`, migration `0038`) :
  - au démarrage, chaque offre est reliée à la position libre la plus proche (même service, mots de l'intitulé, contrat) ; à défaut, la position est créée à partir de l'offre, avec sa description comme fiche de poste ;
  - le formulaire d'offre propose la position (« relier automatiquement » par défaut) ; une position pourvue ou déjà prise par une autre offre est refusée ;
  - la fiche de l'offre affiche sa position (lien) et la fiche de la position affiche son offre.

Tests : `tests/donnees-lot77.test.ts`.

## Lot 78 — IA Talents : profils internes, formations, diffusion sur les sites d'emploi

Depuis chaque offre de recrutement (bouton « IA Talents »), l'écran `/recrutement/offres/[id]/talents` :
- **lit la fiche de poste** de la position reliée à l'offre (lot 77), ou celle de son emploi, et en extrait les compétences recherchées, avec celles de l'offre ;
- **recherche les profils internes** grâce à un moteur de correspondance *explicable*, sur 100 points :

  | Critère | Points |
  |---|---|
  | Compétences détenues | 50 |
  | Dernière note d'entretien du manager | 20 |
  | Potentiel (9-box) | 10 |
  | Souhaits d'évolution exprimés en entretien | 10 |
  | Proximité métier | 10 |

  Chaque ligne dit pourquoi : compétences détenues et à acquérir, note et année d'entretien, potentiel, souhaits. Les critères disponibles sont la recherche libre, le service, le contrat, le score minimum et « entretien positif seulement ». Le tableau s'exporte en **PDF** (avec le logo) et en **Excel**.
- **propose des formations** quand aucun salarié n'atteint 60/100 : pour les trois profils les plus proches, chaque compétence manquante est rapprochée du catalogue de formation (intitulé, objectifs, domaine), avec la durée et le coût, ou signalée « à créer ou à acheter » ;
- **diffuse l'offre sur Indeed et LinkedIn**. La connexion aux API est *simulée*, faute de clé d'API dans le projet pédagogique : l'annonce est mise au format de chaque site (type de contrat, lieu, fourchette de salaire, référence) et l'aperçu est affiché. La diffusion est tracée au journal, sans envoi réel. Elle n'est possible qu'une fois l'offre publiée dans le SIRH.

Aucun service d'IA externe n'est utilisé et aucune décision n'est automatisée : l'outil classe et explique, la RH décide (RGPD, article 22). Recherches, exports et diffusions sont journalisés. Tests : `tests/ia-talents-lot78.test.ts`, `tests/e2e/lot60.js`.

## Lot 79 — Recette en rouge et cahiers de recette

- **Environnement de recette reconnaissable au premier coup d'œil** : sur `octopus-sirh-recette.onrender.com`, le menu latéral, les boutons, la page de connexion et le bandeau passent du **bleu au rouge**, avec la mention RECETTE et le titre d'onglet « [RECETTE] ». La production reste bleue. La recette garde sa propre base : elle est chargée au déploiement avec le même jeu de données que la production (CSV, données de démonstration, données des lots), sans jamais toucher la base de production.
- **Cahiers de recette** (Administration > Cahiers de recette, RH) :
  - **12 cas de test** et 42 étapes, sur l'administration du personnel, l'Entrée, la GTA, la paie, le coffre-fort, le recrutement et IA Talents, la sécurité et les environnements ;
  - chaque cas indique le profil, les prérequis et le parcours automatisé équivalent ; chaque étape donne l'action et le résultat attendu ;
  - une **campagne** de recette note chaque étape **OK**, **KO** (commentaire obligatoire, qui décrit l'anomalie) ou non testée, avec le testeur et la date ; une nouvelle note remplace la précédente ;
  - la synthèse par cas donne les OK, KO, non testées et le verdict, ainsi que l'avancement et le taux de réussite ;
  - le **procès-verbal PDF** reprend la synthèse, les anomalies et les encarts de signature MOA, MOE et sponsor ; l'**export Excel** détaille chaque étape ;
  - une fois la campagne close, les résultats sont figés ; toutes les actions sont tracées au journal.
- Migration `0039` : tables `recette_campagnes` et `recette_resultats`.

Tests : `tests/recette-lot79.test.ts`, `tests/e2e/lot61.js`.

## Lot 80 — Correctifs de la recette fonctionnelle

- **Navigation** : la barre de gauche se rabat (bouton ☰ de la barre du haut, choix mémorisé dans le navigateur). « Mon dossier » ouvre directement le dossier de la personne connectée, pour tous les profils (salarié, manager, administrateur RH).
- **Démarches RH** : « Statut de mes demandes » (demandes et déclarations) en haut ; en dessous, deux colonnes : nouvelle demande RH et déclaration de changement de situation.
- **Calendrier** : plus de couleur sur la catégorie « Absences » (les sous-types gardent la leur).
- **Alertes** : nouveau type « Début de contrat » (arrivées dans les 60 jours, y compris les contrats en cours de signature).
- **Coffre-fort** : ouvert dans le même onglet, avec un bouton « ← Retour au SIRH Octopus » ; 3 bulletins de paie de démonstration (nouveau modèle) dans le coffre des comptes de démonstration RH, manager et salariés.
- **PDF** : encarts de signature du règlement intérieur ajustés (textes longs renvoyés à la ligne, exemplaires signés déjà classés régénérés une fois) ; sur l'application mobile, un PDF s'ouvre dans une visionneuse avec un bouton « Fermer » qui ramène au module d'origine.
- **Paie** : tout bulletin officiel (paie simplifiée ou complète, déjà clôturé) est servi au nouveau modèle clarifié, montants inchangés ; « Version expliquée » disponible pour tous les bulletins.
- **Module Entrée** : sur une position vide, « Créer une offre de recrutement » crée une offre brouillon reprenant intitulé, service, manager, localisation, fourchette de salaire et un texte proposé à partir de la fiche de poste (tout reste modifiable) ; rattachement d'un salarié à une position ; éléments clés des codes emploi et positions modifiables ; onglet « Onboarding » (DPAE, mutuelle, prévoyance, poste de travail, communication interne…) une fois le contrat signé.
- **Collaborateurs** : code poste visible dans la liste et le dossier ; le changer demande un motif (promotion, mobilité interne…), libère l'ancienne position et s'inscrit dans l'historique carrière.
- **Recrutement** : statistiques retravaillées (filtres période, service, contrat, source, offre ; détail par offre triable par colonne).
- **Recette** : la base embarquée est préparée pendant la construction (la création initiale dépassait les 512 Mo de l'offre gratuite au démarrage) ; réglages mémoire réduits de PGlite.
- Migration 0040 (localisation et fourchette de l'offre, onboarding du contrat, historique des affectations) ; tests : `tests/correctifs-lot80.test.ts`, e2e `tests/e2e/lot62.js`.

## Lot 81 — Chaîne de paie intégrée (source unique, étapes chaînées, obsolescence)

- **Cycle unique** par période : ① Variables → ② Calcul → ③ Contrôles → ④ DSN → ⑤ Comptabilisation. Écarts M / M-1, DataLab Paie et Dossiers de paie sont des fonctions transverses qui lisent les mêmes données.
- **Source unique** : « Lancer le calcul » enregistre les résultats du moteur (`paie_resultats`) ; contrôles, DSN, écritures, écarts M / M-1 et DataLab les lisent (fonction `resultatsPeriode`, agrégats `totauxResultats`). Plus de montants recalculés différemment par écran.
- **Bandeau d'avancement** sur chaque écran du cycle et indicateur global sur le tableau de bord : étapes terminées, en cours, bloquées (et pourquoi), progression n / 5, prochaine action cliquable. Statuts déduits de l'état réel (aucun statut saisi à la main).
- **Période commune** : sélecteur partagé, période mémorisée en changeant d'écran.
- **Obsolescence** : une variable modifiée après calcul rend le calcul « À actualiser » (« Une variable de paie a été modifiée depuis le dernier calcul… »), puis les contrôles, la DSN et les écritures ; les anciens montants ne sont plus présentés comme à jour.
- **Historique des variables** : chaque modification garde l'ancienne valeur (avant / après, origine).
- **Étapes verrouillées** : une DSN transmise n'est jamais écrasée (DSN « annule et remplace », l'originale reste dans l'historique) ; des écritures transmises sont contre-passées avant les nouvelles écritures.
- **Cohérence vérifiable** : Σ brut des bulletins = contrôles = DSN = compte 641100 ; Σ PAS = DSN = 442100 ; Σ net payé = DSN = 421000 (tableau « Cohérence entre les étapes »).
- **Écarts M / M-1 dans les contrôles** : un écart de brut supérieur à 20 % vs M-1 crée une alerte.
- Migration 0041 ; tests : `tests/paie-cycle-lot81.test.ts` (scénario prime 500 € → 700 € propagé jusqu'à la comptabilisation), e2e `tests/e2e/lot63.js`.

## Lot 82 — Motifs de sortie compatibles avec le contrat

- Le formulaire de sortie ne propose que les motifs possibles pour le type de contrat : un CDD ne peut plus être clos par une « Démission » ou une « Rupture conventionnelle ».
- Nouveau motif « Rupture anticipée du CDD » (accord commun, faute grave, embauche en CDI, force majeure, inaptitude), avec sa démarche et ses délais.
- Le serveur refuse aussi un motif incompatible (message explicite), même si le formulaire est contourné.
- Tests : 1 test unitaire ajouté (276), parcours e2e lot18 et lot54 adaptés.

## Lot 83 — Gestion des badgeuses (GTA)

- Nouvelle rubrique **GTA → Gestion des badgeuses** (`/gta/badgeuses`), réservée à l'administration RH (le manager et le salarié sont redirigés).
- Indicateurs : total, actives, inactives, sites équipés, sites sans badgeuse. Ils portent toujours sur les badgeuses réellement enregistrées.
- Filtre « Établissement » (Tous, Siège, Gonesse, Montreuil, Vélizy) appliqué sur le rattachement réel (`etablissement_id`). Au siège : message « Aucune badgeuse requise : population exclusivement cadre ».
- Tableau : nom, établissement de rattachement, type de site, statut (badge vert « Active »), action « Voir » vers la fiche (établissement, statut, dernière synchronisation fictive, mention « Données de démonstration »).
- Données : 6 badgeuses actives (GON-BAD-01/02, MON-BAD-01/02, VEL-BAD-01/02), créées de façon idempotente au démarrage, sans toucher aux autres données.
- Modèle (migration 0042) : table `etablissements`, alimentée depuis la liste unique `ETABLISSEMENTS` (pas de seconde liste), et table `badgeuses` (nom unique, `etablissement_id` clé étrangère obligatoire, statut limité à ACTIVE ou INACTIVE par contrainte, `derniere_synchronisation`, `created_at`, `updated_at`).
- Contrôles à l'ajout : nom obligatoire et unique, établissement obligatoire, aucune badgeuse au siège, 2 au plus par site ; chaque ajout est journalisé.
- Tests : `tests/badgeuses-lot83.test.ts` (1 test unitaire, 277 au total) et parcours e2e `lot64` (22 contrôles, dont mobile et droits) ; page ajoutée à l'audit d'accessibilité (58 pages, propre).

### Correctif du 1er décembre — import CSV
- Le contrôle « manager inconnu » cherche aussi le manager dans le SIRH : un import partiel (nouvelles embauches rattachées à des managers existants) ne produit plus d'avertissement à tort. Un manager absent du fichier **et** du SIRH reste signalé (« n'existe ni dans le fichier ni dans le SIRH »).
