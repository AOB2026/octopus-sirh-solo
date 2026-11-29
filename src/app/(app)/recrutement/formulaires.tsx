"use client";
import { useActionState, useState } from "react";
import { useSoumission } from "@/components/soumission";
import { ajouterOffre, majOffre, statutOffre, nouveauCandidat, majCandidat, deplacer, noter, planifier, clore, tache, type Etat } from "./actions";
import { SOURCES, TYPES_CONTRAT } from "@/lib/recrutement";

const vide: Etat = {};
function Message({ e }: { e: Etat }) {
  return <>{e.erreur && <p className="erreur" role="alert">{e.erreur}</p>}{e.ok && <p className="succes" role="status">{e.ok}</p>}</>;
}

export type OffreInitiale = { id?: number; intitule: string; codeService: string; idManager: string; typeContrat: string; nbPostes: string; description: string; competences: string; idPoste?: string; localisation?: string; salaireMin?: string; salaireMax?: string };
export type Option = { valeur: string; libelle: string };

export function FormulaireOffre({ initial, services, managers, positions = [] }: { initial?: OffreInitiale; services: Option[]; managers: Option[]; positions?: Option[] }) {
  const [e, action, enCours] = useActionState<Etat, FormData>(initial?.id ? majOffre : ajouterOffre, vide);
  const { ref, surEnvoi } = useSoumission(action, e, false);
  return (
    <form ref={ref} onSubmit={surEnvoi} className="formulaire large carte">
      {initial?.id && <input type="hidden" name="id" value={initial.id} />}
      <label>Intitulé du poste<input name="intitule" defaultValue={initial?.intitule} required minLength={3} /></label>
      <div className="trois-colonnes">
        <label>Service<select name="codeService" defaultValue={initial?.codeService}>{services.map((s) => <option key={s.valeur} value={s.valeur}>{s.libelle}</option>)}</select></label>
        <label>Manager responsable<select name="idManager" defaultValue={initial?.idManager ?? ""}><option value="">— à définir —</option>{managers.map((m) => <option key={m.valeur} value={m.valeur}>{m.libelle}</option>)}</select></label>
        <label>Contrat<select name="typeContrat" defaultValue={initial?.typeContrat ?? "CDI"}>{TYPES_CONTRAT.map((t) => <option key={t}>{t}</option>)}</select></label>
      </div>
      <label>Position à pourvoir (module Entrée)<select name="idPoste" defaultValue={initial?.idPoste ?? ""}><option value="">{initial?.id ? "— inchangée —" : "— relier automatiquement (ou créer la position) —"}</option>{positions.map((p) => <option key={p.valeur} value={p.valeur}>{p.libelle}</option>)}</select></label>
      <div className="trois-colonnes">
        <label>Localisation<input name="localisation" defaultValue={initial?.localisation} placeholder="Établissement, ville" /></label>
        <label>Salaire annuel brut minimum (€)<input name="salaireMin" inputMode="numeric" defaultValue={initial?.salaireMin} /></label>
        <label>Salaire annuel brut maximum (€)<input name="salaireMax" inputMode="numeric" defaultValue={initial?.salaireMax} /></label>
      </div>
      <label>Nombre de postes<input name="nbPostes" type="number" min={1} max={50} defaultValue={initial?.nbPostes ?? "1"} required style={{ maxWidth: 140 }} /></label>
      <label>Description du poste<textarea name="description" rows={initial?.description && initial.description.length > 300 ? 14 : 4} defaultValue={initial?.description} /></label>
      <label>Compétences attendues (séparées par « | »)<input name="competences" defaultValue={initial?.competences} placeholder="Gestion de la paie | Excel | Relation client" /></label>
      <Message e={e} />
      <div className="boutons"><button type="submit" disabled={enCours}>{initial?.id ? "Enregistrer" : "Créer l'offre (brouillon)"}</button></div>
    </form>
  );
}

export function StatutOffre({ id, vers, libelle, danger }: { id: number; vers: "Publiée" | "Annulée"; libelle: string; danger?: boolean }) {
  const [e, action, enCours] = useActionState<Etat, FormData>(statutOffre, vide);
  return (<form action={action} style={{ display: "inline-grid", gap: 6 }}><input type="hidden" name="id" value={id} /><input type="hidden" name="vers" value={vers} /><button type="submit" className={danger ? "danger" : ""} disabled={enCours}>{libelle}</button><Message e={e} /></form>);
}

