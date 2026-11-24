import Link from "next/link";
import { getDb } from "@/db";
import { exigerRole } from "@/lib/session";
import { getDateReference } from "@/lib/parametres";
import { suiviSorties } from "@/lib/offboarding-db";
import { frDate } from "@/lib/gta";
import { collaborateurs } from "@/db/schema";
import { and, eq, isNull } from "drizzle-orm";
import { csp } from "@/lib/organisation";
import { NouvelleSortie } from "./nouvelle-sortie";

export const dynamic = "force-dynamic";

type L = { id: number; nom: string; prenom: string; service: string; poste: string; contrat: string; dateFinContrat: string | null; dateSortie: string; motif: string; faites: number; total: number; enRetard: number; pct: number };
type SP = Promise<Record<string, string | undefined>>;
const PAR_PAGE = 10;
const TRIS = { sortie: "Date de sortie", nom: "Nom", service: "Service", contrat: "Contrat" } as const;
const norm = (x: string) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
function Tableau({ l }: { l: L[] }) {
  return (
    <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Sorties (défilement horizontal possible)"><table>
      <thead><tr><th>Personne</th><th>Service</th><th>Contrat</th><th>Sortie</th><th>Motif</th><th>Checklist</th><th></th></tr></thead>
      <tbody>{l.map((x) => (
        <tr key={x.id}>
          <td>{x.prenom} {x.nom}<br /><small style={{ color: "var(--discret)" }}>{x.poste}</small></td><td>{x.service}</td><td>{x.contrat}{x.dateFinContrat ? <><br /><small>fin prévue {frDate(x.dateFinContrat)}</small></> : null}</td><td>{frDate(x.dateSortie)}</td><td>{x.motif || "—"}</td>
          <td>{x.total === 0 ? "—" : <>{x.faites}/{x.total} <span className={`badge ${x.pct === 100 ? "vert" : x.enRetard ? "rouge" : "orange"}`}>{x.pct} %</span>{x.enRetard > 0 && <small> · {x.enRetard} en retard</small>}</>}</td>
          <td><Link className="btn petit" href={`/sorties/${x.id}`}>Démarche et checklist</Link> <Link className="btn secondaire petit" href={`/collaborateurs/${x.id}`}>Ouvrir le dossier</Link> <Link className="btn secondaire petit" href={`/paie/solde/${x.id}`}>Solde de tout compte</Link></td>
        </tr>))}</tbody>
    </table></div>
  );
}

