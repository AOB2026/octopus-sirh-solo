import { getDb } from "@/db";
import { exigerRole } from "@/lib/session";
import { etatCycle, historiqueEtapes } from "@/lib/paie-cycle-db";
import { FormulaireAction } from "@/components/formulaire-action";
import { BandeauCycle, periodePaie } from "../cycle";
import { genererDsnAction, transmettreDsnAction } from "../cycle-actions";
import { TableEgalites, eur } from "../totaux";
import type { TotauxPaie } from "@/lib/paie-cycle";

export const dynamic = "force-dynamic";
const STATUT: Record<string, [string, string]> = { produite: ["Prête", "orange"], transmise: ["Transmise", "vert"], remplacee: ["Remplacée", "gris"] };

/** ④ DSN (lot 81) : produite depuis les résultats contrôlés ; une DSN transmise n'est jamais écrasée (annule et remplace). */
export default async function Dsn({ searchParams }: { searchParams: Promise<{ periode?: string }> }) {
  await exigerRole("RH_ADMIN");
  const db = await getDb(), sp = await searchParams;
  const { periode: p, periodes } = await periodePaie(db, sp.periode);
  if (!p) return <main><h1>DSN</h1><p className="vide">Aucune période de paie.</p></main>;
  const e = await etatCycle(db, p.id);
  const versions = await historiqueEtapes(db, p.id, "dsn");
  const etape = e?.etapes.find((x) => x.cle === "dsn");
  const actuelle = versions[0];
  return (
    <main className="page-large">
      <h1>④ DSN mensuelle</h1>
      <BandeauCycle db={db} idPeriode={p.id} courante="dsn" chemin="/paie/dsn" periodes={periodes} />
      {e && !e.cloturee && (
        <div className="carte action-cycle">
          <p><strong>{etape?.detail}</strong></p>
          <div className="boutons">
            {etape && etape.statut !== "bloque" && etape.statut !== "termine" && (etape.statut !== "en_cours") && <FormulaireAction action={genererDsnAction} bouton={e.faits.dsn.transmiseObsolete ? "Produire la DSN annule et remplace" : e.faits.dsn.produite ? "Régénérer la DSN" : "Générer la DSN"}><input type="hidden" name="periode" value={p.id} /></FormulaireAction>}
            {etape?.statut === "en_cours" && <FormulaireAction action={transmettreDsnAction} bouton="Marquer comme transmise"><input type="hidden" name="periode" value={p.id} /></FormulaireAction>}
          </div>
        </div>
      )}
      {e?.cloturee && <p className="info">Période clôturée : la DSN, le livre de paie et les virements sont disponibles dans les <a href={`/paie/${p.id}/etats`}>états de fin de mois</a>.</p>}
      {actuelle?.totaux != null && (
        <section aria-labelledby="t-dsn-tot">
          <h2 id="t-dsn-tot">DSN version {actuelle.version}{actuelle.nature === "annule_remplace" ? " · annule et remplace" : ""}</h2>
          <TotauxDsn t={actuelle.totaux as TotauxPaie} />
        </section>
      )}
      {e?.totaux && <><h2>Cohérence entre les étapes</h2><TableEgalites eg={e.egalites} /></>}
      {versions.length > 0 && (
        <>
          <h2>Historique des DSN</h2>
          <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Historique des DSN">
            <table>
              <thead><tr><th>Version</th><th>Nature</th><th>Statut</th><th>Générée le</th><th>Transmise le</th><th>Brut</th><th>PAS</th><th>Net payé</th></tr></thead>
              <tbody>{versions.map((v) => { const t = v.totaux as TotauxPaie; return (
                <tr key={v.id}><td>{v.version}</td><td>{v.nature === "annule_remplace" ? "Annule et remplace" : "Normale"}</td><td><span className={`badge ${STATUT[v.statut][1]}`}>{STATUT[v.statut][0]}</span></td>
                  <td>{v.creeLe.toLocaleString("fr-FR", { timeZone: "Europe/Paris" })}</td><td>{v.transmiseLe ? v.transmiseLe.toLocaleString("fr-FR", { timeZone: "Europe/Paris" }) : "—"}</td>
                  <td className="nombre">{eur(t.brut)}</td><td className="nombre">{eur(t.pas)}</td><td className="nombre">{eur(t.netAPayer)}</td></tr>); })}</tbody>
            </table>
          </div>
          {actuelle && <details className="carte"><summary>Aperçu de la DSN version {actuelle.version}</summary><pre className="apercu-dsn">{(actuelle.contenu as { texte: string }).texte}</pre></details>}
        </>
      )}
    </main>
  );
}

function TotauxDsn({ t }: { t: TotauxPaie }) {
  const c: [string, string][] = [["Salariés déclarés", String(t.effectif)], ["Rémunérations brutes", eur(t.brut)], ["Cotisations (sal. + pat.)", eur(t.cotisationsSalariales + t.cotisationsPatronales)], ["Prélèvement à la source", eur(t.pas)], ["Net versé", eur(t.netAPayer)]];
  return <div className="totaux-cycle">{c.map(([l, v]) => <div key={l} className="kpi"><span>{l}</span><strong>{v}</strong></div>)}</div>;
}
