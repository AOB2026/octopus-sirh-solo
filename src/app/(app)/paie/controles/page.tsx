import Link from "next/link";
import { getDb } from "@/db";
import { exigerRole } from "@/lib/session";
import { etatCycle, historiqueEtapes, SEUIL_ECART_M1 } from "@/lib/paie-cycle-db";
import { syntheseAnomalies, syntheseParControle } from "@/lib/anomalies-paie-db";
import { FormulaireAction } from "@/components/formulaire-action";
import { BandeauCycle, periodePaie } from "../cycle";
import { lancerControlesAction } from "../cycle-actions";
import { TableEgalites } from "../totaux";

export const dynamic = "force-dynamic";

/** ③ Contrôles (lot 81) : relancés sur les résultats du calcul ; les anomalies bloquantes bloquent la DSN. */
export default async function Controles({ searchParams }: { searchParams: Promise<{ periode?: string }> }) {
  await exigerRole("RH_ADMIN");
  const db = await getDb(), sp = await searchParams;
  const { periode: p, periodes } = await periodePaie(db, sp.periode);
  if (!p) return <main><h1>Contrôles</h1><p className="vide">Aucune période de paie.</p></main>;
  const e = await etatCycle(db, p.id);
  const s = await syntheseAnomalies(db, p.id), par = await syntheseParControle(db, p.id);
  const der = (await historiqueEtapes(db, p.id, "controles"))[0];
  const etape = e?.etapes.find((x) => x.cle === "controles");
  const lien = (q: string) => `/paie/anomalies?periode=${p.id}${q}`;
  return (
    <main className="page-large">
      <h1>③ Contrôles</h1>
      <BandeauCycle db={db} idPeriode={p.id} courante="controles" chemin="/paie/controles" periodes={periodes} />
      {e && !e.cloturee && (
        <div className="carte action-cycle">
          <p><strong>{etape?.detail}</strong>{der ? <><br /><small>Derniers contrôles : {der.creeLe.toLocaleString("fr-FR", { timeZone: "Europe/Paris" })}</small></> : null}</p>
          <FormulaireAction action={lancerControlesAction} bouton={der ? "Relancer les contrôles" : "Lancer les contrôles"}><input type="hidden" name="periode" value={p.id} /></FormulaireAction>
        </div>
      )}
      <section className="kpis-stats" aria-label="Synthèse des contrôles">
        <Link className="kpi alerte" href={lien("&priorite=bloquant")}><span>Anomalies bloquantes</span><strong>{s.bloquant}</strong><small>bloquent la DSN</small></Link>
        <Link className="kpi" href={lien("&priorite=alerte")}><span>Alertes</span><strong>{s.alerte}</strong><small>à examiner (justifier ou corriger)</small></Link>
        <Link className="kpi ok" href={lien("&statut=justifiee")}><span>Informations</span><strong>{s.justifiee}</strong><small>alertes justifiées</small></Link>
      </section>
      <p className="sous-titre">Les contrôles portent sur les résultats du calcul. Ils incluent les écarts de brut supérieurs à {SEUIL_ECART_M1} % par rapport au mois précédent (voir <Link href={`/paie/ecarts?periode=${p.id}`}>Écarts M / M-1</Link>).</p>
      {par.length > 0 && (
        <>
          <h2>Par contrôle</h2>
          <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Anomalies par contrôle">
            <table>
              <thead><tr><th>Contrôle</th><th>À traiter</th><th>dont bloquantes</th><th>Justifiées</th><th></th></tr></thead>
              <tbody>{par.map((x) => <tr key={x.controle}><td>{x.libelle}</td><td className="nombre">{x.aTraiter}</td><td className="nombre">{x.bloquant}</td><td className="nombre">{x.justifiees}</td><td><Link href={lien(`&controle=${encodeURIComponent(x.controle)}`)}>Voir</Link></td></tr>)}</tbody>
            </table>
          </div>
        </>
      )}
      {e?.totaux && <><h2>Cohérence entre les étapes</h2><TableEgalites eg={e.egalites} /></>}
    </main>
  );
}
