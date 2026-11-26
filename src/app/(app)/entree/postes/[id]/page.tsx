import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/db";
import { exigerRole } from "@/lib/session";
import { detailPoste } from "@/lib/entree-db";
import { STATUTS_CONTRAT, STATUTS_POSTE, type StatutContrat } from "@/lib/entree";
import { FormulaireAction } from "@/components/formulaire-action";
import { ficheAction } from "../../actions";

export const dynamic = "force-dynamic";
const fr = (d: string | null) => (d ? d.split("-").reverse().join("/") : "—");

/** Détail d'une position (code position unique) : caractéristiques, fiche de poste, salariés rattachés, contrats. */
export default async function Poste({ params }: { params: Promise<{ id: string }> }) {
  await exigerRole("RH_ADMIN");
  const id = Number((await params).id);
  const d = Number.isInteger(id) ? await detailPoste(await getDb(), id) : null;
  if (!d) notFound();
  const p = d.poste;
  const { eq } = await import("drizzle-orm"), { offres } = await import("@/db/schema");
  const liees = await (await getDb()).select({ id: offres.id, intitule: offres.intitule, statut: offres.statut }).from(offres).where(eq(offres.idPoste, p.id));
  return (
    <main>
      <p><Link href="/entree?vue=positions">← Codes Positions</Link></p>
      <h1>{p.code} · {p.intitule}</h1>
      <p className="sous-titre"><span className="badge">{STATUTS_POSTE[p.statut as keyof typeof STATUTS_POSTE]}</span> · Position · {p.codeService} · {p.bu} · {p.etablissement}</p>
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
