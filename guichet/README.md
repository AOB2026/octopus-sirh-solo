# Guichet RH — outil de tickets et robot, reliés au SIRH Octopus

Application **indépendante** du SIRH (son propre code, ses propres tables, sa propre session). Elle sert à déposer et suivre les demandes adressées au service RH. Les **changements de cycle horaire** sont traités par un **robot** qui les contrôle puis les applique dans le SIRH.

## Circuit d'une demande de cycle horaire

1. Un responsable d'équipe (ou un RH) remplit une demande structurée : collaborateurs, cycle, date d'effet, motif. Les listes viennent du SIRH et sont limitées à son périmètre.
2. Le robot **contrôle** la demande dans le SIRH, sans rien modifier : durée du contrat, temps partiel, dates, jeunes travailleurs, changement déjà prévu…
3. Anomalie : la demande revient au demandeur avec l'explication précise. Il la corrige et la renvoie.
4. Demande conforme : en mode **supervisé**, un gestionnaire RH la valide d'un clic ; en mode **automatique**, cette étape est sautée.
5. Le robot **applique** le changement dans le SIRH et écrit le compte rendu dans le ticket. Dans le SIRH, le changement porte la mention « Robot » et le numéro du ticket.

Garanties : une demande n'est jamais appliquée deux fois (le numéro du ticket sert de référence unique côté SIRH) ; tout ou rien pour une demande qui concerne plusieurs personnes ; si le SIRH est injoignable, le robot réessaie puis passe la main à un gestionnaire après 5 échecs ; le robot peut être mis en pause.

Les autres demandes (question de paie, attestation, données personnelles, autre) suivent un circuit classique : prise en charge par un gestionnaire, réponse, clôture.

## Ce qui relie les trois briques

| Brique | Rôle | Accès |
|---|---|---|
| SIRH Octopus | Référentiel, règles métier, cycles horaires | Points d'entrée `/api/robot/v1/*` protégés par clé : `authentification`, `referentiel`, `cycles/affectations`, `sante` |
| Guichet RH | Demandes, suivi, validation, indicateurs | Points d'entrée `/api/robot/*` protégés par clé : `taches`, `rapports`, `passages` |
| Robot (`robot/`) | Lit les tâches du Guichet, appelle le SIRH, rend compte | Aucune base de données : uniquement les points d'entrée ci-dessus |

Le Guichet ne lit ni n'écrit jamais dans les tables du SIRH. La connexion se fait avec les identifiants du SIRH (le SIRH vérifie le mot de passe ; le Guichet n'en conserve aucun).

Le robot tourne par défaut **dans le service du Guichet** (un passage par minute, et à chaque création ou validation de demande). Il peut aussi être lancé de l'extérieur par une tâche planifiée : `npm run robot` avec les variables `GUICHET_URL`, `SIRH_URL` et `ROBOT_API_KEY` (dans ce cas, mettre `ROBOT_INTEGRE=false` sur le Guichet).

## Variables

| Variable | Rôle |
|---|---|
| `SIRH_URL` | Adresse du SIRH |
| `ROBOT_API_KEY` | Clé partagée (24 caractères au moins). Doit être reconnue par le SIRH : même variable sur le SIRH, ou clé créée dans le SIRH (Cycles horaires > Robot et accès) avec les trois droits |
| `SESSION_SECRET` | Signature des sessions (32 caractères au moins) |
| `GUICHET_DATABASE_URL` | PostgreSQL ; les tables sont créées dans le schéma `guichet`. Sans cette variable : base locale embarquée dans `.data/` |
| `ROBOT_INTERVALLE_S`, `ROBOT_INTEGRE` | Fréquence du robot intégré (60 s par défaut), désactivation |

## En local

```bash
# SIRH (à la racine du dépôt), port 3100
ROBOT_API_KEY=cle-de-test-robot-0123456789abcdef PORT=3100 npm run start
# Guichet, port 3200
cd guichet && npm install && npm run db:migrate && npm run build
ROBOT_API_KEY=cle-de-test-robot-0123456789abcdef SIRH_URL=http://localhost:3100 PORT=3200 npm run start
```

Tests : `npm test` (règles, base, robot avec un faux réseau) ; test de bout en bout des deux applications : `tests/e2e/lot27.js` à la racine.

## Limites

Simulation pédagogique. Sur l'offre gratuite de Render, le Guichet partage le serveur PostgreSQL du SIRH (schéma séparé) faute de seconde base gratuite, et les deux services s'endorment après 15 minutes sans visite : le robot ne passe que lorsque le Guichet est éveillé, et la première connexion peut prendre une minute.
