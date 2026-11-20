import Link from "next/link";
import { exigerSession } from "@/lib/session";
import { getDb } from "@/db";
import { getDateReference } from "@/lib/parametres";
import { affectationsDe, listerCycles, tableauCycles } from "@/lib/cycles-db";
import { fmtHeures, libellePlage, plageDuJour, JOURS } from "@/lib/cycles";
import { ajouterJours, frDate, semaineDe } from "@/lib/gta";
import { GrilleCycle } from "@/components/grille-cycle";
import { FormulaireAction } from "@/components/formulaire-action";
import { affecterCycleAction } from "../cycles-actions";
import { getGuichetUrl } from "@/lib/api-robot";

export const dynamic = "force-dynamic";
const ORIGINE: Record<string, string> = { initial: "Initial", manuel: "Saisie RH", robot: "Robot" };

export default async function Cycles({ searchParams }: { searchParams: Promise<{ service?: string }> }) {
  const s = await exigerSession();
  const sp = await searchParams;
  const db = await getDb();
  const a = { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role };
  const ref = (await getDateReference(db)).date;
  const miens = s.idCollaborateur ? await affectationsDe(db, a, s.idCollaborateur) : [];
  const courant = miens.find((x) => x.dateDebut <= ref && (!x.dateFin || x.dateFin >= ref)) ?? null;
  const prochain = [...miens].reverse().find((x) => x.dateDebut > ref) ?? null;
  const lundi = semaineDe(ref).debut;
  const jours = Array.from({ length: 14 }, (_, i) => ajouterJours(lundi, i));
  const duJour = (d: string) => { const x = miens.find((m) => m.dateDebut <= d && (!m.dateFin || m.dateFin >= d)); return x ? { ...plageDuJour(x, x.dateDebut, d), code: x.code } : null; };
  const tableau = await tableauCycles(db, a, ref);
  const services = [...new Set(tableau.map((t) => t.service))].sort();
  const filtre = sp.service && services.includes(sp.service) ? sp.service : "";
  const lignes = filtre ? tableau.filter((t) => t.service === filtre) : tableau;
  const cycles = s.role === "RH_ADMIN" ? await listerCycles(db, { actifsSeulement: true }) : [];
  const guichet = await getGuichetUrl(db);
  return (
    <main className="page-large">
      <h1>Cycles horaires</h1>
      <p className="sous-titre">Le cycle horaire fixe les jours et heures de travail prévus, sur une ou plusieurs semaines qui se répètent.{guichet && s.role !== "RH_ADMIN" ? <> Pour demander un changement, passez par le <a href={guichet} target="_blank" rel="noopener noreferrer">Guichet RH</a>.</> : null}</p>
      {s.role === "RH_ADMIN" && <p className="boutons"><Link href="/cycles/definitions">Définir les cycles</Link><Link href="/cycles/robot">Robot et accès</Link>{guichet && <a href={guichet} target="_blank" rel="noopener noreferrer">Ouvrir le Guichet RH</a>}</p>}

      {s.idCollaborateur && (
        <>
          <h2>Mon cycle</h2>
          {!courant ? <p className="sous-titre">Aucun cycle horaire ne vous est attribué pour le moment.</p> : (
            <>
              <p><strong>{courant.libelle}</strong> <span className="badge bleu">{courant.code}</span> · {fmtHeures(courant.heures)} par semaine en moyenne · depuis le {frDate(courant.dateDebut)}</p>
              <GrilleCycle semaines={courant.semaines} titre="Mon cycle horaire" semaineCourante={plageDuJour(courant, courant.dateDebut, ref).semaine} />
            </>
          )}
          {prochain && <p className="succes" role="status">Changement prévu le {frDate(prochain.dateDebut)} : {prochain.libelle} ({fmtHeures(prochain.heures)} par semaine).</p>}
          {miens.length > 0 && (
            <>
              <h3>Mes horaires des deux prochaines semaines</h3>
              <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Horaires des deux prochaines semaines (défilement horizontal possible)">
                <table className="grille-cycle">
                  <thead><tr><th>Jour</th><th>Horaire prévu</th><th>Cycle</th></tr></thead>
                  <tbody>{jours.map((d) => { const x = duJour(d); const j = (new Date(d + "T00:00:00Z").getUTCDay() + 6) % 7; return <tr key={d}><td>{JOURS[j]} {frDate(d)}{d === ref ? <> <span className="badge bleu">aujourd'hui</span></> : null}</td><td className={x?.plage ? "" : "repos"}>{x ? libellePlage(x.plage) : "—"}</td><td>{x?.code ?? "—"}</td></tr>; })}</tbody>
                </table>
              </div>
            </>
          )}
        </>
      )}

      {tableau.length > 0 && (
        <>
          <h2>{s.role === "RH_ADMIN" ? "Cycles de tous les salariés" : "Cycles de mon équipe"}</h2>
          {s.role === "RH_ADMIN" && (
            <form method="get" className="filtres" role="search">
              <label>Service<select name="service" defaultValue={filtre}><option value="">Tous</option>{services.map((x) => <option key={x} value={x}>{x}</option>)}</select></label>
              <button type="submit" className="secondaire">Filtrer</button>
            </form>
          )}
          <FormulaireAction action={affecterCycleAction} bouton="Attribuer le cycle aux personnes cochées" className="formulaire pleine-largeur" afficherBouton={false}>
            {s.role === "RH_ADMIN" && (
              <div className="carte">
                <h3>Changer le cycle des personnes cochées</h3>
                <p className="sous-titre">Saisie directe par les RH. Les contrôles sont les mêmes que pour le robot : durée du contrat, dates, jeunes travailleurs. Si une seule personne est en erreur, rien n'est enregistré.</p>
                <div className="trois-colonnes">
                  <label>Nouveau cycle<select name="codeCycle" required>{cycles.map((c) => <option key={c.code} value={c.code}>{c.libelle} ({fmtHeures(c.heures)})</option>)}</select></label>
                  <label>Date d'effet<input type="date" name="dateEffet" defaultValue={ref} required /></label>
                  <label>Motif<input name="motif" maxLength={200} required /></label>
                </div>
                <p className="boutons"><button type="submit">Attribuer le cycle aux personnes cochées</button> <small className="discret">Cochez les personnes dans le tableau ci-dessous.</small></p>
              </div>
            )}
            <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Cycles par salarié (défilement horizontal possible)">
              <table className="large tableau-cycles">
                <colgroup>{s.role === "RH_ADMIN" && <col style={{ width: "2.75rem" }} />}<col style={{ width: "17%" }} /><col style={{ width: "8%" }} /><col style={{ width: "10%" }} /><col style={{ width: "24%" }} /><col style={{ width: "10%" }} /><col style={{ width: "13%" }} /><col style={{ width: "15%" }} /></colgroup>
                <thead><tr>{s.role === "RH_ADMIN" && <th><span className="sr-only">Sélection</span></th>}<th>Salarié</th><th>Service</th><th>Contrat</th><th>Cycle en vigueur</th><th>Depuis</th><th>Origine</th><th>Changement à venir</th></tr></thead>
                <tbody>
                  {lignes.map((t) => (
                    <tr key={t.id}>
                      {s.role === "RH_ADMIN" && <td><input type="checkbox" name="ids" value={t.id} aria-label={`Sélectionner ${t.prenom} ${t.nom}`} /></td>}
                      <td><Link href={`/collaborateurs/${t.id}`}>{t.prenom} {t.nom}</Link></td><td>{t.service}</td><td>{t.contrat}{t.taux < 1 ? ` (${Math.round(t.taux * 100)} %)` : ""}</td>
                      <td>{t.cycle ? <>{t.cycle.libelle} <span className="badge bleu">{t.cycle.code}</span></> : <span className="badge orange">Aucun cycle</span>}</td>
                      <td>{t.cycle ? frDate(t.cycle.dateDebut) : "—"}</td>
                      <td>{t.cycle ? <span className={`badge ${t.cycle.origine === "robot" ? "vert" : "gris"}`} title={t.cycle.reference ?? undefined}>{ORIGINE[t.cycle.origine] ?? t.cycle.origine}{t.cycle.reference ? ` · ${t.cycle.reference}` : ""}</span> : "—"}</td>
                      <td>{t.aVenir ? <>{t.aVenir.code} le {frDate(t.aVenir.dateDebut)}{t.aVenir.reference ? ` (${t.aVenir.reference})` : ""}</> : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </FormulaireAction>
        </>
      )}

    </main>
  );
}
