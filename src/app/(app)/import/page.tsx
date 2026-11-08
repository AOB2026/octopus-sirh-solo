import { exigerRole } from "@/lib/session";
import { FormulaireImport } from "./formulaire";

export default async function PageImport() {
  await exigerRole("RH_ADMIN");
  return (
    <main>
      <h1>Import des collaborateurs</h1>
      <p className="sous-titre">Fichier CSV : séparateur point-virgule ou virgule, dates JJ/MM/AAAA ou AAAA-MM-JJ. Un nouvel import met à jour les collaborateurs existants.</p>
      <FormulaireImport />
    </main>
  );
}
