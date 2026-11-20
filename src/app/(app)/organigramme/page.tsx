import Link from "next/link";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { collaborateurs, preferencesUtilisateurs, utilisateurs } from "@/db/schema";
import { exigerSession } from "@/lib/session";
import { porteeCollaborateurs } from "@/lib/droits";
import { construireArbre, type Arbre } from "@/lib/organigramme";
import { initiales, organisationDe, SOCIETES, telephonePro } from "@/lib/organisation";

const norm = (x: string) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

type Infos = { liens: Set<number>; trouves: Set<number>; emails: Map<number, string>; photos: Map<number, string> };
function Avatar({ id, prenom, nom, photos }: { id: number; prenom: string; nom: string; photos: Map<number, string> }) {
  const p = photos.get(id);
  // eslint-disable-next-line @next/next/no-img-element
  return p ? <img src={p} alt="" className="avatar-orga" width={44} height={44} /> : <span className="avatar-orga initiales" aria-hidden="true" style={{ background: `hsl(${(id * 47) % 360} 60% 28%)` }}>{initiales(prenom, nom)}</span>;
}
function Branche({ n, liens, trouves, emails, photos }: { n: Arbre } & Infos) {
  const mail = emails.get(n.id);
  const contenu = (
    <span className={`noeud${trouves.has(n.id) ? " trouve" : ""}`}>
      <Avatar id={n.id} prenom={n.prenom} nom={n.nom} photos={photos} />
      <span className="noeud-texte">
        {liens.has(n.id) ? <Link href={`/collaborateurs/${n.id}`}><strong>{n.prenom} {n.nom}</strong></Link> : <strong>{n.prenom} {n.nom}</strong>}
        <small>{n.poste} · {n.service}{n.enfants.length > 0 && ` · ${n.enfants.length} rattaché${n.enfants.length > 1 ? "s" : ""}`}</small>
        <small className="contact-orga">{mail && <a href={`mailto:${mail}`}>{mail}</a>} · <a href={`tel:${telephonePro(n.id).replace(/ /g, "")}`}>{telephonePro(n.id)}</a></small>
        {n.managerExterne && <small>Manager : {n.managerExterne.prenom} {n.managerExterne.nom} ({n.managerExterne.service})</small>}
      </span>
    </span>
  );
  if (n.enfants.length === 0) return <li>{contenu}</li>;
  return (
    <li>
      <details open={true}><summary aria-label={`Replier ou déplier l'équipe de ${n.prenom} ${n.nom}`} />
        {contenu}
        <ul>{n.enfants.map((e) => <Branche key={e.id} n={e} liens={liens} trouves={trouves} emails={emails} photos={photos} />)}</ul>
      </details>
    </li>
  );
}

