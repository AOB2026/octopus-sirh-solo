import { getDb } from "@/db";
import { exigerSession } from "@/lib/session";
import { getDateReference } from "@/lib/parametres";
import { frDate } from "@/lib/gta";
import { MODES, plafondAnnuelExonere, type Mode } from "@/lib/mobilite";
import { choixAValider, distanceDomicileTravail, etatMobilite, prixCarburant, tableauRse } from "@/lib/mobilite-db";
import { FormulaireAction } from "@/components/formulaire-action";
import { BarresHorizontales } from "@/components/graphiques";
import { SimulateurMobilite } from "./simulateur";
import { actualiserAction, deciderChoixAction } from "./actions";

export const dynamic = "force-dynamic";
const eur = (x: number | string) => Number(x).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";
const STATUT: Record<string, string> = { soumis: "En attente du manager", valide: "Validé", refuse: "Refusé", annule: "Remplacé avant validation", remplace: "Remplacé" };

/** Prime mobilité (lot 50) : simulation, choix validé par le N+1, intégration en paie, indicateurs RSE. */
export default async function Mobilite() {
  const s = await exigerSession(), db = await getDb(), ref = (await getDateReference(db)).date;
  const a = { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role };
  const prix = await prixCarburant(db);
  const dist = s.idCollaborateur !== null ? await distanceDomicileTravail(db, s.idCollaborateur) : null;
  const etat = s.idCollaborateur !== null ? await etatMobilite(db, s.idCollaborateur) : null;
  const aValider = await choixAValider(db, a);
  const rse = await tableauRse(db, a);
  const plafond = plafondAnnuelExonere(ref);
  return (
    <main>
      <h1>Prime mobilité</h1>
      <p className="sous-titre">Choisissez votre mode de trajet domicile-travail : la prise en charge est calculée chaque jour (prix du carburant, distance, tarifs Navigo), validée par votre manager puis versée avec la paie. Plafond d&apos;exonération : {plafond.regime}.</p>
      <p className="discret">Carburant aujourd&apos;hui : gazole {prix.gazole.toLocaleString("fr-FR")} €/L, SP95-E10 {prix.sp95e10.toLocaleString("fr-FR")} €/L ({prix.source}). Politique de prise en charge et prime verte : accord d&apos;entreprise fictif.</p>
      {etat && <>
        <section aria-labelledby="t-mon">
          <h2 id="t-mon">Ma situation</h2>
          <div className="grille">
            <div className="carte"><h3>Choix en vigueur</h3>{etat.valide ? <p><strong>{MODES[etat.valide.mode as Mode]?.libelle}</strong> · {eur(etat.valide.montantMensuel)} par mois depuis le {frDate(etat.valide.dateEffet ?? ref)}</p> : <p>Aucun choix validé.</p>}</div>
            <div className="carte"><h3>Trajet</h3>{dist ? <p>{dist.km.toLocaleString("fr-FR")} km entre {dist.adresse} et {dist.site} <small>({dist.source === "itineraire" ? "itinéraire routier" : "estimation à vol d'oiseau × 1,3"})</small></p> : <p>Adresse non renseignée ou distance indisponible : saisissez la distance ci-dessous. <a href="/demandes/declarations">Déclarer mon adresse</a></p>}</div>
            {etat.enAttente && <div className="carte alerte"><h3>En attente</h3><p>{MODES[etat.enAttente.mode as Mode]?.libelle} · {eur(etat.enAttente.montantMensuel)} par mois, en attente de votre manager.</p></div>}
          </div>
        </section>
        <section aria-labelledby="t-sim">
          <h2 id="t-sim">Simuler et choisir</h2>
          <SimulateurMobilite prix={prix} date={ref} distance={dist?.km ?? null} sourceDistance={dist?.source ?? "saisie"} initial={(etat.valide?.mode as Mode) ?? undefined} />
        </section>
      </>}
      {aValider.length > 0 && (
        <section aria-labelledby="t-valider">
          <h2 id="t-valider">Choix à valider ({aValider.length})</h2>
          <ul className="liste-simple">{aValider.map((x) => (
            <li key={x.ch.id} className="choix-a-valider"><div><strong>{x.prenom} {x.nom}</strong> · {MODES[x.ch.mode as Mode]?.libelle} · {Number(x.ch.distanceKm).toLocaleString("fr-FR")} km · <strong>{eur(x.ch.montantMensuel)}</strong> par mois
              <br /><small>{x.ch.detail.map((d) => `${d.libelle} : ${eur(d.montant)}`).join(" · ")}</small></div>
              <FormulaireAction action={deciderChoixAction} afficherBouton={false} className="formulaire en-ligne">
                <input type="hidden" name="id" value={x.ch.id} />
                <label>Motif (si refus)<input name="motif" maxLength={300} /></label>
                <div className="boutons"><button type="submit" name="decision" value="valide">Valider</button><button type="submit" name="decision" value="refuse" className="secondaire">Refuser</button></div>
              </FormulaireAction>
            </li>))}</ul>
        </section>
      )}
      {rse && (
        <section aria-labelledby="t-rse">
          <h2 id="t-rse">Valorisation RSE (choix validés)</h2>
          <div className="grille">
            <section className="carte kpi"><h3>Salariés couverts</h3><p className="chiffre">{rse.total}</p></section>
            <section className="carte kpi"><h3>Mobilité douce</h3><p className="chiffre">{rse.partDouce} %</p></section>
            <section className="carte kpi"><h3>CO₂ estimé</h3><p className="chiffre">{rse.co2Tonnes.toLocaleString("fr-FR")} t/an</p><p>{rse.co2EviteTonnes.toLocaleString("fr-FR")} t évitées par rapport au tout-voiture</p></section>
            <section className="carte kpi"><h3>Budget mensuel</h3><p className="chiffre">{eur(rse.budgetMensuel)}</p></section>
          </div>
          {rse.total > 0 && <section className="carte graphique-mobilite" aria-labelledby="t-modes"><h3 id="t-modes">Répartition des modes de déplacement validés</h3>
            {/* Lot 71 : barres horizontales, libellés lisibles en entier (plus de chevauchement sur l'axe des abscisses) */}
            <BarresHorizontales titre="Répartition des modes de déplacement validés" donnees={(Object.keys(MODES) as Mode[]).map((m) => ({ cle: MODES[m].libelle, n: rse.parMode[m] })).sort((a, b) => b.n - a.n)} />
          </section>}
          <p className="discret">Facteurs d&apos;émission : ordres de grandeur de la Base Empreinte ADEME (kg CO₂e par km), à confirmer avant publication dans un rapport extra-financier.</p>
          <FormulaireAction action={actualiserAction} bouton="Actualiser les primes carburant (mois prochain)" secondaire className="formulaire"><p>Recalcule les primes carburant avec le prix du jour ; une nouvelle version est créée si le montant change.</p></FormulaireAction>
        </section>
      )}
      {etat && etat.historique.length > 0 && (
        <details><summary>Historique de mes choix</summary>
          <table><thead><tr><th>Date</th><th>Mode</th><th>Montant</th><th>État</th><th>Effet</th></tr></thead>
            <tbody>{etat.historique.map((h) => <tr key={h.id}><td>{h.creeLe.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })}</td><td>{MODES[h.mode as Mode]?.libelle}</td><td>{eur(h.montantMensuel)}</td><td>{STATUT[h.statut] ?? h.statut}{h.motif ? ` (${h.motif})` : ""}</td><td>{h.dateEffet ? frDate(h.dateEffet) : "—"}</td></tr>)}</tbody></table>
        </details>
      )}
    </main>
  );
}
