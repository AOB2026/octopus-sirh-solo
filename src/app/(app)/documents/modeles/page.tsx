import Link from "next/link";
import { getDb } from "@/db";
import { exigerRole } from "@/lib/session";
import { listerModeles } from "@/lib/courriers-db";
import { OngletsDocuments } from "../onglets";
import { FormulaireModele } from "../formulaires";

export const dynamic = "force-dynamic";

export default async function Modeles() {
  const s = await exigerRole("RH_ADMIN");
  const l = await listerModeles(await getDb(), { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role });
  return (
    <main>
      <h1>Modèles de courriers</h1>
      <OngletsDocuments actif="modeles" />
      <ul className="liste-simple">
        {l.map((m) => <li key={m.id}><strong>{m.libelle}</strong> {m.systeme && <span className="badge gris">fourni</span>}<span className="meta"><Link className="btn secondaire petit" href={`/documents/modeles/${m.id}`}>Modifier</Link></span></li>)}
      </ul>
      <h2>Nouveau modèle</h2>
      <FormulaireModele />
    </main>
  );
}
