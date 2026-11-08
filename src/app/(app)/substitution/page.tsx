import Link from "next/link";
import { and, asc, eq, ne } from "drizzle-orm";
import { getDb } from "@/db";
import { collaborateurs } from "@/db/schema";
import { exigerRole } from "@/lib/session";
import { getDateReference } from "@/lib/parametres";
import { FormulaireSubstitution } from "./formulaire";

export default async function Substitution() {
  const s = await exigerRole("RH_ADMIN");
  const db = await getDb();
  const ref = await getDateReference(db);
  const l = await db.select({ id: collaborateurs.idCollaborateur, nom: collaborateurs.nom, prenom: collaborateurs.prenom, service: collaborateurs.codeService })
    .from(collaborateurs).where(and(eq(collaborateurs.statut, "en_poste"), ne(collaborateurs.idCollaborateur, s.idCollaborateur ?? -1))).orderBy(asc(collaborateurs.nom), asc(collaborateurs.prenom));
  return (
    <main>
      <p><Link href="/equipe">← Retour au suivi des absences</Link></p>
      <h1>Saisir une absence pour un collaborateur</h1>
      <p className="sous-titre">Saisie « par substitution » : à utiliser quand la personne ne peut pas le faire elle-même. Les mêmes règles s'appliquent (solde, chevauchement, jours ouvrés), la demande attend la validation du manager, et la mention « saisie par substitution » est conservée avec le nom de l'administrateur.</p>
      <FormulaireSubstitution personnes={l.map((x) => ({ id: x.id, libelle: `${x.nom} ${x.prenom} (${x.service})` }))} dateRef={ref.date} />
    </main>
  );
}
