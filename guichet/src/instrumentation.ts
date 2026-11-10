/** Au démarrage du serveur : lance le planificateur du robot (côté Node uniquement). */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { demarrerPlanificateur } = await import("./lib/planificateur");
    demarrerPlanificateur();
  }
}
