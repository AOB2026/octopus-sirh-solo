import { journaliserRobot } from "@/lib/api-robot";
import { affecterCycle } from "@/lib/cycles-db";
import { corpsJson, garde, json } from "../../garde";
export const dynamic = "force-dynamic";

/**
 * Changement de cycle horaire demandé par le robot.
 * Corps : { reference, collaborateurs: [matricules], codeCycle, dateEffet, motif, simulation? }
 * simulation = true : contrôles seulement, rien n'est enregistré. Rejouer une référence déjà appliquée ne crée aucun doublon.
 */
export async function POST(req: Request) {
  const g = await garde(req, "cycles");
  if (g instanceof Response) return g;
  const c = await corpsJson(req);
  if (!c) return json({ ok: false, erreur: "Demande illisible." }, 400);
  const ids = Array.isArray(c.collaborateurs) ? c.collaborateurs.map(Number) : [];
  if (ids.some((x) => !Number.isInteger(x))) return json({ ok: false, erreur: "Liste de collaborateurs invalide." }, 400);
  const reference = String(c.reference ?? "").trim();
  const simulation = c.simulation === true;
  const r = await affecterCycle(g.db, { idUtilisateur: null, idCollaborateur: null, role: "ROBOT" }, {
    ids, codeCycle: String(c.codeCycle ?? ""), dateEffet: String(c.dateEffet ?? ""), motif: String(c.motif ?? ""), reference, simulation,
  });
  const statut = r.dejaTraite ? "deja_traite" : r.applique ? "applique" : r.ok && simulation ? "simulation" : "refuse";
  await journaliserRobot(g.db, g.cle.nom, "cycle_horaire", statut, reference || null, {
    codeCycle: r.cycle?.code ?? String(c.codeCycle ?? ""), dateEffet: r.dateEffet, collaborateurs: ids.length, simulation,
    erreurs: [r.erreur, ...r.resultats.flatMap((x) => x.erreurs.map((e) => `${x.nom} : ${e}`))].filter(Boolean).slice(0, 20),
  });
  // 200 : demande comprise (acceptée ou refusée pour une raison métier détaillée) ; le champ « ok » porte le verdict.
  return json(r);
}
