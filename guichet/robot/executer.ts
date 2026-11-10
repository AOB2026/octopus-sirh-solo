// Lance un passage du robot depuis la ligne de commande ou une tâche planifiée externe : npm run robot
import { configDepuisEnv, passage } from "./robot";

async function main() {
  const c = configDepuisEnv();
  if (typeof c === "string") { console.error(`Robot non configuré : ${c}`); process.exit(2); }
  const b = await passage(c);
  console.log(`Robot : ${b.vus} demande(s) vue(s), ${b.controles} contrôlée(s), ${b.executes} exécutée(s), ${b.refus} refusée(s), ${b.erreurs} erreur(s) technique(s) en ${b.dureeMs} ms.${b.message ? " " + b.message : ""}`);
  process.exit(b.erreurs > 0 || (b.message && !/pause/.test(b.message)) ? 1 : 0);
}
main();
