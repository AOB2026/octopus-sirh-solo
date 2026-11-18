import Link from "next/link";
import { notFound } from "next/navigation";
import { exigerRole } from "@/lib/session";
import { getDb } from "@/db";
import { historiqueRegle } from "@/lib/regles-paie-db";
import { CATEGORIES, ORIGINES, STATUTS } from "@/lib/regles-paie";
import { FormulaireAction } from "@/components/formulaire-action";
import { statutRegleAction } from "../../../paie-pilotage-actions";
import { FormulaireRegle } from "../formulaire-regle";

export const dynamic = "force-dynamic";
const fr = (d: string | null) => (d ? d.split("-").reverse().join("/") : "");
const frH = (d: Date | null) => (d ? d.toLocaleString("fr-FR", { timeZone: "Europe/Paris", dateStyle: "short", timeStyle: "short" }) : "");

function Action({ id, action, bouton, commentaire }: { id: number; action: string; bouton: string; commentaire?: string }) {
  return (
    <FormulaireAction action={statutRegleAction} bouton={bouton} className="carte formulaire compact" secondaire={action !== "valider" && action !== "soumettre"}>
      <input type="hidden" name="id" value={id} /><input type="hidden" name="action" value={action} />
      {commentaire && <label>{commentaire}<input name="commentaire" maxLength={500} /></label>}
    </FormulaireAction>
  );
}

export default async function Regle({ params }: { params: Promise<{ id: string }> }) {
  const s = await exigerRole("RH_ADMIN");
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const h = await historiqueRegle(await getDb(), { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }, id);
  if (!h.length) notFound();
  const r = h[0], auteur = r.idAuteur === s.idUtilisateur;
  return (
    <main>
      <p><Link href="/paie/regles">← Référentiel des règles</Link></p>
      <h1>{r.nom} <span className="badge gris">version {r.version}</span></h1>
      <p><span className="badge">{STATUTS[r.statut]}</span> {r.fictive && <span className="badge orange">Valeur fictive de démonstration : à valider par un expert</span>}</p>
      <dl className="fiche">
        <div><dt>Code</dt><dd><code>{r.code}</code></dd></div>
        <div><dt>Catégorie</dt><dd>{CATEGORIES[r.categorie]}</dd></div>
        <div><dt>Origine juridique</dt><dd>{ORIGINES[r.origine]}</dd></div>
        <div><dt>Source</dt><dd>{r.reference}{r.url && <> · <a href={r.url} rel="noopener noreferrer" target="_blank">consulter la source</a></>}</dd></div>
        <div><dt>Publication / effet / fin</dt><dd>{fr(r.datePublication) || "—"} / {fr(r.dateEffet)} / {fr(r.dateFin) || "sans fin"}</dd></div>
        <div><dt>Population</dt><dd>{r.population === "*" ? "Tous les salariés" : r.population}</dd></div>
        <div><dt>Valeur</dt><dd>{r.valeur === null ? "—" : `${r.valeur.toLocaleString("fr-FR")} ${r.unite}`}</dd></div>
        <div><dt>Priorité</dt><dd>{r.priorite}</dd></div>
        {r.conditions && <div><dt>Conditions</dt><dd>{r.conditions}</dd></div>}
        {r.description && <div><dt>Description</dt><dd>{r.description}</dd></div>}
        <div><dt>Auteur</dt><dd>{r.auteur ?? "Initialisation"} · {frH(r.creeLe)}</dd></div>
        <div><dt>Validation</dt><dd>{r.valideur ?? (r.valideLe ? "Initialisation" : "—")} {frH(r.valideLe)}{r.commentaireValidation ? ` · ${r.commentaireValidation}` : ""}</dd></div>
      </dl>
      <h2>Actions</h2>
      <div className="actions-ligne">
        {r.statut === "brouillon" && <Action id={r.id} action="soumettre" bouton="Soumettre à validation" />}
        {r.statut === "a_valider" && (auteur
          ? <p className="sous-titre">Vous êtes l'auteur de cette règle : un autre membre des RH doit la valider (séparation des fonctions).</p>
          : <><Action id={r.id} action="valider" bouton="Valider" commentaire="Commentaire (facultatif)" /><Action id={r.id} action="rejeter" bouton="Rejeter" commentaire="Motif du rejet (obligatoire)" /></>)}
        {r.statut === "valide" && <><Action id={r.id} action="suspendre" bouton="Suspendre" commentaire="Motif (obligatoire)" /><Action id={r.id} action="expirer" bouton="Déclarer expirée" /></>}
        {r.statut === "suspendu" && <><Action id={r.id} action="reactiver" bouton="Réactiver" /><Action id={r.id} action="expirer" bouton="Déclarer expirée" /></>}
      </div>
      {r.statut !== "expire" && <>
        <h2>{r.statut === "brouillon" ? "Corriger le brouillon" : "Créer une nouvelle version"}</h2>
        {r.statut !== "brouillon" && <p className="sous-titre">La version actuelle reste en vigueur jusqu'à la validation de la nouvelle, qui y mettra fin la veille de sa date d'effet.</p>}
        <FormulaireRegle r={r} idPrecedente={r.id} bouton={r.statut === "brouillon" ? "Enregistrer le brouillon" : "Créer la version " + (r.version + 1)} />
      </>}
      {h.length > 1 && <>
        <h2>Historique des versions</h2>
        <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Historique (défilement horizontal possible)">
          <table>
            <thead><tr><th>Version</th><th>Valeur</th><th>Effet</th><th>Statut</th><th>Auteur</th><th>Validée par</th></tr></thead>
            <tbody>{h.map((x) => <tr key={x.id}><td>{x.version}</td><td>{x.valeur === null ? "" : `${x.valeur.toLocaleString("fr-FR")} ${x.unite}`}</td><td>{fr(x.dateEffet)}{x.dateFin ? ` → ${fr(x.dateFin)}` : ""}</td><td>{STATUTS[x.statut]}</td><td>{x.auteur ?? "Initialisation"}</td><td>{x.valideur ?? ""} {frH(x.valideLe)}</td></tr>)}</tbody>
          </table>
        </div>
      </>}
    </main>
  );
}
