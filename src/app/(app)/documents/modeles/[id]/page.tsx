import { notFound } from "next/navigation";
import { getDb } from "@/db";
import { exigerRole } from "@/lib/session";
import { getModele } from "@/lib/courriers-db";
import { OngletsDocuments } from "../../onglets";
import { FormulaireModele, SupprimerModele } from "../../formulaires";

export const dynamic = "force-dynamic";

export default async function Modele({ params }: { params: Promise<{ id: string }> }) {
  const s = await exigerRole("RH_ADMIN");
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const m = await getModele(await getDb(), { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }, id);
  if (!m) notFound();
  return (
    <main>
      <h1>{m.libelle}</h1>
      <OngletsDocuments actif="modeles" />
      <FormulaireModele modele={m} />
      {m.systeme ? <p className="sous-titre">Modèle fourni par défaut : il peut être modifié mais pas supprimé.</p> : <SupprimerModele id={m.id} />}
    </main>
  );
}