export default async function Sorties({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const s = await exigerRole("RH_ADMIN");
  const db = await getDb();
  const ref = await getDateReference(db);
  const r = (await suiviSorties(db, { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }, ref.date))!;
  const tous = [...r.aVenir, ...r.effectues];
  const partants = await db.select().from(collaborateurs).where(and(eq(collaborateurs.statut, "en_poste"), isNull(collaborateurs.dateSortie)));
  const services = [...new Set(tous.map((x) => x.service))].sort(), contrats = [...new Set(tous.map((x) => x.contrat))].sort();
  const q = norm(sp.q ?? "").trim(), du = sp.du ?? "", au = sp.au ?? "", tri = (sp.tri ?? "sortie") in TRIS ? sp.tri ?? "sortie" : "sortie", sens = sp.sens === "asc" ? 1 : -1;
  const garde = (x: L) => (!q || norm(`${x.prenom} ${x.nom} ${x.id} ${x.poste} ${x.motif}`).includes(q)) && (!sp.service || x.service === sp.service) && (!sp.contrat || x.contrat === sp.contrat) && (!du || x.dateSortie >= du) && (!au || x.dateSortie <= au);
  const cle = (x: L) => tri === "nom" ? `${x.nom} ${x.prenom}` : tri === "service" ? `${x.service} ${x.nom}` : tri === "contrat" ? `${x.contrat} ${x.nom}` : x.dateSortie;
  const trier = (l: L[]) => [...l].sort((x, y) => cle(x).localeCompare(cle(y), "fr") * sens);
  const aVenir = trier(r.aVenir.filter(garde)), effectues = trier(r.effectues.filter(garde));
  const pages = Math.max(1, Math.ceil(effectues.length / PAR_PAGE)), page = Math.min(Math.max(1, Number(sp.page) || 1), pages);
  const lienPage = (n: number) => `/sorties?${new URLSearchParams({ ...Object.fromEntries(Object.entries(sp).filter(([, v]) => v) as [string, string][]), page: String(n) })}#t-effectues`;
  const filtre = !!(q || sp.service || sp.contrat || du || au);
  return (
    <main>
      <h1>Sorties et départs</h1>
      <p className="sous-titre">Démarche, délais et checklist de départ de chaque collaborateur qui quitte l&apos;entreprise.</p>
      <NouvelleSortie dateRef={ref.date} partants={partants.map((c) => ({ id: c.idCollaborateur, nom: `${c.nom} ${c.prenom} (${c.idCollaborateur})`, csp: csp(c.niveauClassification), embauche: c.dateEmbauche, contrat: c.typeContrat, finContrat: c.dateFinContrat, service: c.codeService }))
        .sort((x, y) => x.nom.localeCompare(y.nom, "fr"))} />
      {r.contratsEchus.length > 0 && (
        <section className="carte" aria-label="Contrats échus à régulariser">
          <h2>Contrats arrivés à échéance ({r.contratsEchus.length})</h2>
          <p className="sous-titre">Ces personnes sont toujours « en poste » alors que leur contrat à durée déterminée est terminé. Déclarez leur sortie pour lancer la checklist de départ.</p>
          <ul className="liste-simple">{r.contratsEchus.slice(0, 15).map((e) => <li key={e.id}><Link href={`/collaborateurs/${e.id}`}>{e.prenom} {e.nom}</Link> <small>({e.service}, {e.type})</small><span className="meta">fin le {frDate(e.fin!)}</span></li>)}</ul>
          {r.contratsEchus.length > 15 && <p className="sous-titre">… et {r.contratsEchus.length - 15} autres.</p>}
        </section>
      )}
      <form method="get" className="filtres grille-filtres" aria-label="Filtrer les départs">
        <label>Rechercher<input type="search" name="q" defaultValue={sp.q ?? ""} placeholder="Nom, matricule, poste, motif…" /></label>
        <label>Service<select name="service" defaultValue={sp.service ?? ""}><option value="">Tous</option>{services.map((x) => <option key={x}>{x}</option>)}</select></label>
        <label>Contrat<select name="contrat" defaultValue={sp.contrat ?? ""}><option value="">Tous</option>{contrats.map((x) => <option key={x}>{x}</option>)}</select></label>
        <label>Sortie du<input type="date" name="du" defaultValue={du} /></label>
        <label>Sortie au<input type="date" name="au" defaultValue={au} /></label>
        <label>Trier par<select name="tri" defaultValue={tri}>{Object.entries(TRIS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label>Ordre<select name="sens" defaultValue={sp.sens ?? "desc"}><option value="desc">Décroissant</option><option value="asc">Croissant</option></select></label>
        <p className="boutons"><button type="submit">Filtrer</button> {filtre && <Link href="/sorties" className="bouton secondaire">Réinitialiser</Link>}</p>
      </form>
      <h2>Départs à venir ({aVenir.length}{filtre ? ` sur ${r.aVenir.length}` : ""})</h2>
      {aVenir.length === 0 ? <p className="vide">Aucun départ planifié{filtre ? " pour ces critères" : ""}.</p> : <Tableau l={aVenir} />}
      <h2 id="t-effectues">Départs effectués ({effectues.length}{filtre ? ` sur ${r.effectues.length}` : ""})</h2>
      {effectues.length === 0 ? <p className="vide">Aucun départ enregistré{filtre ? " pour ces critères" : ""}.</p> : <>
        <Tableau l={effectues.slice((page - 1) * PAR_PAGE, page * PAR_PAGE)} />
        {pages > 1 && <nav className="pagination" aria-label="Pages des départs effectués">
          {page > 1 && <Link href={lienPage(page - 1)}>← Précédente</Link>}
          <span>Page {page} sur {pages} · {PAR_PAGE} par page</span>
          {page < pages && <Link href={lienPage(page + 1)}>Suivante →</Link>}
        </nav>}
      </>}
    </main>
  );
}
