import Link from "next/link";
import { exigerRole } from "@/lib/session";
import { getDb } from "@/db";
import { getParamPaie } from "@/lib/paie-db";
import { FormulaireParametres } from "./formulaire";

export default async function Parametres() {
  await exigerRole("RH_ADMIN");
  const p = await getParamPaie(await getDb());
  return (
    <main>
      <p><Link href="/paie">← Retour à la paie</Link></p>
      <h1>Paramètres de paie</h1>
      <p className="sous-titre">Paramétrage global, identique pour tous les collaborateurs. Simulation : ces taux ne reflètent pas la législation réelle.</p>
      <FormulaireParametres p={p} />
    </main>
  );
}
