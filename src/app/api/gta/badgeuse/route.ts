import { getDb } from "@/db";
import { getSession } from "@/lib/session";
import { getDateReference } from "@/lib/parametres";
import { badgerVirtuel, badgesDuJour, heureParis } from "@/lib/badgeuse-db";

export const dynamic = "force-dynamic";
const json = (x: unknown, status = 200) => Response.json(x, { status, headers: { "Cache-Control": "private, no-store" } });

/** Badgeuse virtuelle : GET = état du jour (rafraîchi par le widget), POST = badger. Le salarié connecté, pour lui-même uniquement. */
export async function GET() {
  const s = await getSession();
  if (!s) return json({ erreur: "Non connecté" }, 401);
  if (s.idCollaborateur === null) return json({ erreur: "Compte sans dossier salarié" }, 403);
  const db = await getDb(), date = (await getDateReference(db)).date;
  return json({ date, maintenant: heureParis(), badges: await badgesDuJour(db, s.idCollaborateur, date) });
}
export async function POST(req: Request) {
  const s = await getSession();
  if (!s) return json({ erreur: "Non connecté" }, 401);
  const o = req.headers.get("origin"), h = req.headers.get("host");
  if (o && h && new URL(o).host !== h) return json({ erreur: "Origine refusée" }, 403);
  const db = await getDb(), date = (await getDateReference(db)).date;
  const r = await badgerVirtuel(db, { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }, date);
  if (!r.ok) return json({ erreur: r.erreur }, 422);
  return json({ ...r, date, maintenant: heureParis(), badges: await badgesDuJour(db, s.idCollaborateur!, date) });
}
