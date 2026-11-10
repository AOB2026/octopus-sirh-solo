/**
 * Robot du Guichet RH : lit les demandes à traiter dans l'outil de tickets, les contrôle puis les exécute dans le SIRH, et rend compte dans le ticket.
 * Il ne touche à aucune base de données : uniquement les points d'entrée des deux outils, chacun protégé par sa clé.
 * Il peut tourner à l'intérieur du Guichet (planificateur intégré) ou ailleurs (tâche planifiée externe) : `npm run robot`.
 */
export type ConfigRobot = { guichetUrl: string; guichetCle: string; sirhUrl: string; sirhCle: string; fetch?: typeof fetch; delaiMs?: number; essais?: number; attenteMs?: number };
export type Tache = { numero: string; type: string; phase: "controle" | "execution"; donnees: unknown };
export type Rapport = { phase: "controle" | "execution"; issue: "ok" | "refus" | "erreur_technique"; resume: string; details: string[]; alertes: string[]; dejaTraite?: boolean };
export type Bilan = { debut: string; dureeMs: number; vus: number; controles: number; executes: number; refus: number; erreurs: number; message: string | null };

type DonneesCycle = { collaborateurs: { id: number; nom: string }[]; codeCycle: string; dateEffet: string; motif: string };
type ReponseSirh = { ok: boolean; applique: boolean; dejaTraite: boolean; erreur: string | null; cycle: { code: string; libelle: string; heures: number } | null; resultats: { nom: string; ok: boolean; erreurs: string[]; alertes: string[] }[] };
class ErreurTechnique extends Error {}
const fr = (iso: string) => iso.split("-").reverse().join("/");
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Appel HTTP avec délai maximal et nouveaux essais : un service gratuit endormi met jusqu'à une minute à se réveiller. */
async function appeler(c: ConfigRobot, url: string, cle: string, corps?: unknown): Promise<unknown> {
  const f = c.fetch ?? fetch, essais = c.essais ?? 3;
  let derniere = "";
  for (let i = 0; i < essais; i++) {
    try {
      const r = await f(url, { method: corps === undefined ? "GET" : "POST", headers: { authorization: `Bearer ${cle}`, "content-type": "application/json" }, body: corps === undefined ? undefined : JSON.stringify(corps), signal: AbortSignal.timeout(c.delaiMs ?? 70_000) });
      if (r.status === 401 || r.status === 403) throw new ErreurTechnique("clé d'accès refusée");
      if (r.status === 400) throw new ErreurTechnique("demande jugée illisible");
      if (r.status >= 500 || r.status === 429 || r.status === 404) { derniere = `réponse ${r.status}`; }
      else return await r.json();
    } catch (e) {
      if (e instanceof ErreurTechnique) throw e;
      derniere = e instanceof Error && e.name === "TimeoutError" ? "pas de réponse dans le délai" : "service injoignable";
    }
    if (i < essais - 1) await pause(c.attenteMs ?? 5_000);
  }
  throw new ErreurTechnique(derniere || "service injoignable");
}

/** Traduit la réponse du SIRH en compte rendu lisible pour le ticket. */
export function rapportCycle(phase: Tache["phase"], d: DonneesCycle, r: ReponseSirh): Rapport {
  const alertes = [...new Set(r.resultats.flatMap((x) => x.alertes.map((a) => (r.resultats.length > 1 ? `${x.nom} : ${a}` : a))))];
  if (r.erreur) return { phase, issue: "refus", resume: r.erreur, details: [], alertes };
  if (!r.ok) {
    const ko = r.resultats.filter((x) => !x.ok);
    return { phase, issue: "refus", resume: `${ko.length} personne${ko.length > 1 ? "s" : ""} sur ${r.resultats.length} en anomalie : rien n'a été modifié.`, details: ko.flatMap((x) => x.erreurs.map((e) => `${x.nom} : ${e}`)), alertes };
  }
  const quoi = `${r.cycle?.libelle ?? d.codeCycle} (${String(r.cycle?.heures ?? "").replace(".", ",")} h par semaine) pour ${r.resultats.length} personne${r.resultats.length > 1 ? "s" : ""} à compter du ${fr(d.dateEffet)}`;
  if (phase === "controle") return { phase, issue: "ok", resume: `Aucun obstacle : ${quoi}.`, details: r.resultats.map((x) => `${x.nom} : conforme`), alertes };
  if (!r.applique && !r.dejaTraite) return { phase, issue: "erreur_technique", resume: "le SIRH n'a pas confirmé l'enregistrement", details: [], alertes };
  return { phase, issue: "ok", resume: `${quoi}.`, details: r.resultats.map((x) => `${x.nom} : cycle ${r.cycle?.code ?? d.codeCycle} enregistré`), alertes, dejaTraite: r.dejaTraite };
}

