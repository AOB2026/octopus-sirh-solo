import Link from "next/link";
import { exigerRole } from "@/lib/session";
import { getDb } from "@/db";
import { getEntreprisePaie, getParamReg } from "@/lib/paie-reg-db";
import { FormulaireAction } from "@/components/formulaire-action";
import { changerEntreprisePaie, changerParamReg } from "../../paie-reg-actions";

const v = (x: number) => String(x).replace(".", ",");

export default async function Reglementaire() {
  await exigerRole("RH_ADMIN");
  const db = await getDb();
  const p = await getParamReg(db), e = await getEntreprisePaie(db);
  return (
    <main>
      <p><Link href="/paie">← Paie</Link></p>
      <h1>Paramètres de la paie complète {p.millesime}</h1>
      <p className="sous-titre">Barèmes 2026 publiés (plafond de la Sécurité sociale, SMIC, taux de cotisations, réduction générale…). Simulation pédagogique : à vérifier avant tout usage réel. Les modifications s'appliquent aux prochains calculs ; les périodes validées ne changent jamais.</p>
      <FormulaireAction action={changerParamReg}>
        <h2>Plafonds et références</h2>
        <div className="deux-colonnes">
          <label>Plafond mensuel de la Sécurité sociale (€)<input name="pmss" inputMode="decimal" defaultValue={v(p.pmss)} /></label>
          <label>Heures mensuelles légales<input name="heuresLegales" inputMode="decimal" defaultValue={v(p.heuresLegales)} /></label>
          <label>SMIC horaire en vigueur (€)<input name="smicHoraire" inputMode="decimal" defaultValue={v(p.smicHoraire)} /></label>
          <label>SMIC horaire retenu pour la réduction générale (€)<input name="smicHoraireRgdu" inputMode="decimal" defaultValue={v(p.smicHoraireRgdu)} /></label>
          <label>Taux accidents du travail (%)<input name="atmp" inputMode="decimal" defaultValue={v(p.atmp)} /></label>
          <label>Contingent annuel d'heures supplémentaires<input name="contingent" inputMode="decimal" defaultValue={v(p.heuresSup.contingent)} /></label>
        </div>
        <label className="case"><input type="checkbox" name="effectif50" defaultChecked={p.effectif50} /> Entreprise de 50 salariés et plus</label>
        <h2>Réduction générale dégressive unique</h2>
        <label className="case"><input type="checkbox" name="rgduActif" defaultChecked={p.rgdu.actif} /> Appliquer la réduction</label>
        <div className="deux-colonnes">
          <label>Coefficient minimal (Tmin)<input name="rgduTmin" inputMode="decimal" defaultValue={v(p.rgdu.tmin)} /></label>
          <label>Coefficient delta (Tdelta)<input name="rgduTdelta" inputMode="decimal" defaultValue={v(p.rgdu.tdelta)} /></label>
        </div>
        <h2>Mutuelle, titres-restaurant, transport, maladie</h2>
        <div className="deux-colonnes">
          <label>Mutuelle : cotisation mensuelle (€)<input name="mutuelleMontant" inputMode="decimal" defaultValue={v(p.mutuelle.cotisationMensuelle)} /></label>
          <label>Mutuelle : part employeur (%, 50 minimum)<input name="mutuellePart" inputMode="decimal" defaultValue={v(p.mutuelle.partEmployeur)} /></label>
          <label>Titre-restaurant : valeur (€)<input name="ticketValeur" inputMode="decimal" defaultValue={v(p.ticket.valeur)} /></label>
          <label>Titre-restaurant : part employeur (%)<input name="ticketPart" inputMode="decimal" defaultValue={v(p.ticket.partEmployeur)} /></label>
          <label>Transports publics : prise en charge (%)<input name="transportPct" inputMode="decimal" defaultValue={v(p.transportPct)} /></label>
          <label>Maladie : jours de carence<input name="carenceJours" inputMode="decimal" defaultValue={v(p.maladie.carenceJours)} /></label>
          <label>Maladie : maintien de salaire employeur (%)<input name="maintienPct" inputMode="decimal" defaultValue={v(p.maladie.maintienPct)} /></label>
          <label>Calendrier du mois sur le bulletin<select name="calendrierAffichage" defaultValue={p.calendrier?.affichage ?? "toujours"}>
            <option value="toujours">Toujours affiché</option><option value="si_absence">Seulement s'il y a une absence</option><option value="jamais">Jamais (masqué)</option>
          </select></label>
        </div>
        <h2>Cotisations et contributions</h2>
        <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Taux de cotisations (défilement horizontal possible)">
          <table>
            <thead><tr><th>Cotisation</th><th>Organisme</th><th>Assiette</th><th>Taux salarial %</th><th>Taux patronal %</th><th>Active</th></tr></thead>
            <tbody>
              {p.cotisations.map((c, i) => (
                <tr key={c.code}>
                  <td>{c.libelle}{c.cible === "cadre" ? " (cadres)" : ""}</td><td>{c.organisme}</td><td>{c.assiette}</td>
                  <td><input name={`sal${i}`} inputMode="decimal" defaultValue={v(c.sal)} aria-label={`Taux salarial ${c.code}`} size={6} /></td>
                  <td><input name={`pat${i}`} inputMode="decimal" defaultValue={v(c.pat)} aria-label={`Taux patronal ${c.code}`} size={6} /></td>
                  <td><input type="checkbox" name={`actif${i}`} defaultChecked={c.actif} aria-label={`Cotisation ${c.code} active`} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </FormulaireAction>

      <h2>Identité de l'employeur (bulletins, DSN, virements)</h2>
      <FormulaireAction action={changerEntreprisePaie}>
        <div className="deux-colonnes">
          <label>SIRET<input name="siret" defaultValue={e.siret} /></label>
          <label>Code APE<input name="ape" defaultValue={e.ape} /></label>
          <label>IDCC<input name="idcc" defaultValue={e.idcc} /></label>
          <label>Convention collective<input name="convention" defaultValue={e.convention} /></label>
          <label>N° URSSAF<input name="urssaf" defaultValue={e.urssaf} /></label>
          <label>Caisse de retraite complémentaire<input name="caisseRetraite" defaultValue={e.caisseRetraite} /></label>
          <label>Organisme de prévoyance<input name="organismePrevoyance" defaultValue={e.organismePrevoyance} /></label>
          <label>Mutuelle<input name="mutuelle" defaultValue={e.mutuelle} /></label>
          <label>IBAN de l'entreprise (compte débité)<input name="ibanEntreprise" defaultValue={e.ibanEntreprise} /></label>
          <label>BIC<input name="bicEntreprise" defaultValue={e.bicEntreprise} /></label>
          <label>Identifiant créancier SEPA (ICS)<input name="ics" defaultValue={e.ics} /></label>
          <label>Jour de paiement des salaires<input name="jourPaiement" inputMode="numeric" defaultValue={e.jourPaiement} /></label>
        </div>
      </FormulaireAction>
    </main>
  );
}
