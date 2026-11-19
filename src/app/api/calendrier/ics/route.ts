import { evenementsRdv } from "@/lib/rdv-db";
import { getDb } from "@/db";
import { getSession } from "@/lib/session";
import { getDateReference } from "@/lib/parametres";
import { ajouterJours } from "@/lib/gta";
import { evenementsEquipe } from "@/lib/calendrier-equipe-db";
import { genererIcs, trier } from "@/lib/calendrier-equipe";

export const dynamic = "force-dynamic";

/** Calendrier iCalendar des 30 jours passés et 180 jours à venir, limité à la portée de l'utilisateur. */
export async function GET() {
  const s = await getSession();
  if (!s) return new Response("Non connecté", { status: 401 });
  const db = await getDb();
  const ref = (await getDateReference(db)).date;
  const { evenements: e0 } = await evenementsEquipe(db, s, ajouterJours(ref, -30), ajouterJours(ref, 180));
  const evenements = [...e0, ...(await evenementsRdv(db, { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }, ajouterJours(ref, -30), ajouterJours(ref, 365))).filter((e) => !e.attente)];
  return new Response(genererIcs(trier(evenements)), { headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": `attachment; filename="calendrier-${ref}.ics"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}