export default async function Organigramme({ searchParams }: { searchParams: Promise<{ service?: string; q?: string; societe?: string }> }) {
  const s = await exigerSession();
  const { service, q = "", societe = "" } = await searchParams;
  const db = await getDb();
  const tous = await db.select().from(collaborateurs).where(eq(collaborateurs.statut, "en_poste"));
  // Tout le monde voit la structure ; seules les fiches de son périmètre sont cliquables.
  const accessibles = new Set((await db.select({ id: collaborateurs.idCollaborateur }).from(collaborateurs).where(and(eq(collaborateurs.statut, "en_poste"), porteeCollaborateurs(s)))).map((x) => x.id));
  const services = [...new Set(tous.map((c) => c.codeService))].sort();
  const choisi = service && services.includes(service) ? service : undefined;
  const parId = new Map(tous.map((c) => [c.idCollaborateur, c]));
  const emails = new Map(tous.map((c) => [c.idCollaborateur, c.email]));
  const photos = new Map((await db.select({ id: utilisateurs.idCollaborateur, photo: preferencesUtilisateurs.photo }).from(preferencesUtilisateurs).innerJoin(utilisateurs, eq(utilisateurs.id, preferencesUtilisateurs.idUtilisateur)))
    .filter((x): x is { id: number; photo: string } => x.id !== null && !!x.photo && x.photo.startsWith("data:image/")).map((x) => [x.id, x.photo]));
  const nq = norm(q.trim());
  const resultats = nq.length < 2 ? [] : tous.filter((c) => {
    const m = c.idManager ? parId.get(c.idManager) : undefined, o = organisationDe(c);
    return [`${c.prenom} ${c.nom}`, `${c.nom} ${c.prenom}`, String(c.idCollaborateur), c.codeService, c.intitulePoste, o.societe, o.etablissement, m ? `${m.prenom} ${m.nom}` : ""].some((x) => norm(x).includes(nq));
  }).filter((c) => !societe || organisationDe(c).societe === societe).slice(0, 30);
  const trouves = new Set(resultats.map((c) => c.idCollaborateur));
  const chaine = (id: number) => { const l: string[] = []; let m = parId.get(id)?.idManager ?? null; let n = 0; while (m && n++ < 10) { const x = parId.get(m); if (!x) break; l.push(`${x.prenom} ${x.nom}`); m = x.idManager; } return l; };
  const r = construireArbre(tous.filter((c) => !societe || organisationDe(c).societe === societe).map((c) => ({ id: c.idCollaborateur, prenom: c.prenom, nom: c.nom, poste: c.intitulePoste, service: c.codeService, idManager: c.idManager })), choisi);
  return (
    <main>
      <h1>Organigramme</h1>
      <p className="sous-titre">{r.total} personne{r.total > 1 ? "s" : ""}{choisi ? ` du service ${choisi}` : " en poste"}. Cliquez sur une personne pour ouvrir sa fiche{s.role !== "RH_ADMIN" ? " (dans la limite de votre périmètre)" : ""}. Les numéros affichés sont les lignes professionnelles (fictives).</p>
      <form className="filtres" method="get" role="search">
        <label>Rechercher
          <input type="search" name="q" defaultValue={q} placeholder="Nom, matricule, manager, service, société…" />
        </label>
        <label>Société
          <select name="societe" defaultValue={societe}>
            <option value="">Toutes</option>
            {SOCIETES.map((x) => <option key={x} value={x}>{x}</option>)}
          </select>
        </label>
        <label>Service
          <select name="service" defaultValue={choisi ?? ""}>
            <option value="">Toute l'entreprise</option>
            {services.map((x) => <option key={x} value={x}>{x}</option>)}
          </select>
        </label>
        <button type="submit" className="secondaire">Filtrer</button>
      </form>
      {nq.length >= 2 && (
        <section className="carte" aria-labelledby="t-resultats">
          <h2 id="t-resultats">{resultats.length} résultat{resultats.length > 1 ? "s" : ""} pour « {q} »</h2>
          {resultats.length > 0 && <ul className="liste-simple resultats-orga">{resultats.map((c) => (
            <li key={c.idCollaborateur}><div>
              {accessibles.has(c.idCollaborateur) ? <Link href={`/collaborateurs/${c.idCollaborateur}`}><strong>{c.prenom} {c.nom}</strong></Link> : <strong>{c.prenom} {c.nom}</strong>} <small>matricule {c.idCollaborateur}</small>
              <br /><small>{c.intitulePoste} · {c.codeService} · {organisationDe(c).societe} · {organisationDe(c).etablissement}</small>
              <br /><small><a href={`mailto:${c.email}`}>{c.email}</a> · {telephonePro(c.idCollaborateur)}</small>
              {chaine(c.idCollaborateur).length > 0 && <><br /><small>Hiérarchie : {chaine(c.idCollaborateur).join(" › ")}</small></>}
            </div></li>))}</ul>}
        </section>
      )}
      {r.anomalies.length > 0 && s.role === "RH_ADMIN" && (
        <details className="carte"><summary>{r.anomalies.length} anomalie{r.anomalies.length > 1 ? "s" : ""} dans la hiérarchie du fichier</summary><ul>{r.anomalies.map((a) => <li key={a}>{a}</li>)}</ul></details>
      )}
      {r.racines.length === 0 ? <p className="sous-titre">Aucune personne à afficher.</p> : (
        <div className="arbre-centre"><ul className="arbre">{r.racines.map((n) => <Branche key={n.id} n={n} liens={accessibles} trouves={trouves} emails={emails} photos={photos} />)}</ul></div>
      )}
    </main>
  );
}
