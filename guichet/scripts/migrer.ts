// Applique les migrations du Guichet (schéma « guichet »). Peut être relancé à chaque démarrage.
import { creerConnexion } from "../src/db/connect";

async function main() {
  if (process.env.NODE_ENV === "production" && (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32)) throw new Error("SESSION_SECRET (32 caractères minimum) est obligatoire en production.");
  const c = await creerConnexion();
  await c.migrer();
  console.log("Guichet : migrations appliquées.");
  await c.fermer();
}
main().catch((e) => { console.error(e); process.exit(1); });
