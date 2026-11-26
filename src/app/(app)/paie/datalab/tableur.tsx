import Link from "next/link";
import type { Db } from "@/db/connect";
import type { Acteur } from "@/lib/gta-db";
import { libelleMois } from "@/lib/paie";
import { FAMILLES, filtrerTableur, tableurPaie } from "@/lib/tableur-paie-db";
import { filtreDepuisParams, paramsDepuisFiltre } from "@/lib/tableur-params";

const fmt = (n: number | undefined) => (n === undefined ? "" : n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
type Periode = { id: number; annee: number; mois: number; statut: string };

/** DataLab simplifié (lot 75) : un tableau comme dans Excel, une colonne par rubrique, filtres par rubrique, tri et total. */
export async function TableurPaie({ db, a, periodes, u }: { db: Db; a: Acteur; periodes: Periode[]; u: URLSearchParams }) {
  const p = periodes.find((x) => x.id === Number(u.get("periode"))) ?? periodes[0];
  if (!p) return <p className="vide">Aucune période de paie complète.</p>;
  const t = await tableurPaie(db, a, p.id);
  if (!t) return <p className="vide">Période indisponible.</p>;
  const f = filtreDepuisParams(u), r = filtrerTableur(t, f);
  const famillesActives = f.familles.length ? f.familles : f.rubriques.length ? [] : ["Totaux"];
  const lienTri = (cle: string) => `/paie/datalab?${paramsDepuisFiltre(p.id, f, { tri: cle, sens: f.tri === cle && f.sens === "asc" ? "desc" : "asc", familles: famillesActives })}`;
  const fleche = (cle: string) => (f.tri === cle ? (f.sens === "asc" ? " ▲" : " ▼") : "");
  const detail = t.rubriques.filter((x) => x.famille !== "Totaux");
  return (
    <>
      <form method="get" className="carte formulaire">
        <div className="filtres-tableur">
          <label>Période<select name="periode" defaultValue={p.id}>{periodes.map((x) => <option key={x.id} value={x.id}>{`${libelleMois(x.annee, x.mois)}${x.statut === "validee" ? "" : " (provisoire)"}`}</option>)}</select></label>
          <label>Rechercher<input name="q" defaultValue={f.q} placeholder="Nom ou matricule" /></label>
          <label>Service<select name="service" defaultValue={f.service}><option value="">Tous</option>{r.services.map((s) => <option key={s} value={s}>{s}</option>)}</select></label>
          <fieldset><legend>Colonnes par famille</legend>{FAMILLES.map((x) => <label key={x} className="case"><input type="checkbox" name="fam" value={x} defaultChecked={famillesActives.includes(x)} /> {x}</label>)}</fieldset>
        </div>
        <details>
          <summary>{`Filtrer par rubrique (${f.rubriques.length} choisie(s) sur ${detail.length})`}</summary>
          <div className="rubriques-choix">{detail.map((x) => <label key={x.cle} className="case"><input type="checkbox" name="r" value={x.cle} defaultChecked={f.rubriques.includes(x.cle)} /> {`${x.libelle} · ${x.famille.toLowerCase()}`}</label>)}</div>
        </details>
        <p className="boutons"><button type="submit">Afficher</button><Link href="/paie/datalab">Réinitialiser</Link></p>
      </form>
      <p className="sous-titre" role="status">{`${r.lignes.length} salarié(s) · ${r.colonnes.length} colonne(s)${t.provisoire ? " · calcul provisoire (période en cours)" : ""} · `}<a href={`/api/paie/datalab/tableur?${paramsDepuisFiltre(p.id, f, { familles: famillesActives })}`}>Exporter en Excel</a></p>
      <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Tableur de paie (défilement horizontal possible)">
        <table className="tableur">
          <thead><tr>
            <th className="col-fixe"><Link href={lienTri("nom")}>{`Salarié${fleche("nom")}`}</Link></th>
            <th><Link href={lienTri("service")}>{`Service${fleche("service")}`}</Link></th>
            {r.colonnes.map((c) => <th key={c.cle} className="nombre" title={c.famille}><Link href={lienTri(c.cle)}>{`${c.libelle}${c.famille === "Cotisations patronales" ? " (pat.)" : c.famille === "Cotisations salariales" ? " (sal.)" : ""}${fleche(c.cle)}`}</Link></th>)}
          </tr></thead>
          <tbody>{r.lignes.map((l) => (
            <tr key={l.id}><td className="col-fixe"><Link href={`/collaborateurs/${l.id}`}>{l.nom}</Link></td><td>{l.service}</td>{r.colonnes.map((c) => <td key={c.cle} className="nombre">{fmt(l.v[c.cle])}</td>)}</tr>
          ))}</tbody>
          <tfoot><tr><td className="col-fixe">Total</td><td></td>{r.colonnes.map((c) => <td key={c.cle} className="nombre">{fmt(r.totaux[c.cle])}</td>)}</tr></tfoot>
        </table>
      </div>
    </>
  );
}
