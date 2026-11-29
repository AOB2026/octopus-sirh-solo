import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/db";
import { exigerRole } from "@/lib/session";
import { detailPoste } from "@/lib/entree-db";
import { STATUTS_CONTRAT, STATUTS_POSTE, type StatutContrat } from "@/lib/entree";
import { FormulaireAction } from "@/components/formulaire-action";
import { ficheAction } from "../../actions";
import { affecterPositionAction, creerOffreDepuisPositionAction, modifierPositionAction } from "../../actions-lot80";
import { collaborateurs } from "@/db/schema";
import { ETABLISSEMENTS } from "@/lib/organisation";
import { classifications } from "@/lib/entree-db";
import { MOTIFS_AFFECTATION } from "@/lib/entree-lot80";
import { getDateReference } from "@/lib/parametres";

export const dynamic = "force-dynamic";
const fr = (d: string | null) => (d ? d.split("-").reverse().join("/") : "—");

/** Détail d'une position (code position unique) : caractéristiques, fiche de poste, salariés rattachés, contrats. */
export default async function Poste({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ erreur?: string }> }) {
  await exigerRole("RH_ADMIN");
  const id = Number((await params).id);
  const d = Number.isInteger(id) ? await detailPoste(await getDb(), id) : null;
  if (!d) notFound();
  const p = d.poste;
  const { eq } = await import("drizzle-orm"), { offres } = await import("@/db/schema");
  const db = await getDb();
  const liees = await db.select({ id: offres.id, intitule: offres.intitule, statut: offres.statut }).from(offres).where(eq(offres.idPoste, p.id));
  const { erreur } = await searchParams;
  const occupee = d.salaries.some((c) => c.titulaire && c.statut !== "sorti");
  const offreActive = liees.find((o) => o.statut === "Brouillon" || o.statut === "Publiée");
  const opt = (await db.select({ id: collaborateurs.idCollaborateur, prenom: collaborateurs.prenom, nom: collaborateurs.nom, statut: collaborateurs.statut }).from(collaborateurs))
    .filter((c) => c.statut !== "sorti").sort((x, y) => x.nom.localeCompare(y.nom));
  const classes = await classifications(db), ref = (await getDateReference(db)).date;
  return (
    <main>
      <p><Link href="/entree?vue=positions">← Codes Positions</Link></p>
      <h1>{p.code} · {p.intitule}</h1>
      <p className="sous-titre"><span className="badge">{STATUTS_POSTE[p.statut as keyof typeof STATUTS_POSTE]}</span> · Position · {p.codeService} · {p.bu} · {p.etablissement}</p>
      {erreur && <p className="erreur" role="alert">{erreur}</p>}
      {!occupee && p.statut !== "ferme" && (
        <div className="carte action-position">
          <div><strong>Position à pourvoir.</strong> {offreActive ? <>Une offre la pourvoit déjà : <Link href={`/recrutement/offres/${offreActive.id}`}>{offreActive.intitule}</Link> ({offreActive.statut}).</> : "Lancez le recrutement : l'offre reprend les éléments de la position et propose un texte rédigé à partir de la fiche de poste."}</div>
          {!offreActive && <form action={creerOffreDepuisPositionAction}><input type="hidden" name="idPoste" value={p.id} /><button type="submit">Créer une offre de recrutement</button></form>}
        </div>
      )}
      <dl className="carte fiche">
        <div className="champ"><dt>Code emploi</dt><dd>{d.emploi ? <Link href={`/entree/emplois/${d.emploi.id}`}>{d.emploi.code} · {d.emploi.intitule}</Link> : "—"}</dd></div>
        <div className="champ"><dt>Offre de recrutement</dt><dd>{liees.length ? liees.map((o, i) => <span key={o.id}>{i ? " · " : ""}<Link href={`/recrutement/offres/${o.id}`}>{o.intitule}</Link> ({o.statut})</span>) : "—"}</dd></div>
        <div className="champ"><dt>Classification</dt><dd>{p.niveauClassification} ({p.csp})</dd></div>
        <div className="champ"><dt>Type de contrat</dt><dd>{p.typeContrat}</dd></div>
        <div className="champ"><dt>Salaire de référence</dt><dd>{p.salaireReference ? `${Math.round(Number(p.salaireReference) * 12).toLocaleString("fr-FR")} € annuel brut` : "—"}</dd></div>
        <div className="champ"><dt>Manager de la position</dt><dd>{d.manager ?? "—"}</dd></div>
        <div className="champ"><dt>Créé le</dt><dd>{p.creeLe.toLocaleDateString("fr-FR")}</dd></div>
      </dl>
      <section aria-labelledby="t-sal">
        <h2 id="t-sal">Salariés rattachés ({d.salaries.length})</h2>
        {d.salaries.length === 0 ? <p className="vide">Aucun salarié rattaché : cette position est à pourvoir. <Link href={`/entree?vue=contrats&poste=${p.id}#nouveau-contrat`}>Préparer un contrat</Link></p> : (
          <ul className="liste-simple">{d.salaries.map((c) => <li key={c.idCollaborateur}><div><Link href={`/collaborateurs/${c.idCollaborateur}`}><strong>{c.prenom} {c.nom}</strong></Link> <small>matricule {c.idCollaborateur} · {c.typeContrat} depuis le {fr(c.dateEmbauche)}</small></div>
            <span className={`badge ${c.statut === "sorti" ? "gris" : "vert"}`}>{c.statut === "sorti" ? `Sorti le ${fr(c.dateSortie)}` : c.titulaire ? "Titulaire" : "En poste"}</span></li>)}</ul>
        )}
      </section>
      {p.statut !== "ferme" && !occupee && (
        <section aria-labelledby="t-rattacher">
          <h2 id="t-rattacher">Rattacher un salarié</h2>
          <p className="sous-titre">Le salarié devient titulaire de la position ; son dossier reprend l&apos;intitulé, le service, la classification et le manager. S&apos;il occupait une autre position, le motif du changement est demandé et l&apos;ancienne position redevient à pourvoir.</p>
          <FormulaireAction action={affecterPositionAction} bouton="Rattacher le salarié" className="carte formulaire">
            <input type="hidden" name="idPoste" value={p.id} />
            <label>Salarié<select name="idCollaborateur" required defaultValue=""><option value="" disabled>Choisir…</option>{opt.map((c) => <option key={c.id} value={c.id}>{c.nom} {c.prenom} ({c.id})</option>)}</select></label>
            <label>Motif (en cas de changement de position)<select name="motif" defaultValue=""><option value="">Affectation initiale</option>{MOTIFS_AFFECTATION.map((m) => <option key={m}>{m}</option>)}</select></label>
            <label>Précision (facultatif)<input name="commentaire" maxLength={300} /></label>
            <label>Date d&apos;effet<input type="date" name="dateEffet" defaultValue={ref} required /></label>
          </FormulaireAction>
        </section>
      )}
      <details className="carte" id="modifier-position">
        <summary><strong>Modifier les éléments clés de la position</strong></summary>
        <FormulaireAction action={modifierPositionAction} bouton="Enregistrer les modifications" className="formulaire">
          <input type="hidden" name="id" value={p.id} />
          <label>Intitulé<input name="intitule" defaultValue={p.intitule} required maxLength={100} /></label>
          <label>Établissement (localisation)<select name="etablissement" defaultValue={p.etablissement}>{[...new Set([p.etablissement, ...ETABLISSEMENTS])].map((x) => <option key={x}>{x}</option>)}</select></label>
          <label>Classification<select name="niveauClassification" defaultValue={p.niveauClassification}>{[...new Set([p.niveauClassification, ...classes])].map((x) => <option key={x}>{x}</option>)}</select></label>
          <label>Type de contrat<select name="typeContrat" defaultValue={p.typeContrat}>{["CDI", "CDD", "Alternance", "Stage", "Freelance"].map((x) => <option key={x}>{x}</option>)}</select></label>
          <label>Salaire de référence (annuel brut, €)<input name="salaireAnnuel" inputMode="decimal" defaultValue={p.salaireReference ? String(Math.round(Number(p.salaireReference) * 12)) : ""} /></label>
          <label>Manager de la position<select name="idManagerPoste" defaultValue={p.idManagerPoste ? String(p.idManagerPoste) : ""}><option value="">Aucun</option>{opt.map((c) => <option key={c.id} value={c.id}>{c.nom} {c.prenom} ({c.id})</option>)}</select></label>
        </FormulaireAction>
      </details>
      <section aria-labelledby="t-fiche">
        <h2 id="t-fiche">Fiche de poste</h2>
        {d.ficheDefaut && <p className="info">Modèle proposé automatiquement : complétez-le puis enregistrez.</p>}
        <FormulaireAction action={ficheAction} bouton="Enregistrer la fiche de poste" className="carte formulaire pleine-largeur">
          <input type="hidden" name="id" value={p.id} />
          <label><span className="sr-only">Fiche de poste</span><textarea name="fiche" rows={16} defaultValue={d.fiche} maxLength={8000} /></label>
        </FormulaireAction>
      </section>
      {d.contrats.length > 0 && <section aria-labelledby="t-ct"><h2 id="t-ct">Contrats d&apos;embauche</h2>
        <ul className="liste-simple">{d.contrats.map((c) => <li key={c.id}><div><Link href={`/entree/contrats/${c.id}`}>{c.prenom} {c.nom}</Link> · {c.typeContrat} au {fr(c.dateDebut)}</div><span className="badge">{STATUTS_CONTRAT[c.statut as StatutContrat]}</span></li>)}</ul></section>}
    </main>
  );
}
