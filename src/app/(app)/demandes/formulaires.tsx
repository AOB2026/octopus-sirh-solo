"use client";
import { useActionState, useState } from "react";
import { useSoumission } from "@/components/soumission";
import { annulerDemande, deposerDemande, traiterDemande, type Etat } from "./actions";
import { TYPES_DEMANDE, type TypeDemande } from "@/lib/demandes-admin";

const vide: Etat = {};
const Message = ({ e }: { e: Etat }) => <>{e.erreur && <p className="erreur" role="alert">{e.erreur}</p>}{e.ok && <p className="succes" role="status">{e.ok}</p>}</>;

export function FormulaireDemande() {
  const [e, action, enCours] = useActionState<Etat, FormData>(deposerDemande, vide);
  const { ref, surEnvoi } = useSoumission(action, e, true);
  const [type, setType] = useState<TypeDemande>("attestation_travail");
  return (
    <form ref={ref} onSubmit={surEnvoi} className="formulaire large carte">
      <label>Que souhaitez-vous demander ?
        <select name="type" value={type} onChange={(ev) => setType(ev.target.value as TypeDemande)}>
          {(Object.keys(TYPES_DEMANDE) as TypeDemande[]).map((k) => <option key={k} value={k}>{TYPES_DEMANDE[k].libelle}</option>)}
        </select>
      </label>
      <p className="sous-titre">{TYPES_DEMANDE[type].aide}</p>
      <label>{type === "autre" ? "Votre demande" : "Précision (facultatif)"}
        <textarea name="commentaire" rows={3} maxLength={500} required={type === "autre"} />
      </label>
      <Message e={e} />
      <div className="boutons"><button type="submit" disabled={enCours}>Envoyer la demande</button></div>
    </form>
  );
}

export function BoutonAnnuler({ id }: { id: number }) {
  const [e, action, enCours] = useActionState<Etat, FormData>(annulerDemande, vide);
  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <button type="submit" className="secondaire petit" disabled={enCours}>Annuler</button>
      {e.erreur && <span className="erreur" role="alert"> {e.erreur}</span>}
    </form>
  );
}

export function TraitementDemande({ id, auto }: { id: number; auto: boolean }) {
  const [e, action, enCours] = useActionState<Etat, FormData>(traiterDemande, vide);
  const { ref, surEnvoi } = useSoumission(action, e, false);
  return (
    <form ref={ref} onSubmit={surEnvoi} className="formulaire">
      <input type="hidden" name="id" value={id} />
      <label>{auto ? "Message ou motif de refus (facultatif pour accepter)" : "Réponse ou motif de refus"}<input name="reponse" maxLength={500} /></label>
      <Message e={e} />
      <div className="boutons">
        <button type="submit" name="decision" value="traitee" disabled={enCours}>{auto ? "Générer l'attestation" : "Répondre"}</button>
        <button type="submit" name="decision" value="refusee" className="secondaire" disabled={enCours}>Refuser</button>
      </div>
    </form>
  );
}
