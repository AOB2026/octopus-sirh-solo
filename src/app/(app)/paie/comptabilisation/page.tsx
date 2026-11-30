import { getDb } from "@/db";
import { exigerRole } from "@/lib/session";
import { etatCycle, historiqueEtapes, type ContenuCompta } from "@/lib/paie-cycle-db";
import { FormulaireAction } from "@/components/formulaire-action";
import { BandeauCycle, periodePaie } from "../cycle";
import { genererComptaAction, transmettreComptaAction } from "../cycle-actions";
import { TableEgalites, eur } from "../totaux";

export const dynamic = "force-dynamic";
const STATUT: Record<string, [string, string]> = { produite: ["Générée", "orange"], transmise: ["Transmise", "vert"], remplacee: ["Remplacée", "gris"] };

function TableEcritures({ l, titre }: { l: ContenuCompta["ecritures"]; titre: string }) {
  const d = Math.round(l.reduce((s, e) => s + e.debit, 0) * 100) / 100, c = Math.round(l.reduce((s, e) => s + e.credit, 0) * 100) / 100;
  return (
    <div className="tableau-defilant" tabIndex={0} role="region" aria-label={titre}>
      <table>
        <thead><tr><th>Date</th><th>Journal</th><th>Compte</th><th>Libellé</th><th>Débit</th><th>Crédit</th></tr></thead>
        <tbody>{l.map((e, i) => <tr key={i}><td>{e.date}</td><td>{e.journal}</td><td>{e.compte}</td><td>{e.libelle}</td><td className="nombre">{e.debit ? eur(e.debit) : ""}</td><td className="nombre">{e.credit ? eur(e.credit) : ""}</td></tr>)}</tbody>
        <tfoot><tr><th colSpan={4}>Total {d === c ? "(équilibré)" : "(déséquilibré)"}</th><td className="nombre">{eur(d)}</td><td className="nombre">{eur(c)}</td></tr></tfoot>
      </table>
    </div>
  );
}

/** ⑤ Comptabilisation (lot 81) : OD de paie depuis les mêmes résultats ; écritures transmises jamais écrasées (contre-passation). */
export default async function Comptabilisation({ searchParams }: { searchParams: Promise<{ periode?: string }> }) {
  await exigerRole("RH_ADMIN");
  const db = await getDb(), sp = await searchParams;
  const { periode: p, periodes } = await periodePaie(db, sp.periode);
  if (!p) return <main><h1>Comptabilisation</h1><p className="vide">Aucune période de paie.</p></main>;
  const e = await etatCycle(db, p.id);
  const versions = await historiqueEtapes(db, p.id, "compta");
  const etape = e?.etapes.find((x) => x.cle === "compta");
  const actuelle = versions[0], contenu = actuelle?.contenu as ContenuCompta | undefined;
  return (
    <main className="page-large">
      <h1>⑤ Comptabilisation</h1>
      <BandeauCycle db={db} idPeriode={p.id} courante="compta" chemin="/paie/comptabilisation" periodes={periodes} />
      {e && !e.cloturee && (
        <div className="carte action-cycle">
          <p><strong>{etape?.detail}</strong></p>
          <div className="boutons">
            {etape && etape.statut !== "bloque" && etape.statut !== "termine" && etape.statut !== "en_cours" && <FormulaireAction action={genererComptaAction} bouton={e.faits.compta.transmiseObsolete ? "Générer la contre-passation et les nouvelles écritures" : e.faits.compta.produite ? "Régénérer les écritures" : "Générer les écritures de paie"}><input type="hidden" name="periode" value={p.id} /></FormulaireAction>}
            {etape?.statut === "en_cours" && <FormulaireAction action={transmettreComptaAction} bouton="Transmettre à la comptabilité"><input type="hidden" name="periode" value={p.id} /></FormulaireAction>}
          </div>
        </div>
      )}
      {e?.cloturee && <p className="info">Période clôturée : les écritures sont disponibles dans les <a href={`/paie/${p.id}/etats`}>états de fin de mois</a>.</p>}
      {e?.totaux && <><h2>Cohérence entre les étapes</h2><TableEgalites eg={e.egalites} /></>}
      {contenu && (
        <section aria-labelledby="t-ecr">
          <h2 id="t-ecr">Écritures version {actuelle.version} <span className={`badge ${STATUT[actuelle.statut][1]}`}>{STATUT[actuelle.statut][0]}</span></h2>
          {contenu.contrePassation.length > 0 && <><h3>Contre-passation des écritures transmises</h3><TableEcritures l={contenu.contrePassation} titre="Contre-passation" /><h3>Nouvelles écritures</h3></>}
          <TableEcritures l={contenu.ecritures} titre="Écritures de paie" />
        </section>
      )}
      {versions.length > 1 && (
        <>
          <h2>Historique</h2>
          <ul className="liste-simple">{versions.map((v) => <li key={v.id}>Version {v.version} · {v.nature === "contre_passation" ? "avec contre-passation" : "normale"} · <span className={`badge ${STATUT[v.statut][1]}`}>{STATUT[v.statut][0]}</span> · générée le {v.creeLe.toLocaleString("fr-FR", { timeZone: "Europe/Paris" })}{v.transmiseLe ? ` · transmise le ${v.transmiseLe.toLocaleString("fr-FR", { timeZone: "Europe/Paris" })}` : ""}</li>)}</ul>
        </>
      )}
    </main>
  );
}
