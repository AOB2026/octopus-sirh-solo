import { authentifierPourApi } from "@/lib/api-robot";
import { corpsJson, garde, json } from "../garde";
export const dynamic = "force-dynamic";
/** L'outil de tickets vérifie l'identité d'un utilisateur avec ses identifiants du SIRH (aucun second mot de passe à gérer). */
export async function POST(req: Request) {
  const g = await garde(req, "authentification");
  if (g instanceof Response) return g;
  const c = await corpsJson(req);
  if (!c) return json({ ok: false, erreur: "Demande illisible." }, 400);
  const r = await authentifierPourApi(g.db, String(c.email ?? ""), String(c.motDePasse ?? ""));
  return json(r, r.ok ? 200 : r.verrouille ? 429 : 401);
}
