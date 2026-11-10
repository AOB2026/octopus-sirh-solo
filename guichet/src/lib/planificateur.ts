import { configDepuisEnv, passage, type Bilan } from "../../robot/robot";

/** Planificateur intégré : fait passer le robot à intervalle régulier, et à la demande après une création ou une validation. Jamais deux passages en même temps. */
const g = globalThis as unknown as { __robot?: { enCours: Promise<Bilan | null> | null; minuterie: ReturnType<typeof setInterval> | null; relance: boolean } };
const etat = (g.__robot ??= { enCours: null, minuterie: null, relance: false });

export function lancerRobot(): Promise<Bilan | null> {
  if (etat.enCours) { etat.relance = true; return etat.enCours; }
  const c = configDepuisEnv();
  if (typeof c === "string") return Promise.resolve(null);
  etat.enCours = passage(c).catch(() => null).finally(() => {
    etat.enCours = null;
    if (etat.relance) { etat.relance = false; setTimeout(() => void lancerRobot(), 500); }
  });
  return etat.enCours;
}
/** Réveille le robot sans attendre le résultat (après une création ou une validation de ticket). */
export function reveillerRobot() { setTimeout(() => void lancerRobot(), 300); }

export function demarrerPlanificateur() {
  if (etat.minuterie || process.env.ROBOT_INTEGRE === "false") return;
  const s = Math.max(15, Number(process.env.ROBOT_INTERVALLE_S) || 60);
  etat.minuterie = setInterval(() => void lancerRobot(), s * 1000);
  etat.minuterie.unref?.();
}
export const robotConfigure = () => typeof configDepuisEnv() !== "string";
