# Octopus · SIRH de Nereis

**Octopus** est le SIRH de **Nereis**, une entreprise fictive de la grande distribution (convention collective IDCC 2216, environ 100 salariés répartis entre un siège à Paris 8e, un entrepôt à Gonesse et deux magasins à Montreuil et Vélizy).

Projet de groupe du **Master 2 SIRH de l'Université Paris 1 Panthéon-Sorbonne**, réalisé du 4 au 30 novembre 2026 à partir du cahier des charges du cours, en « vibe coding » : le groupe rédige les besoins et les prompts, l'IA (Claude) écrit le code, le groupe teste et valide chaque lot.

Groupe : David Rousseau, Amadou Oury Bah, Hamed Bellouch, Ousman Noamane, Louise Davasse.

> Toutes les données sont **fictives** (salariés, salaires, bulletins, badgeages). Les règles de paie et de temps de travail sont des paramètres de démonstration, à faire valider par un expert avant tout usage réel.

## Liens

| Environnement | Adresse | Usage |
| --- | --- | --- |
| Production | https://octopus-sirh.onrender.com | démonstration, données conservées |
| Recette | https://octopus-sirh-recette.onrender.com | tests, base remise à zéro à chaque déploiement (bandeau rouge « RECETTE ») |
| Guichet RH | https://octopus-guichet.onrender.com | outil de tickets indépendant et son robot (RPA) |

Hébergement gratuit Render : un service inactif se met en veille, la première page peut mettre une minute à s'afficher. La base PostgreSQL gratuite de production expire le **8 décembre 2026**.

## Tester l'application (jury)

1. Ouvrir https://octopus-sirh.onrender.com (compter une minute si le service était en veille).
2. Sur la page de connexion, les boutons de connexion rapide **RH**, **Manager** et **Salarié** ouvrent les trois profils de démonstration sans saisir de mot de passe. Les identifiants complets sont communiqués séparément.
3. Parcours conseillés :
   - **RH** : Collaborateurs (liste et dossier), Alertes, Absences, Paie (cycle de paie et bulletins PDF), Temps et activités (GTA), Pilotage ;
   - **Manager** : validation des absences de l'équipe, tableau de bord d'équipe, entretiens ;
   - **Salarié** : Mon dossier, demande d'absence, bulletins, démarches RH.
