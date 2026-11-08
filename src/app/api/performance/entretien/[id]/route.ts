import { getDb } from "@/db";
import { getSession } from "@/lib/session";
import { getDateReference, getEntreprise } from "@/lib/parametres";
import { getEntretien } from "@/lib/performance-db";
import { genererPdfEntretien } from "@/lib/performance-pdf";

export const dynamic = "force-dynamic";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await getSession();
  if (!s) return new Response("Non connecté", { status: 401 });
  const { id } = await params;
  const db = await getDb();
  const x = Number(id) ? await getEntretien(db, { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }, Number(id)) : null;
  if (!x) return new Response("Introuvable", { status: 404 });
  if (x.masque || (x.e.statut !== "soumis" && x.e.statut !== "signe")) return new Response("Le compte rendu n'est pas encore disponible", { status: 409 });
  const pdf = await genererPdfEntretien({
    collaborateur: `${x.c.prenom} ${x.c.nom}`, poste: x.c.poste, service: x.c.service, manager: x.manager, campagne: x.camp.intitule, type: x.camp.typeEntretien,
    dateEntretien: x.e.dateEntretien, note: x.e.noteGlobale,
    sections: { bilanPeriode: x.e.bilanPeriode, evaluationCompetences: x.e.evaluationCompetences, souhaitsEvolution: x.e.souhaitsEvolution, besoinsFormation: x.e.besoinsFormation, syntheseManager: x.e.syntheseManager },
    commentaire: x.e.commentaireCollaborateur, soumisLe: x.e.soumisLe ? x.e.soumisLe.toISOString() : null, signeLe: x.e.signeLe ? x.e.signeLe.toISOString() : null,
    objectifs: x.objectifs.map((o) => ({ intitule: o.intitule, echeance: o.echeance, avancement: o.avancement })),
  }, await getEntreprise(db), (await getDateReference(db)).date);
  return new Response(new Uint8Array(pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="entretien-${x.e.id}.pdf"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}
