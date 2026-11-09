import { and, asc, eq, ne } from "drizzle-orm";
import { getDb } from "@/db";
import { collaborateurs } from "@/db/schema";
import { exigerRole } from "@/lib/session";
import { listerModeles } from "@/lib/courriers-db";
import { OngletsDocuments } from "../onglets";
import { FormulaireGeneration } from "../formulaires";

export const dynamic = "force-dynamic";

export default async function Generer({ searchParams }: { searchParams: Promise<{ service?: string }> }) {
  const s = await exigerRole("RH_ADMIN");
  const { service = "" } = await searchParams;
  const db = await getDb();
  const modeles = await listerModeles(db, { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role });
  const services = (await db.selectDistinct({ c: collaborateurs.codeService }).from(collaborateurs).orderBy(asc(collaborateurs.codeService))).map((x) => x.c);
  const l = await db.select({ id: collaborateurs.idCollaborateur, nom: collaborateurs.nom, prenom: collaborateurs.prenom, service: collaborateurs.codeService })
    .from(collaborateurs).where(and(ne(collaborateurs.statut, "sorti"), service ? eq(collaborateurs.codeService, service) : undefined)).orderBy(asc(collaborateurs.nom), asc(collaborateurs.prenom));
  return (
    <main>
      <h1>Générer des courriers</h1>
      <p className="sous-titre">Choisissez un modèle et les destinataires : un PDF personnalisé est produit pour chacun et archivé dans son dossier.</p>
      <OngletsDocuments actif="generer" />
      <form className="filtres" method="get">
        <select name="service" defaultValue={service} aria-label="Service"><option value="">Tous les services</option>{services.map((c) => <option key={c}>{c}</option>)}</select>
        <button type="submit">Filtrer la liste</button>
      </form>
      <FormulaireGeneration key={service} modeles={modeles.map((m) => ({ id: m.id, libelle: m.libelle }))} personnes={l.map((p) => ({ id: p.id, nom: `${p.prenom} ${p.nom}`, service: p.service }))} service={service} />
    </main>
  );
}
