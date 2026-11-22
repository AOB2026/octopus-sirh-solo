import { lireDefinition, lireParametres, parametresSaisis, type Definition } from "@/lib/reporting";
import { executer, lireRapport } from "@/lib/reporting-db";
import { Constructeur } from "../constructeur";
import { OngletsReporting } from "../onglets";
import { contexte, un, type SP } from "../common";

export const dynamic = "force-dynamic";
const DEFAUT: Definition = { colonnes: ["matricule", "nom", "prenom", "poste", "service", "type_contrat", "date_embauche"], filtres: {}, population: "a_date" };

export default async function NouveauRapport({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams, c = await contexte();
  const depuis = Number(un(sp.depuis));
  const source = depuis ? await lireRapport(c.db, c.a, depuis) : null;
  const aDesReglages = sp.population !== undefined;
  const def = aDesReglages ? lireDefinition(sp) : source ? source.rapport.definition as Definition : DEFAUT;
  const p = lireParametres(sp, c.ref);
  const apercu = un(sp.apercu) ? await executer(c.db, c.a, def, p) : null;
  return (
    <main>
      <h1>Reporting</h1>
      <p className="sous-titre">Rapports personnalisés sur les salariés{c.rh ? "" : " de votre équipe"} : choisissez les colonnes, filtrez la population, prévisualisez, enregistrez et exportez en Excel.</p>
      <OngletsReporting actif="nouveau" />
      {source && <p className="info">Copie du rapport « {source.rapport.titre} » : modifiez-le puis enregistrez-le comme nouveau rapport.</p>}
      <Constructeur chemin="/reporting/nouveau" def={def} p={p} saisis={parametresSaisis(sp)} proprietaire={false} titre={un(sp.titre) || (source ? `Copie de ${source.rapport.titre}` : "")} apercu={apercu} vals={c.vals} dest={c.dest} rh={c.rh} erreur={un(sp.erreur) || undefined} />
    </main>
  );
}
