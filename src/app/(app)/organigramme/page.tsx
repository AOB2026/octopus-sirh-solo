import Link from "next/link";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { collaborateurs } from "@/db/schema";
import { exigerSession } from "@/lib/session";
import { porteeCollaborateurs } from "@/lib/droits";
import { construireArbre, type Arbre } from "@/lib/organigramme";

function Branche({ n, liens }: { n: Arbre; liens: Set<number> }) {
  const contenu = (
    <span className="noeud">
      {liens.has(n.id) ? <Link href={`/collaborateurs/${n.id}`}><strong>{n.prenom} {n.nom}</strong></Link> : <strong>{n.prenom} {n.nom}</strong>}
      <small>{n.poste} · {n.service}{n.enfants.length > 0 && ` · ${n.enfants.length} rattaché${n.enfants.length > 1 ? "s" : ""}`}</small>
      {n.managerExterne && <small>Manager : {n.managerExterne.prenom} {n.managerExterne.nom} ({n.managerExterne.service})</small>}
    </span>
  );
  if (n.enfants.length === 0) return <li>{contenu}</li>;
  return (
    <li>
      <details open={true}><summary aria-label={`Replier ou déplier l'équipe de ${n.prenom} ${n.nom}`} />
        {contenu}
        <ul>{n.enfants.map((e) => <Branche key={e.id} n={e} liens={liens} />)}</ul>
      </details>
    </li>
  );
}

export default async function Organigramme({ searchParams }: { searchParams: Promise<{ service?: string }> }) {
  const s = await exigerSession();
  const { service } = await searchParams;
  const db = await getDb();
  const tous = await db.select().from(collaborateurs).where(eq(collaborateurs.statut, "en_poste"));
  // Tout le monde voit la structure ; seules les fiches de son périmètre sont cliquables.
  const accessibles = new Set((await db.select({ id: collaborateurs.idCollaborateur }).from(collaborateurs).where(and(eq(collaborateurs.statut, "en_poste"), porteeCollaborateurs(s)))).map((x) => x.id));
  const services = [...new Set(tous.map((c) => c.codeService))].sort();
  const choisi = service && services.includes(service) ? service : undefined;
  const r = construireArbre(tous.map((c) => ({ id: c.idCollaborateur, prenom: c.prenom, nom: c.nom, poste: c.intitulePoste, service: c.codeService, idManager: c.idManager })), choisi);
  return (
    <main>
      <h1>Organigramme</h1>
      <p className="sous-titre">{r.total} personne{r.total > 1 ? "s" : ""}{choisi ? ` du service ${choisi}` : " en poste"}. Cliquez sur une personne pour ouvrir sa fiche{s.role !== "RH_ADMIN" ? " (dans la limite de votre périmètre)" : ""}.</p>
      <form className="filtres" method="get">
        <label>Service
          <select name="service" defaultValue={choisi ?? ""}>
            <option value="">Toute l'entreprise</option>
            {services.map((x) => <option key={x} value={x}>{x}</option>)}
          </select>
        </label>
        <button type="submit" className="secondaire">Filtrer</button>
      </form>
      {r.anomalies.length > 0 && s.role === "RH_ADMIN" && (
        <details className="carte"><summary>{r.anomalies.length} anomalie{r.anomalies.length > 1 ? "s" : ""} dans la hiérarchie du fichier</summary><ul>{r.anomalies.map((a) => <li key={a}>{a}</li>)}</ul></details>
      )}
      {r.racines.length === 0 ? <p className="sous-titre">Aucune personne à afficher.</p> : (
        <ul className="arbre">{r.racines.map((n) => <Branche key={n.id} n={n} liens={accessibles} />)}</ul>
      )}
    </main>
  );
}
