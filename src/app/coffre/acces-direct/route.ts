import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { getSession } from "@/lib/session";
import { ouvrirCoffreDirect } from "@/lib/coffre-db";
import { ouvrirSessionCoffre } from "@/lib/coffre-session";

export const dynamic = "force-dynamic";

/**
 * Accès direct au coffre-fort depuis le SIRH (lot 74) : le salarié connecté au portail ouvre son coffre sans ressaisir d'identifiant.
 * La session SIRH sert de preuve d'identité ; le coffre garde sa propre session (cookie limité à /coffre).
 */
export async function GET() {
  const s = await getSession();
  if (!s) redirect("/login");
  const r = await ouvrirCoffreDirect(await getDb(), { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role });
  if (!r.ok) redirect("/coffre-fort");
  await ouvrirSessionCoffre(r.idCompte);
  redirect("/coffre");
}