4. **Import CSV** : à faire de préférence en recette (https://octopus-sirh-recette.onrender.com, profil RH, menu Administration → Import CSV) avec `data/collaborateurs.csv` (fichier du cahier des charges) ou `data/import_demo_soutenance.csv` (7 lignes : 5 créées, 1 avertissement, 2 rejetées).

## En chiffres (1er décembre 2026)

| | |
| --- | --- |
| Lots livrés | 83 (lots 82 et 83 ajoutés après la remise des documents du 30/11) |
| Tables / migrations | 81 tables · 43 migrations, toutes additives (aucune perte de données) |
| Tests unitaires | 278 (`npm test`) |
| Parcours de bout en bout | 62 suites navigateur, plus un audit d'accessibilité WCAG sur 58 pages |

## Ce que fait le SIRH

Les trois modules du cahier des charges, puis les extensions décidées par le groupe :

| Domaine | Contenu |
| --- | --- |
| **Socle GTA** (temps et activités) | absences et soldes (CP, RTT, CET) avec validation du manager, cycles horaires, badgeuse virtuelle, journée salarié, saisie en masse, compteurs d'heures supplémentaires, anomalies et clôture, envoi des variables vers la paie, **gestion des badgeuses** par établissement |
| **Administration du personnel** | import CSV contrôlé, dossier salarié en onglets, alertes (période d'essai, fin de CDD, visites médicales, début de contrat), postes et emplois, offres, onboarding, contrats et avenants PDF, sorties avec motifs selon le contrat, organigramme, coffre-fort numérique, règlement intérieur, RGPD |
| **Paie** | périodes, variables, calcul, contrôles, bulletins PDF, DSN simulée, comptabilisation, chaîne de paie avec statuts et égalités de contrôle, DataLab et anomalies |
| **Talents** | recrutement, compétences et GPEC, formation, entretiens annuels et retranscription |
| **Pilotage** | tableau de bord direction, effectifs, reporting, exports Excel, PDF et PowerPoint |
| **Services aux salariés** | portail « Mon dossier », démarches RH en libre-service, assistant Octo, rendez-vous, actualités, offres CSE, santé et bien-être, application mobile |
| **Automatisation** | Guichet RH (tickets) et robot qui applique les changements de cycle horaire, avec contrôle préalable et validation humaine |

Trois profils, avec des droits vérifiés côté serveur : **Administrateur RH** (tout le périmètre), **Manager** (son équipe, sans les salaires), **Collaborateur** (son propre dossier).

## Documents du projet

Rédigés par le groupe, hors de ce dépôt :
- **Rapport final** (25 pages) : contexte, gestion de projet, périmètre et traçabilité des exigences, architecture, modèle de données, tests et recette, bilan.
- **Journal de prompts** (21 pages) : les prompts du groupe, entrée par entrée, avec leur résultat et une note de qualité.
- **Présentation de soutenance** (2 décembre 2026).
- **Cahier des charges** du cours (`CDC_SIRH_M2`).

Dans ce dépôt :
- [`docs/HISTORIQUE.md`](docs/HISTORIQUE.md) : le détail de chaque lot, du lot 0 au lot 83.
- [`docs/REGLES-DE-GESTION.md`](docs/REGLES-DE-GESTION.md) : les règles de gestion décidées (GTA, ADP, paie) et l'état de la sécurité.

## Architecture

- **Pile technique** : Next.js 16 (TypeScript, React 19), PostgreSQL, Drizzle ORM. En local et en recette, base PostgreSQL embarquée (PGlite), sans installation.
- **Deux applications** : le SIRH et le Guichet RH, séparés. Le robot du Guichet n'accède jamais à la base du SIRH : il passe par des points d'entrée protégés par une clé aux droits limités, et chaque appel est journalisé.
- **Deux environnements** : production et recette, même code ; la recette ne peut pas utiliser la base de production (garde-fou testé).
- **Sécurité** : mots de passe hachés (scrypt et sel), sessions signées, verrouillage après 5 échecs, journal d'activité, données de paie et de santé réservées aux RH.

Organisation du code :
- `src/app/` : écrans et actions serveur ;
- `src/lib/` : règles métier (`*.ts`, sans base) et accès aux données (`*-db.ts`, avec contrôle des droits) ;
- `src/db/schema.ts` et `drizzle/` : modèle de données et migrations SQL ;
- `guichet/` : le Guichet RH ;
- `data/collaborateurs.csv` : fichier de test (100 collaborateurs, séparateur `;`, encodage Windows, dates JJ/MM/AAAA) ;
- `tests/` : tests unitaires ; `tests/e2e/` : parcours navigateur.

## Lancer en local

```bash
npm install
npm run db:migrate    # crée la base locale dans .data/
npm run db:seed       # importe data/collaborateurs.csv et crée les comptes
npm run db:seed-demo  # ajoute les données de démonstration (absences, badgeages, bulletins, badgeuses…)
npm run dev           # http://localhost:3000
npm test              # 278 tests unitaires
```

Comptes locaux (mot de passe `Octopus!2026`, modifiable avec `DEMO_PASSWORD` avant l'import) : `m.durand@entreprise.fr` (RH), `a.francois@entreprise.fr` (manager), `s.meyer@entreprise.fr` (collaborateur). En recette, les boutons de connexion rapide RH, Manager et Salarié évitent de saisir un mot de passe. Les mots de passe de production ne figurent pas ici.

Tests de bout en bout : sur une base neuve (migrate, seed, seed-demo), application démarrée sur le port 3100, lancer `node tests/e2e/<suite>.js` (par exemple `parcours-roles`, `gta`, `adp`, `paie`, `lot5` à `lot64`), puis `node tests/e2e/audit-a11y.js` pour l'accessibilité. Une campagne complète prend 30 à 45 minutes.

Santé de l'application : `/api/health`.

## Variables d'environnement

Voir `.env.example`. Sans `DATABASE_URL`, une base locale (PGlite) est utilisée.

| Variable | Rôle | Obligatoire en production |
| --- | --- | --- |
| `DATABASE_URL` | connexion PostgreSQL | oui |
| `SESSION_SECRET` | clé de signature des sessions (32 caractères minimum) | oui |
| `DEMO_PASSWORD` | mot de passe initial des comptes créés au premier chargement (10 caractères minimum) | oui |
| `ENFORCE_PASSWORD_CHANGE` | `true` : chaque compte doit remplacer son mot de passe initial à la première connexion | recommandé |
| `ENVIRONNEMENT` | `recette` pour le service de recette | recette seulement |
| `ROBOT_API_KEY`, `TICKETS_URL` | liaison avec le Guichet RH et son robot | pour le robot |

## Déploiement (Render + PostgreSQL)
Prérequis : un compte GitHub, un dépôt privé (par exemple `octopus-sirh-solo`) contenant ce projet, un compte Render. Les offres gratuites et leurs limites évoluent : à vérifier au moment du déploiement (la base gratuite peut être supprimée après une durée limitée ; ne rien y mettre d'irremplaçable).
1. Pousser le projet sur le dépôt privé (sans `node_modules`, `.next`, `.data` : voir `.gitignore`).
2. Sur Render : *New → Blueprint*, choisir le dépôt ; `render.yaml` crée le service web et la base.
3. Renseigner `DEMO_PASSWORD` quand Render le demande (≥ 10 caractères, à ne pas réutiliser ailleurs). `SESSION_SECRET` est généré automatiquement.
4. Au démarrage, `npm run start:prod` applique les migrations, charge `data/collaborateurs.csv` **seulement si la base est vide**, puis lance l'application. Relancer ne réécrit rien.
5. Vérifier `https://<service>.onrender.com/api/health` (`"base":"ok"`), se connecter avec `m.durand@entreprise.fr` et le mot de passe choisi, puis changer le mot de passe.
6. Pour voir des alertes sur les données de test : Réglages → date de référence autour du 10/11/2025.
Alternative Vercel + Neon : renseigner les mêmes variables, exécuter une fois `npm run db:init-prod` depuis un poste ayant `DATABASE_URL`, `SESSION_SECRET` et `DEMO_PASSWORD`, et déployer le projet sur Vercel.

## Limites connues

Pas de double authentification ni de SSO, pas de réinitialisation de mot de passe par e-mail, DSN simulée (aucun envoi réel), badgeuses et badgeages fictifs, règles de paie et de temps à valider par un expert. Détail dans [`docs/REGLES-DE-GESTION.md`](docs/REGLES-DE-GESTION.md) et dans le rapport final.
