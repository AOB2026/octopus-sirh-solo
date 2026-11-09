import Link from "next/link";
import { notFound } from "next/navigation";
import { desc, eq, and } from "drizzle-orm";
import { exigerRole } from "@/lib/session";
import { getDb } from "@/db";
import { collaborateurs, paieBulletins, paiePeriodes } from "@/db/schema";
import { elementsDe, lireDossier, LIBELLE_NATURE } from "@/lib/paie-reg-db";
import { DOSSIER_PAR_DEFAUT, LIBELLE_MODE_PAS, MODES_PAS, formaterIban, formaterNir, manquesDossier } from "@/lib/paie-admin";
import { categorieDe } from "@/lib/paie-reglementaire";
import { FormulaireAction } from "@/components/formulaire-action";
import { ajouterElementPaie, enregistrerDossierPaie, genererDocFinAction, terminerElementPaie } from "../../../paie-reg-actions";
import { getDateReference } from "@/lib/parametres";
import { libelleMois } from "@/lib/paie";
import type { ResultatReg } from "@/lib/paie-reglementaire";

const n = (x: number) => (x === 0 ? "" : String(x).replace(".", ","));

export default async function DossierPaie({ params }: { params: Promise<{ id: string }> }) {
  const s = await exigerRole("RH_ADMIN");
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const db = await getDb();
  const [c] = await db.select().from(collaborateurs).where(eq(collaborateurs.idCollaborateur, id));
  if (!c || c.typeContrat === "Freelance") notFound();
  const a = { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role };
  const d = await lireDossier(db, a, id);
  const v = d ?? DOSSIER_PAR_DEFAUT;
  const els = await elementsDe(db, a, id);
  const aujourdhui = (await getDateReference(db)).date;
  const manques = manquesDossier(d);
  const histo = await db.select({ b: paieBulletins, annee: paiePeriodes.annee, mois: paiePeriodes.mois }).from(paieBulletins).innerJoin(paiePeriodes, eq(paiePeriodes.id, paieBulletins.idPeriode))
    .where(and(eq(paieBulletins.idCollaborateur, id), eq(paiePeriodes.statut, "validee"))).orderBy(desc(paiePeriodes.annee), desc(paiePeriodes.mois)).limit(24);
  const chrono = [...histo].reverse();
  const maxNet = Math.max(1, ...chrono.map((h) => Number(h.b.netAPayer)));
  const cumul = (histo[0]?.b.detail as ResultatReg | null)?.cumuls;
  return (
    <main>
      <p><Link href="/paie/dossiers">← Dossiers de paie</Link></p>
      <h1>Dossier de paie · {c.prenom} {c.nom}</h1>
      <p className="sous-titre">{c.intitulePoste} · {c.typeContrat} · catégorie par défaut : {categorieDe(c.typeContrat, c.niveauClassification).replace("_", "-")}. <Link href={`/collaborateurs/${id}`}>Fiche collaborateur</Link></p>
      {manques.length > 0 && <p className="erreur" role="status">À compléter : {manques.join(", ")}.</p>}
      <FormulaireAction action={enregistrerDossierPaie}>
        <input type="hidden" name="idCollaborateur" value={id} />
        <h2>Identité et paiement</h2>
        <div className="deux-colonnes">
          <label>Numéro de Sécurité sociale (15 caractères)<input name="numeroSecu" defaultValue={v.numeroSecu ? formaterNir(v.numeroSecu) : ""} autoComplete="off" /></label>
          <label>Situation familiale<input name="situationFamiliale" defaultValue={v.situationFamiliale} maxLength={40} /></label>
          <label>Mode de paiement<select name="modePaiement" defaultValue={v.modePaiement}><option value="virement">Virement</option><option value="cheque">Chèque</option></select></label>
          <label>IBAN<input name="iban" defaultValue={v.iban ? formaterIban(v.iban) : ""} autoComplete="off" /></label>
          <label>BIC<input name="bic" defaultValue={v.bic} autoComplete="off" /></label>
        </div>
        <h2>Prélèvement à la source</h2>
        <div className="deux-colonnes">
          <label>Mode<select name="pasMode" defaultValue={v.pasMode}>{MODES_PAS.map((m) => <option key={m} value={m}>{LIBELLE_MODE_PAS[m]}</option>)}</select></label>
          <label>Taux transmis par l'administration (%)<input name="pasTaux" inputMode="decimal" defaultValue={n(v.pasTaux)} /></label>
        </div>
        <h2>Protection sociale et avantages</h2>
        <div className="deux-colonnes">
          <label>Mutuelle<select name="mutuelle" defaultValue={v.mutuelle}><option value="affilie">Affilié</option><option value="dispense">Dispensé</option></select></label>
          <label>Motif de dispense (si dispensé)<input name="motifDispense" defaultValue={v.motifDispense} maxLength={120} /></label>
          <label>Abonnement transports publics (€/mois)<input name="abonnementTransport" inputMode="decimal" defaultValue={n(v.abonnementTransport)} /></label>
          <label>Catégorie de paie (forcer)<select name="categorie" defaultValue={v.categorie}><option value="">Automatique</option><option value="cadre">Cadre</option><option value="non_cadre">Non-cadre</option><option value="apprenti">Apprenti</option><option value="stagiaire">Stagiaire</option></select></label>
        </div>
        <label className="case"><input type="checkbox" name="prevoyance" defaultChecked={v.prevoyance} /> Affilié à la prévoyance complémentaire</label>
        <label className="case"><input type="checkbox" name="titresRestaurant" defaultChecked={v.titresRestaurant} /> Bénéficie des titres-restaurant</label>
      </FormulaireAction>

      <h2>Historique de paie</h2>
      {histo.length === 0 ? <p className="sous-titre">Aucun bulletin validé pour ce salarié.</p> : (
        <>
          <svg role="img" aria-label={`Net à payer des ${chrono.length} derniers bulletins`} viewBox={`0 0 ${Math.max(chrono.length, 6) * 40} 90`} style={{ width: "100%", maxWidth: 560, height: "auto" }}>
            {chrono.map((h, i) => { const hh = (Number(h.b.netAPayer) / maxNet) * 60; return <g key={i}><rect x={i * 40 + 6} y={70 - hh} width={28} height={hh} fill="var(--accent)" rx={2} /><text x={i * 40 + 20} y={84} textAnchor="middle" fontSize={9} fill="var(--discret)">{String(h.mois).padStart(2, "0")}/{String(h.annee).slice(2)}</text></g>; })}
          </svg>
          <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Bulletins (défilement horizontal possible)">
            <table>
              <thead><tr><th>Période</th><th>Brut</th><th>Cotisations sal.</th><th>Net à payer</th><th>Coût employeur</th><th>Bulletin</th></tr></thead>
              <tbody>{histo.map((h) => <tr key={h.b.id}><td>{libelleMois(h.annee, h.mois)}</td><td>{Number(h.b.brutTotal).toLocaleString("fr-FR", { minimumFractionDigits: 2 })}</td><td>{Number(h.b.cotisationsSalariales).toLocaleString("fr-FR", { minimumFractionDigits: 2 })}</td><td><strong>{Number(h.b.netAPayer).toLocaleString("fr-FR", { minimumFractionDigits: 2 })}</strong></td><td>{Number(h.b.coutEmployeur).toLocaleString("fr-FR", { minimumFractionDigits: 2 })}</td><td>{h.b.idDocument && <a href={`/api/documents/${h.b.idDocument}`}>PDF</a>}</td></tr>)}</tbody>
            </table>
          </div>
          {cumul && <p className="sous-titre">Cumuls {histo[0].annee} : brut {cumul.brut.toLocaleString("fr-FR", { minimumFractionDigits: 2 })} € · net imposable {cumul.netImposable.toLocaleString("fr-FR", { minimumFractionDigits: 2 })} € · prélèvement à la source {cumul.pas.toLocaleString("fr-FR", { minimumFractionDigits: 2 })} € · net payé {cumul.netAPayer.toLocaleString("fr-FR", { minimumFractionDigits: 2 })} €.</p>}
        </>
      )}
      <p className="boutons"><Link href="/paie/retenues">Retenues sur salaire</Link><Link href={`/paie/solde/${id}`}>Solde de tout compte</Link></p>
      <FormulaireAction action={genererDocFinAction} bouton="Générer l'attestation de salaire (indemnités journalières)" secondaire>
        <input type="hidden" name="idCollaborateur" value={id} /><input type="hidden" name="type" value="salaire_ijss" />
        <p className="sous-titre">Attestation à fournir à l'assurance maladie en cas d'arrêt : reprend les salaires bruts des trois derniers bulletins validés. Le PDF est archivé dans le dossier du collaborateur.</p>
      </FormulaireAction>
      <h2>Éléments récurrents</h2>
      <p className="sous-titre">Appliqués automatiquement à chaque bulletin sur la période de validité (prime mensuelle, avantage en nature, retenue régulière…).</p>
      {els.length === 0 ? <p className="sous-titre">Aucun élément récurrent.</p> : (
        <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Éléments récurrents (défilement horizontal possible)">
          <table>
            <thead><tr><th>Libellé</th><th>Nature</th><th>Valeur</th><th>Début</th><th>Fin</th><th></th></tr></thead>
            <tbody>
              {els.map((e) => (
                <tr key={e.id}>
                  <td>{e.libelle}</td><td>{LIBELLE_NATURE[e.nature]}</td><td>{e.valeur.toLocaleString("fr-FR")} {e.mode === "pourcentage_base" ? "% du salaire de base" : "€"}</td><td>{e.dateDebut}</td><td>{e.dateFin ?? "—"}</td>
                  <td>{!e.dateFin && (
                    <FormulaireAction action={terminerElementPaie} bouton="Terminer" secondaire className="formulaire-ligne">
                      <input type="hidden" name="idCollaborateur" value={id} /><input type="hidden" name="idElement" value={e.id} />
                      <input type="date" name="dateFin" defaultValue={aujourdhui} aria-label={`Date de fin de ${e.libelle}`} />
                    </FormulaireAction>
                  )}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <h3>Ajouter un élément</h3>
      <FormulaireAction action={ajouterElementPaie} bouton="Ajouter l'élément" vider>
        <input type="hidden" name="idCollaborateur" value={id} />
        <div className="deux-colonnes">
          <label>Libellé<input name="libelle" maxLength={80} required /></label>
          <label>Nature<select name="nature" defaultValue="gain_soumis">{Object.entries(LIBELLE_NATURE).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
          <label>Calcul<select name="mode" defaultValue="montant"><option value="montant">Montant fixe (€)</option><option value="pourcentage_base">% du salaire de base</option></select></label>
          <label>Valeur<input name="valeur" inputMode="decimal" required /></label>
          <label>Début<input type="date" name="dateDebut" defaultValue={aujourdhui} required /></label>
          <label>Fin (facultatif)<input type="date" name="dateFin" /></label>
        </div>
      </FormulaireAction>
    </main>
  );
}
