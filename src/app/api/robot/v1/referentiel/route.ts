import { referentiel } from "@/lib/api-robot";
import { garde, json } from "../garde";
export const dynamic = "force-dynamic";
/** Cycles disponibles et collaborateurs visibles par l'utilisateur indiqué (périmètre calculé par le SIRH, jamais par l'appelant). */
export async function GET(req: Request) {
  const g = await garde(req, "lecture");
  if (g instanceof Response) return g;
  const id = Number(new URL(req.url).searchParams.get("utilisateur"));
  if (!Number.isInteger(id) || id <= 0) return json({ ok: false, erreur: "Paramètre « utilisateur » attendu." }, 400);
  const r = await referentiel(g.db, id);
  return r ? json({ ok: true, ...r }) : json({ ok: false, erreur: "Utilisateur inconnu ou désactivé." }, 404);
}
