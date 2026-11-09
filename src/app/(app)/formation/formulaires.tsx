"use client";
import { useActionState, useState } from "react";
import { useSoumission } from "@/components/soumission";
import { ajouterFormation, majFormation, ajouterSession, inscrire, decider, annuler, ajouterHabilitation, activerHabilitation, saisirObtention, type Etat } from "./actions";

const vide: Etat = {};
function Message({ e }: { e: Etat }) {
  return <>{e.erreur && <p className="erreur" role="alert">{e.erreur}</p>}{e.ok && <p className="succes" role="status">{e.ok}</p>}</>;
}

export type FormationInitiale = { id?: number; intitule: string; objectifs: string; dureeHeures: string; coutUnitaire: string; organisme: string; typeFormation: string; domaine: string; statut: string };

export function FormulaireFormation({ initial, domaines }: { initial?: FormationInitiale; domaines: string[] }) {
  const [e, action, enCours] = useActionState<Etat, FormData>(initial?.id ? majFormation : ajouterFormation, vide);
  const { ref, surEnvoi } = useSoumission(action, e, false);
  return (
    <form ref={ref} onSubmit={surEnvoi} className="formulaire large carte">
      {initial?.id && <input type="hidden" name="id" value={initial.id} />}
      <label>Intitulé<input name="intitule" defaultValue={initial?.intitule} required minLength={3} /></label>
      <label>Objectifs pédagogiques<textarea name="objectifs" defaultValue={initial?.objectifs} rows={3} /></label>
      <div className="trois-colonnes">
        <label>Durée (heures)<input name="dureeHeures" inputMode="decimal" defaultValue={initial?.dureeHeures} required /></label>
        <label>Coût unitaire (€)<input name="coutUnitaire" inputMode="decimal" defaultValue={initial?.coutUnitaire ?? "0"} /></label>
        <label>Organisme<input name="organisme" defaultValue={initial?.organisme} required /></label>
      </div>
      <div className="trois-colonnes">
        <label>Type<select name="typeFormation" defaultValue={initial?.typeFormation ?? "présentiel"}><option>présentiel</option><option>distanciel</option><option>mixte</option></select></label>
        <label>Domaine<select name="domaine" defaultValue={initial?.domaine ?? domaines[0]}>{domaines.map((d) => <option key={d}>{d}</option>)}</select></label>
        <label>Statut<select name="statut" defaultValue={initial?.statut ?? "Planifiée"}><option>Planifiée</option><option>En cours</option><option>Terminée</option><option>Annulée</option></select></label>
      </div>
      <label>Autre domaine (facultatif)<input name="domaineLibre" placeholder="Remplace le domaine choisi ci-dessus" /></label>
      <Message e={e} />
      <div className="boutons"><button type="submit" disabled={enCours}>{initial?.id ? "Enregistrer" : "Créer la formation"}</button></div>
    </form>
  );
}

export function FormulaireSession({ idFormation }: { idFormation: number }) {
  const [e, action, enCours] = useActionState<Etat, FormData>(ajouterSession, vide);
  const { ref, surEnvoi } = useSoumission(action, e, false);
  return (
    <form ref={ref} onSubmit={surEnvoi} className="formulaire large carte">
      <input type="hidden" name="idFormation" value={idFormation} />
      <div className="trois-colonnes">
        <label>Début<input type="date" name="dateDebut" required /></label>
        <label>Fin<input type="date" name="dateFin" required /></label>
        <label>Places<input name="places" type="number" min={1} max={500} defaultValue={12} required /></label>
      </div>
      <label>Lieu ou lien de connexion<input name="lieu" placeholder="Siège, salle de formation…" /></label>
      <Message e={e} />
      <div className="boutons"><button type="submit" disabled={enCours}>Ajouter la session</button></div>
    </form>
  );
}

/** Collaborateur : un bouton. Manager ou RH : choix de la personne à inscrire. */
export function Inscription({ idSession, cibles, complet }: { idSession: number; cibles?: { id: number; libelle: string }[]; complet: boolean }) {
  const [e, action, enCours] = useActionState<Etat, FormData>(inscrire, vide);
  return (
    <form action={action} style={{ display: "grid", gap: 6 }}>
      <input type="hidden" name="idSession" value={idSession} />
      {cibles && cibles.length > 0 && <select name="idCollaborateur" aria-label="Personne à inscrire" style={{ minHeight: 34, padding: "4px 8px" }}>{cibles.map((c) => <option key={c.id} value={c.id}>{c.libelle}</option>)}</select>}
      <button type="submit" className="petit" disabled={enCours || complet} title={complet ? "Session complète" : undefined}>{complet ? "Complet" : cibles && cibles.length > 0 ? "Inscrire" : "Demander l'inscription"}</button>
      <Message e={e} />
    </form>
  );
}

