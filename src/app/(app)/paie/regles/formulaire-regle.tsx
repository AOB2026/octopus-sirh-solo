import { FormulaireAction } from "@/components/formulaire-action";
import { enregistrerRegleAction } from "../../paie-pilotage-actions";
import { CATEGORIES, ORIGINES, type Regle } from "@/lib/regles-paie";

/** Formulaire de saisie d'une règle (création, correction d'un brouillon ou nouvelle version d'une règle validée). */
export function FormulaireRegle({ r, idPrecedente, bouton }: { r?: Regle; idPrecedente?: number; bouton: string }) {
  return (
    <FormulaireAction action={enregistrerRegleAction} bouton={bouton}>
      {idPrecedente !== undefined && <input type="hidden" name="idPrecedente" value={idPrecedente} />}
      <div className="deux-colonnes">
        <label>Code<input name="code" required maxLength={40} defaultValue={r?.code ?? "MIN_CONV"} aria-describedby="aide-code" /></label>
        <label>Nom<input name="nom" required maxLength={120} defaultValue={r?.nom} /></label>
        <label>Catégorie<select name="categorie" defaultValue={r?.categorie ?? "minimum_salaire"}>{Object.entries(CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label>Origine juridique<select name="origine" defaultValue={r?.origine ?? "idcc"}>{Object.entries(ORIGINES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label>Référence (article, avenant, accord)<input name="reference" required maxLength={200} defaultValue={r?.reference} /></label>
        <label>Lien vers la source (https)<input name="url" type="url" maxLength={300} defaultValue={r?.url} /></label>
        <label>Date de publication<input name="datePublication" type="date" defaultValue={r?.datePublication ?? ""} /></label>
        <label>Date d'effet<input name="dateEffet" type="date" required defaultValue={r?.dateEffet ?? ""} /></label>
        <label>Date de fin (facultative)<input name="dateFin" type="date" defaultValue={r?.dateFin ?? ""} /></label>
        <label>Population (classification ou * pour tous)<input name="population" maxLength={60} defaultValue={r?.population ?? "*"} /></label>
        <label>Valeur<input name="valeur" inputMode="decimal" defaultValue={r?.valeur === null || r?.valeur === undefined ? "" : String(r.valeur).replace(".", ",")} /></label>
        <label>Unité<input name="unite" maxLength={20} defaultValue={r?.unite ?? "EUR/mois"} /></label>
        <label>Priorité (la plus haute l'emporte en cas de concurrence)<input name="priorite" inputMode="numeric" defaultValue={r?.priorite ?? 0} /></label>
      </div>
      <p id="aide-code" className="sous-titre">Codes utilisés par le calcul : MIN_CONV (minimum conventionnel mensuel temps plein), MIN_ENT (minimum d'entreprise). Les autres codes documentent le paramétrage.</p>
      <label>Conditions d'application<textarea name="conditions" rows={2} maxLength={1000} defaultValue={r?.conditions} /></label>
      <label>Description<textarea name="description" rows={2} maxLength={2000} defaultValue={r?.description} /></label>
      <label className="case"><input type="checkbox" name="fictive" defaultChecked={r?.fictive ?? false} /> Valeur fictive (démonstration) : jamais bloquante, signalée comme « à valider »</label>
    </FormulaireAction>
  );
}
