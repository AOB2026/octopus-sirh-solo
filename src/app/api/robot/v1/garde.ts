import { getDb } from "@/db";
import { annoncerGuichet, tropDAppels, verifierCle, type CleVerifiee, type Portee } from "@/lib/api-robot";
import type { Db } from "@/db/connect";

export const json = (corps: unknown, status = 200) => Response.json(corps, { status, headers: { "Cache-Control": "no-store" } });

/** Contrôle commun des routes réservées aux applications tierces : clé valide, droit suffisant, débit raisonnable. */
export async function garde(req: Request, portee: Portee): Promise<{ db: Db; cle: CleVerifiee } | Response> {
  const db = await getDb();
  const cle = await verifierCle(db, req.headers.get("authorization"), portee);
  if (!cle) return json({ ok: false, erreur: "Clé d'accès absente, invalide ou sans le droit nécessaire." }, 401);
  if (tropDAppels(cle.nom)) return json({ ok: false, erreur: "Trop d'appels : réessayez dans une minute." }, 429);
  await annoncerGuichet(db, req.headers.get("x-guichet-url")); // le Guichet annonce son adresse : le SIRH peut afficher un lien vers lui
  return { db, cle };
}
export async function corpsJson(req: Request): Promise<Record<string, unknown> | null> {
  try { const t = await req.text(); if (t.length > 20_000) return null; const j = JSON.parse(t); return j && typeof j === "object" && !Array.isArray(j) ? j : null; } catch { return null; }
}