export function FormulaireCandidat({ idOffre }: { idOffre: number }) {
  const [e, action, enCours] = useActionState<Etat, FormData>(nouveauCandidat, vide);
  const { ref, surEnvoi } = useSoumission(action, e, true);
  return (
    <form ref={ref} onSubmit={surEnvoi} className="formulaire large carte">
      <input type="hidden" name="idOffre" value={idOffre} />
      <div className="deux-colonnes"><label>Prénom<input name="prenom" required /></label><label>Nom<input name="nom" required /></label></div>
      <div className="trois-colonnes">
        <label>E-mail<input name="email" type="email" /></label>
        <label>Téléphone<input name="telephone" inputMode="tel" /></label>
        <label>Source<select name="source" defaultValue="Site carrière">{SOURCES.map((s) => <option key={s}>{s}</option>)}</select></label>
      </div>
      <label>Lien vers le CV (https://…)<input name="cvUrl" type="url" placeholder="https://…" /></label>
      <label>Compétences du candidat (séparées par « | »)<input name="competences" placeholder="Excel | Paie | Relation client" /></label>
      <Message e={e} />
      <div className="boutons"><button type="submit" disabled={enCours}>Ajouter le candidat</button></div>
    </form>
  );
}

export function FormulaireFicheCandidat({ id, email, telephone, cvUrl, competences, source }: { id: number; email: string; telephone: string; cvUrl: string; competences: string; source: string }) {
  const [e, action, enCours] = useActionState<Etat, FormData>(majCandidat, vide);
  const { ref, surEnvoi } = useSoumission(action, e, false);
  return (
    <form ref={ref} onSubmit={surEnvoi} className="formulaire large">
      <input type="hidden" name="id" value={id} />
      <div className="trois-colonnes">
        <label>E-mail<input name="email" type="email" defaultValue={email} /></label>
        <label>Téléphone<input name="telephone" defaultValue={telephone} /></label>
        <label>Source<select name="source" defaultValue={source}>{[...new Set([...SOURCES, source])].map((s) => <option key={s}>{s}</option>)}</select></label>
      </div>
      <label>Lien vers le CV<input name="cvUrl" defaultValue={cvUrl} /></label>
      <label>Compétences (séparées par « | »)<input name="competences" defaultValue={competences} /></label>
      <Message e={e} />
      <div className="boutons"><button type="submit" className="secondaire" disabled={enCours}>Enregistrer la fiche</button></div>
    </form>
  );
}

/** Boutons d'avancement d'un dossier : étape suivante, ou refus avec motif. */
export function ActionsDossier({ id, suivante, libelleSuivante, rhSeul, estRH }: { id: number; suivante: string | null; libelleSuivante: string | null; rhSeul: boolean; estRH: boolean }) {
  const [refus, setRefus] = useState(false);
  const [e, action, enCours] = useActionState<Etat, FormData>(deplacer, vide);
  const integre = suivante === "integre";
  return (
    <form action={action} className="decision">
      <input type="hidden" name="id" value={id} />
      {integre && estRH && <label style={{ fontSize: 13 }}>Date d'arrivée<input type="date" name="dateIntegration" required /></label>}
      {refus && <input name="motif" placeholder="Motif du refus (obligatoire)" aria-label="Motif du refus" required minLength={3} />}
      <div className="boutons">
        {suivante && suivante !== "entretien_planifie" && (!rhSeul || estRH) && !refus && <button name="vers" value={suivante} type="submit" className="petit" disabled={enCours}>{libelleSuivante}</button>}
        {!refus ? <button type="button" className="secondaire petit" onClick={() => setRefus(true)}>Refuser</button> : (<>
          <button name="vers" value="refuse" type="submit" className="danger petit" disabled={enCours}>Confirmer le refus</button>
          <button type="button" className="secondaire petit" onClick={() => setRefus(false)}>Retour</button></>)}
      </div>
      {rhSeul && !estRH && <p className="estimation">Cette étape est réservée aux RH.</p>}
      <Message e={e} />
    </form>
  );
}

export function FormulaireNote({ id }: { id: number }) {
  const [e, action, enCours] = useActionState<Etat, FormData>(noter, vide);
  const { ref, surEnvoi } = useSoumission(action, e, true);
  return (
    <form ref={ref} onSubmit={surEnvoi} className="formulaire large">
      <input type="hidden" name="id" value={id} />
      <label>Nouvelle note d'évaluation<textarea name="texte" rows={3} required minLength={3} maxLength={2000} /></label>
      <Message e={e} />
      <div className="boutons"><button type="submit" className="secondaire" disabled={enCours}>Ajouter la note</button></div>
    </form>
  );
}

export function FormulaireEntretien({ id, interlocuteurs, defaut }: { id: number; interlocuteurs: Option[]; defaut: string }) {
  const [e, action, enCours] = useActionState<Etat, FormData>(planifier, vide);
  const { ref, surEnvoi } = useSoumission(action, e, false);
  return (
    <form ref={ref} onSubmit={surEnvoi} className="formulaire large carte">
      <input type="hidden" name="id" value={id} />
      <div className="trois-colonnes">
        <label>Date<input type="date" name="date" required /></label>
        <label>Heure<input type="time" name="heure" required defaultValue="10:00" /></label>
        <label>Interlocuteur<select name="idInterviewer" defaultValue={defaut}>{interlocuteurs.map((o) => <option key={o.valeur} value={o.valeur}>{o.libelle}</option>)}</select></label>
      </div>
      <label>Lieu ou lien visio<input name="lieu" placeholder="Salle de réunion, Teams…" /></label>
      <Message e={e} />
      <div className="boutons"><button type="submit" disabled={enCours}>Planifier l'entretien</button></div>
    </form>
  );
}

export function ClotureEntretien({ id }: { id: number }) {
  const [e, action, enCours] = useActionState<Etat, FormData>(clore, vide);
  return (
    <form action={action} className="decision"><input type="hidden" name="id" value={id} />
      <div className="boutons"><button name="statut" value="realise" type="submit" className="petit" disabled={enCours}>Réalisé</button><button name="statut" value="annule" type="submit" className="secondaire petit" disabled={enCours}>Annuler</button></div>
      <Message e={e} /></form>
  );
}

export function CaseTache({ id, fait, libelle }: { id: number; fait: boolean; libelle: string }) {
  const [, action, enCours] = useActionState<Etat, FormData>(tache, vide);
  return (
    <form action={action} style={{ display: "inline" }}>
      <input type="hidden" name="id" value={id} /><input type="hidden" name="fait" value={fait ? "0" : "1"} />
      <button type="submit" className="secondaire petit" disabled={enCours} aria-pressed={fait} aria-label={`${fait ? "Rouvrir" : "Terminer"} : ${libelle}`}>{fait ? "✓ Fait" : "À faire"}</button>
    </form>
  );
}
