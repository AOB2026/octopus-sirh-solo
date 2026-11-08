import Link from "next/link";
import { getDb } from "@/db";
import { exigerRole } from "@/lib/session";
import { valeursFiltres } from "@/lib/formation-db";
import { DOMAINES_PAR_DEFAUT } from "@/lib/formation";
import { FormulaireFormation } from "../formulaires";

export default async function Nouvelle() {
  await exigerRole("RH_ADMIN");
  const v = await valeursFiltres(await getDb());
  const domaines = [...new Set([...DOMAINES_PAR_DEFAUT, ...v.domaines])];
  return (
    <main>
      <p className="fil"><Link href="/formation">← Catalogue</Link></p>
      <h1>Nouvelle formation</h1>
      <p className="sous-titre">Après création, ajoutez une ou plusieurs sessions avec leurs dates et leur nombre de places.</p>
      <FormulaireFormation domaines={domaines} />
    </main>
  );
}
