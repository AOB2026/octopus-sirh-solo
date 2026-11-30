import Link from "next/link";
import { BandeauCycle, periodePaie } from "../cycle";
import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { paiePeriodes } from "@/db/schema";
import { exigerRole } from "@/lib/session";
import { getDateReference } from "@/lib/parametres";
import { libelleMois } from "@/lib/paie";
import { ecartsPeriode } from "@/lib/ecarts-paie-db";
import { LIBELLE_NIVEAU, SEUILS_DEFAUT, type NiveauEcart } from "@/lib/ecarts-paie";
import { FormulaireAction } from "@/components/formulaire-action";
import { commenterEcartAction } from "./actions";

export const dynamic = "force-dynamic";
const eur = (n: number) => n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const sgn = (n: number) => `${n > 0 ? "+" : n < 0 ? "-" : ""}${eur(Math.abs(n))}`;
const cls = (n: number) => (n > 0 ? "ecart-plus" : n < 0 ? "ecart-moins" : undefined);
const FILTRES: [string, string][] = [["examiner", "À examiner"], ["fort", "Écarts forts"], ["a_verifier", "À vérifier"], ["entree", "Entrées"], ["sortie", "Sorties"], ["tous", "Tous"]];

/** Écarts de paie M / M-1 (lot 75) : écarts surlignés, explication par rubrique, commentaire du gestionnaire. */
export default async function Ecarts({ searchParams }: { searchParams: Promise<{ periode?: string; voir?: string }> }) {
  const s = await exigerRole("RH_ADMIN");
  const db = await getDb(), sp = await searchParams;
  const periodes = (await db.select().from(paiePeriodes).where(eq(paiePeriodes.moteur, "complet")).orderBy(desc(paiePeriodes.annee), desc(paiePeriodes.mois)));
  const [ra, rm] = (await getDateReference(db)).date.split("-").map(Number);
  const { periode: active, periodes: toutes } = await periodePaie(db, sp.periode);
  const p = periodes.find((x) => x.id === active?.id) ?? periodes.find((x) => x.id === Number(sp.periode)) ?? periodes.find((x) => x.annee === ra && x.mois === rm) ?? periodes[0];
  if (!p) return <main><h1>Écarts M / M-1</h1><p className="vide">Aucune période de paie complète. <Link href="/paie">Ouvrir une période</Link></p></main>;
  const e = (await ecartsPeriode(db, { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }, p.id))!;
  const voir = FILTRES.some(([k]) => k === sp.voir) ? sp.voir! : "examiner";
  const lignes = e.lignes.filter((l) => voir === "tous" || (voir === "examiner" ? l.niveau !== "stable" : l.niveau === voir));
  const y = e.synthese, mois = libelleMois(p.annee, p.mois), avant = e.precedente ? libelleMois(e.precedente.annee, e.precedente.mois) : "mois précédent";
  const tuile = (titre: string, m: number, m1: number, unite = " €") => (
    <div className="kpi"><div className="kpi-valeur">{`${eur(m)}${unite}`}</div><div className="kpi-libelle">{titre}</div><div className={`kpi-detail ${cls(m - m1) ?? ""}`}>{`${sgn(m - m1)}${unite} vs ${avant}`}</div></div>
  );
  return (
    <main className="page-large">
      <h1>{`Écarts de paie · ${mois} / ${avant}`}</h1>
      <BandeauCycle db={db} idPeriode={p.id} chemin="/paie/ecarts" periodes={toutes} />
      <p className="sous-titre">{`Chaque bulletin est comparé à celui du mois précédent. Surligné en orange : écart d'au moins ${SEUILS_DEFAUT.pct} % ou ${SEUILS_DEFAUT.montant} € sur le net ; en rouge : au moins ${SEUILS_DEFAUT.fort} % et ${SEUILS_DEFAUT.montant} €. L'explication liste les rubriques qui ont le plus bougé ; ajoutez votre commentaire pour garder la trace du contrôle.`}{p.statut !== "validee" ? " Mois en cours : calcul provisoire." : ""}</p>
      <p className="boutons">{periodes.slice(0, 12).map((x) => <Link key={x.id} href={`/paie/ecarts?periode=${x.id}`} aria-current={x.id === p.id ? "page" : undefined}>{libelleMois(x.annee, x.mois)}</Link>)}</p>
      {!e.precedente || e.precedente.statut !== "validee" ? <p className="alerte-texte">{`Pas de paie validée pour ${avant} : tous les salariés apparaissent comme des entrées.`}</p> : null}
      <div className="grille">
        {tuile("Masse brute", y.brutM, y.brutM1)}
        {tuile("Net à payer", y.netM, y.netM1)}
        {tuile("Coût employeur", y.coutM, y.coutM1)}
        <div className="kpi"><div className="kpi-valeur">{y.effectifM}</div><div className="kpi-libelle">Salariés payés</div><div className="kpi-detail">{`${y.effectifM1} en ${avant}`}</div></div>
        <div className={`kpi${y.parNiveau.fort ? " erreur" : " alerte"}`}><div className="kpi-valeur">{y.parNiveau.fort + y.parNiveau.a_verifier}</div><div className="kpi-libelle">Écarts à examiner</div><div className="kpi-detail">{`dont ${y.parNiveau.fort} fort(s) · ${y.parNiveau.entree} entrée(s) · ${y.parNiveau.sortie} sortie(s)`}</div></div>
      </div>
      <nav className="sous-onglets" aria-label="Filtrer les écarts">{FILTRES.map(([k, l]) => <Link key={k} href={`/paie/ecarts?periode=${p.id}&voir=${k}`} aria-current={k === voir ? "page" : undefined}>{l}</Link>)}</nav>
      {lignes.length === 0 ? <p className="vide">Aucun salarié dans ce filtre.</p> : (
        <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Écarts par salarié (défilement horizontal possible)">
          <table className="tableur">
            <thead><tr><th>Salarié</th><th>Service</th><th>Niveau</th><th className="nombre">{`Net ${avant}`}</th><th className="nombre">{`Net ${mois}`}</th><th className="nombre">Écart net</th><th className="nombre">Écart %</th><th className="nombre">Écart brut</th><th className="nombre">Écart coût</th><th>Explication</th><th>Commentaire</th></tr></thead>
            <tbody>{lignes.map((l) => {
              const c = e.commentaires[String(l.id)];
              return (
                <tr key={l.id} className={`ecart-${l.niveau}`}>
                  <td><Link href={p.statut === "validee" ? `/collaborateurs/${l.id}?onglet=remuneration` : `/paie/${p.id}/agent/${l.id}`}>{l.nom}</Link></td><td>{l.service}</td>
                  <td><span className={`badge${l.niveau === "fort" ? " rouge" : l.niveau === "a_verifier" ? " orange" : ""}`}>{LIBELLE_NIVEAU[l.niveau as NiveauEcart]}</span></td>
                  <td className="nombre">{l.m1 ? eur(l.m1.net) : "-"}</td><td className="nombre">{l.m ? eur(l.m.net) : "-"}</td>
                  <td className={`nombre ${cls(l.ecartNet) ?? ""}`}>{sgn(l.ecartNet)}</td><td className="nombre">{l.pctNet === null ? "" : `${l.pctNet > 0 ? "+" : ""}${String(l.pctNet).replace(".", ",")} %`}</td>
                  <td className="nombre">{sgn(l.ecartBrut)}</td><td className="nombre">{sgn(l.ecartCout)}</td>
                  <td>{l.causes.length ? <ul className="causes">{l.causes.map((x, i) => <li key={i}>{x}</li>)}</ul> : ""}</td>
                  <td>
                    <FormulaireAction action={commenterEcartAction} bouton="OK" className="commentaire-ecart">
                      <input type="hidden" name="periode" value={p.id} /><input type="hidden" name="id" value={l.id} />
                      <input name="texte" defaultValue={c?.texte ?? ""} maxLength={300} placeholder="Commentaire" aria-label={`Commentaire pour ${l.nom}`} />
                    </FormulaireAction>
                    {c && <span className="discret">{`${c.par} · ${new Date(c.le).toLocaleDateString("fr-FR")}`}</span>}
                  </td>
                </tr>);
            })}</tbody>
          </table>
        </div>
      )}
    </main>
  );
}
