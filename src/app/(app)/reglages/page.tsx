import { exigerRole } from "@/lib/session";
import { getDb } from "@/db";
import { getDateReference, getEntreprise } from "@/lib/parametres";
import { FormulaireReglages } from "./formulaire";
import { FormulaireEntreprise } from "./entreprise";

export default async function Reglages() {
  await exigerRole("RH_ADMIN");
  const db = await getDb();
  const ref = await getDateReference(db);
  return (
    <main>
      <h1>Réglages</h1>
      <h2>Date de référence</h2>
      <p className="sous-titre">Tous les calculs de temps (semaine et mois en cours, ancienneté, âge, historique de 12 mois) partent de cette date. Les contrats du fichier de test sont anciens : choisissez une date proche de leurs échéances pour les démonstrations.</p>
      <FormulaireReglages dateActuelle={ref.date} simulee={ref.simulee} />
      <h2>Identité de l'entreprise</h2>
      <p className="sous-titre">Ces informations apparaissent dans l'en-tête et la signature des documents PDF générés.</p>
      <FormulaireEntreprise e={await getEntreprise(db)} />
    </main>
  );
}
