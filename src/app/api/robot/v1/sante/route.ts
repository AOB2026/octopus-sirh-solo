import { garde, json } from "../garde";
export const dynamic = "force-dynamic";
/** Vérifie que la clé est reconnue et indique ses droits. */
export async function GET(req: Request) {
  const g = await garde(req, "lecture");
  if (g instanceof Response) return g;
  return json({ ok: true, application: "Octopus SIRH", cle: g.cle.nom, droits: g.cle.portees });
}
