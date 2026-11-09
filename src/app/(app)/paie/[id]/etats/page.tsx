import Link from "next/link";
import { notFound } from "next/navigation";
import { exigerRole } from "@/lib/session";
import { getDb } from "@/db";
import { anomaliesEtats, chargerEtats } from "@/lib/paie-etats-db";
import { ecrituresComptables, fichierSepa, provisionCp, recapCotisations } from "@/lib/paie-etats";

const eur = (v: number) => v.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default async function Etats({ params }: { params: Promise<{ id: string }> }) {
  const s = await exigerRole("RH_ADMIN");
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const d = await chargerEtats(await getDb(), { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }, id);
  if (!d) notFound();
  const rec = recapCotisations(d.bulletins);
  const ec = ecrituresComptables(d.bulletins, d.dateFin, d.libelle);
  const sepa = fichierSepa(d.bulletins, d.emp, d.annee, d.mois, d.libelle, new Date());
  const anomalies = anomaliesEtats(d.bulletins);
  const prov = provisionCp(d.bulletins);
  const lien = (type: string, t: string) => <a className="btn secondaire" href={`/api/paie/etats?periode=${id}&type=${type}`}>{t}</a>;
  return (
    <main>
      <p><Link href={`/paie/${id}`}>← Paie de {d.libelle}</Link></p>
      <h1>États de fin de mois · {d.libelle}</h1>
      <p className="sous-titre">Documents de clôture de la paie validée : livre de paie, récapitulatif des cotisations à payer par organisme, virements des salaires, écritures comptables et aperçu de la DSN. {d.bulletins.length} bulletins.</p>
      {anomalies.length > 0 && <ul className="liste-controles">{anomalies.map((a, i) => <li key={i}><span className="badge orange">À vérifier</span> {a}</li>)}</ul>}
      <p className="boutons">
        {lien("livre", "Livre de paie (Excel)")}{lien("cotisations", "Cotisations par organisme (CSV)")}{lien("sepa", "Virements SEPA (XML)")}{lien("ecritures", "Écritures comptables (CSV)")}{lien("dsn", "Aperçu DSN (texte)")}
      </p>
      {sepa.erreurs.length > 0 && <p className="erreur" role="status">Virements : {sepa.erreurs.join(" ")}</p>}
      <h2>Cotisations à payer par organisme</h2>
      <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Cotisations par organisme (défilement horizontal possible)">
        <table>
          <thead><tr><th>Organisme</th><th>Part salariale</th><th>Part patronale</th><th>Total à payer</th></tr></thead>
          <tbody>
            {rec.parOrganisme.map((o) => <tr key={o.organisme}><td>{o.organisme}</td><td>{eur(o.sal)}</td><td>{eur(o.pat)}</td><td><strong>{eur(o.total)}</strong></td></tr>)}
            <tr><th scope="row">Total</th><th>{eur(rec.totalSal)}</th><th>{eur(rec.totalPat)}</th><th>{eur(rec.totalSal + rec.totalPat)}</th></tr>
          </tbody>
        </table>
      </div>
      <h2>Virements de salaires</h2>
      <p>{sepa.nbVirements} virement{sepa.nbVirements > 1 ? "s" : ""} pour un total de <strong>{eur(sepa.total)} €</strong>{sepa.exclus.length > 0 ? ` · ${sepa.exclus.length} exclu${sepa.exclus.length > 1 ? "s" : ""} : ${sepa.exclus.slice(0, 5).map((x) => `${x.nom} (${x.raison})`).join(", ")}${sepa.exclus.length > 5 ? "…" : ""}` : ""}.</p>
      <h2>Provision pour congés payés</h2>
      <p>Estimation à <strong>{eur(prov.total)} €</strong> (charges patronales comprises) pour {prov.lignes.length} salarié{prov.lignes.length > 1 ? "s" : ""} ayant un solde de congés, d'après les soldes actuels et le salaire journalier (salaire ÷ 21,67). Détail par salarié dans l'onglet « Provision congés payés » du livre de paie.</p>
      <h2>Écritures comptables</h2>
      <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Écritures comptables (défilement horizontal possible)">
        <table>
          <thead><tr><th>Compte</th><th>Libellé</th><th>Débit</th><th>Crédit</th></tr></thead>
          <tbody>
            {ec.ecritures.map((e, i) => <tr key={i}><td>{e.compte}</td><td>{e.libelle}</td><td>{e.debit ? eur(e.debit) : ""}</td><td>{e.credit ? eur(e.credit) : ""}</td></tr>)}
            <tr><th scope="row" colSpan={2}>Total {ec.equilibre ? "(équilibré)" : "(DÉSÉQUILIBRÉ)"}</th><th>{eur(ec.totalDebit)}</th><th>{eur(ec.totalCredit)}</th></tr>
          </tbody>
        </table>
      </div>
    </main>
  );
}
