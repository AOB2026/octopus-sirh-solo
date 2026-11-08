import { getDb } from "@/db";
import { getSession } from "@/lib/session";
import { getDateReference, getEntreprise } from "@/lib/parametres";
import { getCandidat } from "@/lib/recrutement-db";
import { genererPdfAccueil } from "@/lib/recrutement-pdf";
import { eq } from "drizzle-orm";
import { collaborateurs } from "@/db/schema";

export const dynamic = "force-dynamic";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await getSession();
  if (!s) return new Response("Non connecté", { status: 401 });
  if (s.role === "COLLABORATEUR") return new Response("Accès refusé", { status: 403 });
  const { id } = await params;
  const db = await getDb();
  const x = Number(id) ? await getCandidat(db, { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }, Number(id)) : null;
  if (!x) return new Response("Introuvable", { status: 404 });
  if (x.c.etape !== "integre") return new Response("Le candidat n'est pas encore intégré", { status: 409 });
  const m = x.o.idManager ? (await db.select({ prenom: collaborateurs.prenom, nom: collaborateurs.nom }).from(collaborateurs).where(eq(collaborateurs.idCollaborateur, x.o.idManager)))[0] : null;
  const pdf = await genererPdfAccueil({ candidat: x.c, offre: x.o, manager: m ? `${m.prenom} ${m.nom}` : "à définir", taches: x.taches }, await getEntreprise(db), (await getDateReference(db)).date);
  return new Response(new Uint8Array(pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="fiche-accueil-${x.c.id}.pdf"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}