export function DecisionInscription({ id, etape }: { id: number; etape: "manager" | "rh" }) {
  const [e, action, enCours] = useActionState<Etat, FormData>(decider, vide);
  return (
    <form className="decision" action={action}>
      <input type="hidden" name="id" value={id} /><input type="hidden" name="etape" value={etape} />
      <input name="motif" placeholder="Motif (obligatoire pour refuser)" aria-label="Motif du refus" />
      <div className="boutons">
        <button name="decision" value="valider" type="submit" className="petit" disabled={enCours}>{etape === "rh" ? "Confirmer" : "Valider"}</button>
        <button name="decision" value="refuser" type="submit" className="secondaire petit" disabled={enCours}>Refuser</button>
      </div>
      <Message e={e} />
    </form>
  );
}

export function AnnulerInscription({ id }: { id: number }) {
  const [ouvert, setOuvert] = useState(false);
  const [e, action, enCours] = useActionState<Etat, FormData>(annuler, vide);
  if (!ouvert) return <button type="button" className="secondaire petit" onClick={() => setOuvert(true)}>Annuler</button>;
  return (
    <form className="decision" action={action}>
      <input type="hidden" name="id" value={id} />
      <input name="motif" placeholder="Motif de l'annulation" aria-label="Motif de l'annulation" required minLength={3} />
      <div className="boutons"><button type="submit" className="danger petit" disabled={enCours}>Confirmer l'annulation</button><button type="button" className="secondaire petit" onClick={() => setOuvert(false)}>Retour</button></div>
      <Message e={e} />
    </form>
  );
}

export function FormulaireHabilitation() {
  const [e, action, enCours] = useActionState<Etat, FormData>(ajouterHabilitation, vide);
  const { ref, surEnvoi } = useSoumission(action, e, false);
  return (
    <form ref={ref} onSubmit={surEnvoi} className="formulaire large carte">
      <div className="deux-colonnes">
        <label>Nom de l'habilitation<input name="nom" required placeholder="Ex. SST, CACES R489, habilitation électrique" /></label>
        <label>Validité (mois)<input name="duree" type="number" min={1} max={240} required defaultValue={24} /></label>
      </div>
      <div className="deux-colonnes">
        <label>Services concernés (codes, séparés par des virgules)<input name="services" placeholder="LOG, VENTES — vide = tous" /></label>
        <label>Postes concernés (mots-clés)<input name="postes" placeholder="cariste, électricien — vide = tous" /></label>
      </div>
      <p className="estimation">Sans critère, tout le monde est concerné. Avec un service ou un poste, la personne est concernée dès que l'un des critères correspond.</p>
      <Message e={e} />
      <div className="boutons"><button type="submit" disabled={enCours}>Ajouter l'habilitation</button></div>
    </form>
  );
}

export function BasculeHabilitation({ id, actif }: { id: number; actif: boolean }) {
  const [e, action] = useActionState<Etat, FormData>(activerHabilitation, vide);
  return (<form action={action}><input type="hidden" name="id" value={id} /><input type="hidden" name="actif" value={actif ? "0" : "1"} /><button type="submit" className="secondaire petit">{actif ? "Désactiver" : "Réactiver"}</button><Message e={e} /></form>);
}

export function Obtention({ idHabilitation, idCollaborateur, libelle }: { idHabilitation: number; idCollaborateur: number; libelle: string }) {
  const [e, action, enCours] = useActionState<Etat, FormData>(saisirObtention, vide);
  return (
    <form action={action} style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
      <input type="hidden" name="idHabilitation" value={idHabilitation} /><input type="hidden" name="idCollaborateur" value={idCollaborateur} />
      <input type="date" name="date" required aria-label={`Date d'obtention — ${libelle}`} style={{ minHeight: 34, padding: "4px 8px", width: 150 }} />
      <button type="submit" className="secondaire petit" disabled={enCours}>Enregistrer</button>
      {e.erreur && <span className="erreur" role="alert" style={{ margin: 0 }}>{e.erreur}</span>}
      {e.ok && <span className="succes" role="status">{e.ok}</span>}
    </form>
  );
}
