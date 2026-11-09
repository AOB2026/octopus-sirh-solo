import Link from "next/link";
import { exigerRole } from "@/lib/session";
import { getDb } from "@/db";
import { collaborateurs } from "@/db/schema";
import { asc, inArray } from "drizzle-orm";
import { getDateReference } from "@/lib/parametres";
import { listerRetenues } from "@/lib/paie-retenues-db";
import { LIBELLE_TYPE_RETENUE, TYPES_RETENUE, FRACTION_INSAISISSABLE_2026 } from "@/lib/paie-solde";
import { FormulaireAction } from "@/components/formulaire-action";
import { annulerRetenueAction, creerRetenueAction } from "../../paie-reg-actions";

const eur = (v: number) => v.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default async function Retenues() {
  const s = await exigerRole("RH_ADMIN");
  const db = await getDb();
  const l = await listerRetenues(db, { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role });
  const cs = await db.select().from(collaborateurs).orderBy(asc(collaborateurs.nom), asc(collaborateurs.prenom));
  const noms = new Map(cs.map((c) => [c.idCollaborateur, `${c.prenom} ${c.nom}`]));
  const salaries = cs.filter((c) => c.typeContrat !== "Freelance" && c.statut === "en_poste");
  const ref = (await getDateReference(db)).date;
  return (
    <main>
      <p><Link href="/paie">← Paie</Link></p>
      <h1>Retenues sur salaire</h1>
      <p className="sous-titre">Acomptes, avances remboursables, saisies sur rémunération, oppositions et pensions alimentaires. Les retenues sont prélevées automatiquement sur le net des bulletins de la paie complète, dans l'ordre de priorité légal. Les saisies et oppositions respectent le barème 2026 de quotité saisissable et laissent au salarié au moins {eur(FRACTION_INSAISISSABLE_2026)} € par mois.</p>
      <h2>Retenues en cours et historique</h2>
      {l.length === 0 ? <p className="sous-titre">Aucune retenue enregistrée.</p> : (
        <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Retenues (défilement horizontal possible)">
          <table>
            <thead><tr><th>Collaborateur</th><th>Type</th><th>Libellé</th><th>Créancier</th><th>Total</th><th>Mensualité</th><th>Reste dû</th><th>Début</th><th>Statut</th><th></th></tr></thead>
            <tbody>
              {l.map((r) => (
                <tr key={r.id}>
                  <td><Link href={`/paie/dossiers/${r.idCollaborateur}`}>{noms.get(r.idCollaborateur)}</Link></td><td>{LIBELLE_TYPE_RETENUE[r.type]}</td><td>{r.libelle}</td><td>{r.creancier || "—"}</td>
                  <td>{eur(r.montantTotal)}</td><td>{r.mensualite === null ? "En une fois" : eur(r.mensualite)}</td><td>{eur(r.reste)}</td><td>{r.dateDebut}</td>
                  <td><span className={`badge ${r.statut === "actif" ? "orange" : r.statut === "soldee" ? "vert" : "gris"}`}>{r.statut === "actif" ? "En cours" : r.statut === "soldee" ? "Soldée" : "Annulée"}</span></td>
                  <td>{r.statut === "actif" && (
                    <FormulaireAction action={annulerRetenueAction} bouton="Annuler" secondaire className="formulaire-ligne">
                      <input type="hidden" name="idRetenue" value={r.id} />
                    </FormulaireAction>
                  )}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <h2>Nouvelle retenue</h2>
      <FormulaireAction action={creerRetenueAction} bouton="Enregistrer la retenue" vider>
        <div className="deux-colonnes">
          <label>Collaborateur<select name="idCollaborateur" required>{salaries.map((c) => <option key={c.idCollaborateur} value={c.idCollaborateur}>{c.nom} {c.prenom}</option>)}</select></label>
          <label>Type<select name="type" defaultValue="avance">{TYPES_RETENUE.map((t) => <option key={t} value={t}>{LIBELLE_TYPE_RETENUE[t]}</option>)}</select></label>
          <label>Libellé (affiché sur le bulletin)<input name="libelle" maxLength={80} required /></label>
          <label>Créancier / bénéficiaire (saisie, opposition, pension)<input name="creancier" maxLength={80} /></label>
          <label>Référence (n° de dossier, jugement)<input name="reference" maxLength={60} /></label>
          <label>Montant total à retenir (€)<input name="montantTotal" inputMode="decimal" required /></label>
          <label>Mensualité (€) <span className="sous-titre">vide = en une fois</span><input name="mensualite" inputMode="decimal" /></label>
          <label>À partir du<input type="date" name="dateDebut" defaultValue={ref} required /></label>
        </div>
      </FormulaireAction>
    </main>
  );
}
