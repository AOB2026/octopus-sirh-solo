import Link from "next/link";
import { and, asc, eq, ne } from "drizzle-orm";
import { getDb } from "@/db";
import { collaborateurs } from "@/db/schema";
import { exigerRole } from "@/lib/session";
import { FormulaireOffre } from "../../formulaires";

export const dynamic = "force-dynamic";

export default async function Nouvelle() {
  await exigerRole("RH_ADMIN");
  const db = await getDb();
  const services = (await db.selectDistinct({ c: collaborateurs.codeService }).from(collaborateurs).orderBy(asc(collaborateurs.codeService))).map((x) => ({ valeur: x.c, libelle: x.c }));
  const managers = (await db.select({ id: collaborateurs.idCollaborateur, prenom: collaborateurs.prenom, nom: collaborateurs.nom }).from(collaborateurs).where(and(eq(collaborateurs.profilAcces, "MANAGER"), ne(collaborateurs.statut, "sorti"))).orderBy(asc(collaborateurs.nom))).map((m) => ({ valeur: String(m.id), libelle: `${m.nom} ${m.prenom}` }));
  return (
    <main>
      <p className="fil"><Link href="/recrutement/offres">← Offres</Link></p>
      <div className="page-entete"><h1>Nouvelle offre</h1></div>
      <FormulaireOffre services={services} managers={managers} positions={await (await import("@/lib/donnees-lot77-db")).positionsPourOffre(await getDb())} />
    </main>
  );
}
