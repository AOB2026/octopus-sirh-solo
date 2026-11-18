import { exigerSession } from "@/lib/session";
import { getDb } from "@/db";
import { getDateReference } from "@/lib/parametres";
import { compteursSalarie } from "@/lib/gta-periodes-db";
import { salariesGta } from "@/lib/gta-temps-db";
import { hm } from "@/lib/gta-temps";
import { FormulaireAction } from "@/components/formulaire-action";
import { GtaNav } from "@/components/gta-nav";
import { ajusterCompteurAction } from "../../gta-temps-actions";

export const dynamic = "force-dynamic";
const MOIS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];

export default async function Compteurs({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await exigerSession();
  const a = { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role };
  const sp = await searchParams, db = await getDb(), ref = (await getDateReference(db)).date;
  const visibles = await salariesGta(db, a);
  const idC = Number(sp.c) || s.idCollaborateur || visibles[0]?.idCollaborateur, annee = Number(sp.annee) || Number(ref.slice(0, 4));
  const c = visibles.find((x) => x.idCollaborateur === idC);
  const k = c ? await compteursSalarie(db, a, idC!, annee, ref) : null;
  const tot = (f: (m: NonNullable<typeof k>["mois"][number]) => number) => (k ? k.mois.reduce((t, m) => t + f(m), 0) : 0);
  return (
    <main>
      <GtaNav actif="/gta/compteurs" role={s.role} />
      <h1>Compteurs de temps</h1>
      <form className="filtres" method="get">
        {visibles.length > 1 && <label>Salarié<select name="c" defaultValue={idC}>{visibles.map((x) => <option key={x.idCollaborateur} value={x.idCollaborateur}>{x.nom} {x.prenom} ({x.idCollaborateur})</option>)}</select></label>}
        <label>Année<input name="annee" inputMode="numeric" defaultValue={annee} /></label>
        <button type="submit" className="secondaire">Afficher</button>
      </form>
      {!c || !k ? <p className="erreur" role="alert">Salarié hors de votre périmètre.</p> : <>
        <section className="grille" aria-label="Soldes et cumuls">
          <div className="kpi"><div className="kpi-valeur">{k.soldes.cp.toLocaleString("fr-FR")} j</div><div className="kpi-libelle">Solde congés payés</div></div>
          <div className="kpi"><div className="kpi-valeur">{k.soldes.rtt.toLocaleString("fr-FR")} j</div><div className="kpi-libelle">Solde RTT</div></div>
          <div className="kpi"><div className="kpi-valeur">{hm(tot((m) => m.valide))}</div><div className="kpi-libelle">Temps validé {annee}</div></div>
          <div className="kpi"><div className="kpi-valeur">{hm(tot((m) => m.hs25 + m.hs50))}</div><div className="kpi-libelle">Heures supplémentaires {annee}</div></div>
          <div className="kpi"><div className="kpi-valeur">{hm(tot((m) => m.hc10 + m.hc25))}</div><div className="kpi-libelle">Heures complémentaires {annee}</div></div>
          <div className="kpi"><div className="kpi-valeur">{hm(tot((m) => m.nuit))}</div><div className="kpi-libelle">Heures de nuit {annee}</div></div>
        </section>
        <h2>Compteurs mensuels {annee} · {c.prenom} {c.nom}</h2>
        <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Compteurs mensuels (défilement horizontal possible)">
          <table><thead><tr><th>Mois</th><th>Théorique</th><th>Validé</th><th>Payé</th><th>HS 25 %</th><th>HS 50 %</th><th>HC 10 %</th><th>HC 25 %</th><th>Nuit</th><th>Dimanche</th><th>Férié</th><th>Retards</th><th>Jours d&apos;absence</th></tr></thead>
            <tbody>{k.mois.map((m) => <tr key={m.mois}><th scope="row">{MOIS[m.mois - 1]}</th><td>{hm(m.theorique)}</td><td>{hm(m.valide)}</td><td>{hm(m.paye)}</td><td>{hm(m.hs25)}</td><td>{hm(m.hs50)}</td><td>{hm(m.hc10)}</td><td>{hm(m.hc25)}</td><td>{hm(m.nuit)}</td><td>{hm(m.dimanche)}</td><td>{hm(m.ferie)}</td><td>{m.retards}</td><td>{m.absences}</td></tr>)}</tbody>
          </table>
        </div>
        <p className="sous-titre">Heures supplémentaires et complémentaires : calcul à la semaine civile, rattachée au mois de son dimanche. Valeurs des règles : référentiel des règles (codes GTA_*), marquées fictives jusqu&apos;à validation.</p>
        <h2>Mouvements des compteurs CP et RTT</h2>
        <p className="sous-titre">Les soldes ne sont jamais écrasés : chaque acquisition, prise, annulation ou régularisation est un mouvement positif ou négatif.</p>
        <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Mouvements des compteurs (défilement horizontal possible)">
          <table><thead><tr><th>Date</th><th>Compteur</th><th>Jours</th><th>Motif</th></tr></thead>
            <tbody>{k.mouvements.map((m) => <tr key={m.id}><td>{m.creeLe.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })}</td><td>{m.typeSolde}</td><td>{Number(m.jours) > 0 ? "+" : ""}{Number(m.jours).toLocaleString("fr-FR")}</td><td>{m.motif}</td></tr>)}</tbody>
          </table>
        </div>
        {s.role === "RH_ADMIN" && <>
          <h2>Régulariser un compteur</h2>
          <FormulaireAction action={ajusterCompteurAction} bouton="Enregistrer le mouvement">
            <input type="hidden" name="idCollaborateur" value={idC} />
            <div className="deux-colonnes">
              <label>Compteur<select name="type"><option value="CP">Congés payés</option><option value="RTT">RTT</option></select></label>
              <label>Jours (négatif pour retirer, par demi-journée)<input name="jours" inputMode="decimal" required /></label>
              <label>Date d&apos;effet<input type="date" name="dateEffet" required defaultValue={ref} /></label>
              <label>Justificatif (référence)<input name="justificatif" /></label>
            </div>
            <label>Motif (obligatoire)<input name="motif" required minLength={5} /></label>
          </FormulaireAction>
        </>}
      </>}
    </main>
  );
}
