import { getDb } from "@/db";
import { getSession } from "@/lib/session";
import { getDateReference } from "@/lib/parametres";
import { exporterExcel } from "@/lib/reporting-db";

export const dynamic = "force-dynamic";
/** Liste complète des effectifs en poste avec les informations clés (moteur du module Reporting). RH uniquement. */
const COLONNES_EFFECTIFS = ["matricule", "nom", "prenom", "email", "poste", "service", "societe", "etablissement", "csp", "classification", "manager", "type_contrat", "date_embauche", "anciennete", "date_fin_contrat", "temps_travail", "age", "salaire_mensuel", "salaire_annuel", "solde_cp", "solde_rtt"];
export async function GET() {
  const s = await getSession();
  if (!s) return new Response("Non connecté", { status: 401 });
  if (s.role !== "RH_ADMIN") return new Response("Accès refusé", { status: 403 });
  const db = await getDb(), ref = (await getDateReference(db)).date;
  const x = await exporterExcel(db, { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }, { colonnes: COLONNES_EFFECTIFS, filtres: {}, population: "a_date" }, { date: ref, debut: ref, fin: ref }, `Effectifs au ${ref.split("-").reverse().join("/")}`);
  if (!x) return new Response("Accès refusé", { status: 403 });
  return new Response(new Uint8Array(x), { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="effectifs-${ref}.xlsx"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}
