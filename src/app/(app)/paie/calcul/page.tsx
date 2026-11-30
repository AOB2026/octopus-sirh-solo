import Link from "next/link";
import { getDb } from "@/db";
import { exigerRole } from "@/lib/session";
import { etatCycle } from "@/lib/paie-cycle-db";
import { FormulaireAction } from "@/components/formulaire-action";
import { BandeauCycle, periodePaie } from "../cycle";
import { lancerCalculAction } from "../cycle-actions";
import { TotauxPeriode, TableEgalites, eur } from "../totaux";

export const dynamic = "force-dynamic";

/** ② Lancement du calcul (lot 81) : le moteur produit les résultats de paie, source unique de la suite du cycle. */
export default async function Calcul({ searchParams }: { searchParams: Promise<{ periode?: string }> }) {
  await exigerRole("RH_ADMIN");
  const db = await getDb(), sp = await searchParams;
  const { periode: p, periodes } = await periodePaie(db, sp.periode);
  if (!p) return <main><h1>Lancement du calcul</h1><p className="vide">Aucune période de paie. <Link href="/paie">Ouvrir une période</Link></p></main>;
  const e = await etatCycle(db, p.id);
  const etape = e?.etapes.find((x) => x.cle === "calcul");
  const lignes = e?.comparaison?.lignes ?? [];
  const modifies = lignes.filter((l) => l.etat !== "a_jour");
  return (
    <main className="page-large">
      <h1>② Lancement du calcul</h1>
      <BandeauCycle db={db} idPeriode={p.id} courante="calcul" chemin="/paie/calcul" periodes={periodes} />
      {e && !e.cloturee && (
        <div className="carte action-cycle">
          <p><strong>{etape?.detail}</strong></p>
          <FormulaireAction action={lancerCalculAction} bouton={e.faits.calcul.lance ? "Recalculer la paie" : "Lancer le calcul"}><input type="hidden" name="periode" value={p.id} /></FormulaireAction>
        </div>
      )}
      {e?.totaux && <><h2>Résultats de paie</h2><TotauxPeriode t={e.totaux} /><h2>Cohérence entre les étapes</h2><TableEgalites eg={e.egalites} /></>}
      {e && !e.cloturee && lignes.length > 0 && (
        <>
          <h2>Bulletins ({lignes.length}){modifies.length ? ` · ${modifies.length} à recalculer` : ""}</h2>
          <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Bulletins de la période">
            <table>
              <thead><tr><th>Salarié</th><th>Service</th><th>Brut calculé</th><th>Net payé calculé</th><th>État</th><th></th></tr></thead>
              <tbody>{[...modifies, ...lignes.filter((l) => l.etat === "a_jour")].map(({ l, stocke, etat, parVariables }) => {
                const r = stocke?.resultat as { totaux: { brut: number; netAPayer: number } } | undefined;
                return (
                  <tr key={l.c.idCollaborateur}>
                    <td>{l.c.nom.toUpperCase()} {l.c.prenom}</td><td>{l.c.codeService}</td>
                    <td className="nombre">{r ? eur(r.totaux.brut) : "—"}</td><td className="nombre">{r ? eur(r.totaux.netAPayer) : "—"}</td>
                    <td>{etat === "a_jour" ? <span className="badge vert">À jour</span> : etat === "manquant" ? <span className="badge orange">Non calculé</span>
                      : <span className="badge orange" title={parVariables ? "Une variable de paie a été modifiée depuis le dernier calcul." : "Dossier, éléments récurrents ou paramètres modifiés depuis le calcul."}>Modifié après calcul{parVariables ? " (variable)" : ""}</span>}</td>
                    <td><Link href={`/paie/${p.id}/agent/${l.c.idCollaborateur}`}>Bulletin</Link></td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
        </>
      )}
    </main>
  );
}
