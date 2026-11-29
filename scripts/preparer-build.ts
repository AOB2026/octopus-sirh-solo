// Lot 80 : sur le service de RECETTE (ENVIRONNEMENT=recette, base PGlite jetable), la base est créée et alimentée PENDANT LA
// CONSTRUCTION, et non au démarrage : la création initiale de PGlite consomme ~800 Mo, au-delà des 512 Mo de l'offre gratuite
// au démarrage (cause de l'échec des déploiements de recette). Au démarrage, la base existe déjà : simple ouverture (~200 Mo).
// Sans effet pour la production (ENVIRONNEMENT absent) ni pour une recette sur PostgreSQL (DATABASE_URL_RECETTE).
import { execFileSync } from "node:child_process";
if (process.env.ENVIRONNEMENT === "recette" && !process.env.DATABASE_URL_RECETTE) {
  console.log("Recette : préparation de la base embarquée pendant la construction…");
  execFileSync(process.execPath, ["--import", "tsx", "scripts/init-recette.ts"], { stdio: "inherit", env: process.env });
}