async function traiter(c: ConfigRobot, t: Tache): Promise<Rapport> {
  if (t.type !== "cycle_horaire") return { phase: t.phase, issue: "refus", resume: "Type de demande non pris en charge par le robot.", details: [], alertes: [] };
  const d = t.donnees as DonneesCycle;
  try {
    const r = (await appeler(c, `${c.sirhUrl}/api/robot/v1/cycles/affectations`, c.sirhCle, {
      reference: t.numero, collaborateurs: d.collaborateurs.map((x) => x.id), codeCycle: d.codeCycle, dateEffet: d.dateEffet, motif: d.motif, simulation: t.phase === "controle",
    })) as ReponseSirh;
    if (!r || typeof r.ok !== "boolean" || !Array.isArray(r.resultats)) return { phase: t.phase, issue: "erreur_technique", resume: "réponse du SIRH incompréhensible", details: [], alertes: [] };
    return rapportCycle(t.phase, d, r);
  } catch (e) {
    return { phase: t.phase, issue: "erreur_technique", resume: e instanceof ErreurTechnique ? e.message : "erreur inattendue", details: [], alertes: [] };
  }
}

/** Un passage du robot : contrôle les nouvelles demandes, exécute celles qui sont validées. Deux tours au plus, pour enchaîner contrôle puis exécution en mode automatique. */
export async function passage(c: ConfigRobot): Promise<Bilan> {
  const t0 = Date.now();
  const b: Bilan = { debut: new Date(t0).toISOString(), dureeMs: 0, vus: 0, controles: 0, executes: 0, refus: 0, erreurs: 0, message: null };
  const faits = new Set<string>();
  try {
    for (let tour = 0; tour < 2; tour++) {
      const rep = (await appeler(c, `${c.guichetUrl}/api/robot/taches`, c.guichetCle)) as { actif: boolean; taches: Tache[] };
      if (!rep.actif) { b.message = "Robot en pause (réglage du Guichet)."; break; }
      const aFaire = rep.taches.filter((t) => !faits.has(`${t.numero}:${t.phase}`));
      if (aFaire.length === 0) break;
      for (const t of aFaire) {
        faits.add(`${t.numero}:${t.phase}`); b.vus++;
        const r = await traiter(c, t);
        if (r.issue === "erreur_technique") b.erreurs++;
        else if (r.issue === "refus") b.refus++;
        else if (t.phase === "controle") b.controles++;
        else b.executes++;
        await appeler(c, `${c.guichetUrl}/api/robot/rapports`, c.guichetCle, { numero: t.numero, rapport: r });
      }
    }
  } catch (e) {
    b.message = `Passage interrompu : ${e instanceof Error ? e.message : "erreur inattendue"}.`;
  }
  b.dureeMs = Date.now() - t0;
  try { await appeler({ ...c, essais: 1 }, `${c.guichetUrl}/api/robot/passages`, c.guichetCle, b); } catch { /* le bilan est facultatif */ }
  return b;
}

export function configDepuisEnv(env: NodeJS.ProcessEnv = process.env): ConfigRobot | string {
  const guichetUrl = (env.GUICHET_URL ?? `http://127.0.0.1:${env.PORT ?? 3200}`).replace(/\/$/, ""), sirhUrl = (env.SIRH_URL ?? "").replace(/\/$/, "");
  const guichetCle = env.GUICHET_ROBOT_KEY ?? env.ROBOT_API_KEY ?? "", sirhCle = env.SIRH_API_KEY ?? env.ROBOT_API_KEY ?? "";
  if (!sirhUrl) return "SIRH_URL n'est pas défini.";
  if (guichetCle.length < 24 || sirhCle.length < 24) return "Clé du robot absente (ROBOT_API_KEY, 24 caractères au moins).";
  return { guichetUrl, guichetCle, sirhUrl, sirhCle };
}
