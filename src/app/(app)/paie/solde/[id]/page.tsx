import Link from "next/link";
import { notFound } from "next/navigation";
import { and, desc, eq } from "drizzle-orm";
import { exigerRole } from "@/lib/session";
import { getDb } from "@/db";
import { collaborateurs, documents, paiePeriodes } from "@/db/schema";
import { calculerSoldeCollaborateur, TYPES_DOC_FIN } from "@/lib/paie-solde-db";
import { libelleMois } from "@/lib/paie";
import { frDate } from "@/lib/gta";
import { FormulaireAction } from "@/components/formulaire-action";
import { genererDocFinAction, integrerSoldeAction } from "../../../paie-reg-actions";

const eur = (v: number) => v.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
type SP = { preavisMois?: string; preavisEffectue?: string; payerRtt?: string; cdi?: string };

export default async function Solde({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SP> }) {
  const s = await exigerRole("RH_ADMIN");
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const sp = await searchParams;
  const db = await getDb();
  const [c] = await db.select().from(collaborateurs).where(eq(collaborateurs.idCollaborateur, id));
  if (!c) notFound();
  const o = { preavisMois: Number((sp.preavisMois ?? "0").replace(",", ".")) || 0, preavisEffectue: sp.preavisEffectue !== "0", payerRtt: sp.payerRtt === "1", cdiProposeFinCdd: sp.cdi === "1" };
  const a = { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role };
  const r = await calculerSoldeCollaborateur(db, a, id, o);
  const periodes = (await db.select().from(paiePeriodes).where(and(eq(paiePeriodes.moteur, "complet"), eq(paiePeriodes.statut, "en_cours"))).orderBy(desc(paiePeriodes.annee), desc(paiePeriodes.mois)));
  const docs = await db.select({ id: documents.id, nom: documents.nomFichier, date: documents.dateDocument }).from(documents).where(and(eq(documents.idCollaborateur, id), eq(documents.categorie, "Attestation"), eq(documents.genere, true))).orderBy(desc(documents.id));
  const masque = (t: string) => /Certificat|Attestation employeur|Reçu pour solde/.test(t);
  return (
    <main>
      <p><Link href="/sorties">← Sorties</Link></p>
      <h1>Solde de tout compte · {c.prenom} {c.nom}</h1>
      {!r.ok ? <p className="erreur" role="alert">{r.erreur}</p> : (
        <>
          <p className="sous-titre">{c.intitulePoste} · {c.typeContrat} · entré(e) le {frDate(c.dateEmbauche)}, sortie le {frDate(r.entree.dateSortie)} ({r.entree.motif}) · ancienneté {String(r.solde.anciennete).replace(".", ",")} an(s) · salaire de référence {eur(r.entree.salaireMensuel)} € bruts</p>
          <form method="get" className="carte formulaire">
            <h2>Hypothèses</h2>
            <div className="deux-colonnes">
              <label>Préavis (mois)<input name="preavisMois" inputMode="decimal" defaultValue={sp.preavisMois ?? ""} /></label>
              <label>Préavis<select name="preavisEffectue" defaultValue={sp.preavisEffectue ?? "1"}><option value="1">Effectué</option><option value="0">Non effectué (indemnité compensatrice, licenciement)</option></select></label>
              <label>Solde de RTT<select name="payerRtt" defaultValue={sp.payerRtt ?? "0"}><option value="0">Non payé</option><option value="1">Payé ({String(r.entree.soldeRtt).replace(".", ",")} j)</option></select></label>
              <label>CDI proposé à l'issue du CDD<select name="cdi" defaultValue={sp.cdi ?? "0"}><option value="0">Non</option><option value="1">Oui</option></select></label>
            </div>
            <button type="submit" className="secondaire">Recalculer</button>
          </form>
          <h2>Éléments du solde</h2>
          {r.solde.lignes.length === 0 ? <p className="sous-titre">Aucune indemnité de fin de contrat due dans ces hypothèses.</p> : (
            <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Éléments du solde (défilement horizontal possible)">
              <table>
                <thead><tr><th>Élément</th><th>Calcul</th><th>Cotisations</th><th>Montant brut</th></tr></thead>
                <tbody>
                  {r.solde.lignes.map((l) => <tr key={l.code}><td>{l.libelle}</td><td>{l.detail}</td><td>{l.nature === "gain_soumis" ? "Soumis" : "Non soumis (simplifié)"}</td><td>{eur(l.montant)}</td></tr>)}
                  <tr><th scope="row" colSpan={3}>Total</th><th>{eur(r.solde.total)}</th></tr>
                </tbody>
              </table>
            </div>
          )}
          {r.solde.alertes.length > 0 && <ul className="liste-controles">{r.solde.alertes.map((t, i) => <li key={i}><span className="badge orange">À savoir</span> {t}</li>)}</ul>}
          {r.solde.lignes.length > 0 && (
            <>
              <h2>Intégrer au bulletin de sortie</h2>
              {periodes.length === 0 ? <p className="sous-titre">Ouvrez d'abord une période de paie complète (mois de sortie) pour y intégrer le solde.</p> : (
                <FormulaireAction action={integrerSoldeAction} bouton="Ajouter au bulletin">
                  <input type="hidden" name="idCollaborateur" value={id} />
                  <input type="hidden" name="preavisMois" value={o.preavisMois} /><input type="hidden" name="preavisEffectue" value={o.preavisEffectue ? "1" : "0"} />
                  <input type="hidden" name="payerRtt" value={o.payerRtt ? "1" : "0"} /><input type="hidden" name="cdi" value={o.cdiProposeFinCdd ? "1" : "0"} />
                  <label>Période de paie<select name="idPeriode">{periodes.map((p) => <option key={p.id} value={p.id}>{libelleMois(p.annee, p.mois)}</option>)}</select></label>
                </FormulaireAction>
              )}
            </>
          )}
          <h2>Documents de fin de contrat</h2>
          <p className="sous-titre">Générés au format PDF et archivés dans le dossier du collaborateur. Le reçu pour solde de tout compte reprend le dernier bulletin validé : générez-le après validation de la paie de sortie.</p>
          <div className="grille">
            {(Object.keys(TYPES_DOC_FIN) as (keyof typeof TYPES_DOC_FIN)[]).filter((t) => t !== "salaire_ijss").map((t) => (
              <FormulaireAction key={t} action={genererDocFinAction} bouton={`Générer : ${TYPES_DOC_FIN[t]}`} secondaire>
                <input type="hidden" name="idCollaborateur" value={id} /><input type="hidden" name="type" value={t} />
                <h3>{TYPES_DOC_FIN[t]}</h3>
              </FormulaireAction>
            ))}
          </div>
          {docs.filter((d) => masque(d.nom)).length > 0 && (
            <ul className="liste-simple">{docs.filter((d) => masque(d.nom)).map((d) => <li key={d.id}><a href={`/api/documents/${d.id}`}>{d.nom}</a>{d.date && <span className="meta">{frDate(d.date)}</span>}</li>)}</ul>
          )}
        </>
      )}
    </main>
  );
}
