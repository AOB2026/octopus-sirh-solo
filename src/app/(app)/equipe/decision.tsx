"use client";
import { useActionState, useState } from "react";
import { decider, type Etat } from "../gta-actions";

export function Decision({ id }: { id: number }) {
  const [etat, action, enCours] = useActionState<Etat, FormData>(decider, {});
  const [refus, setRefus] = useState(false);
  return (
    <form action={action} className="decision">
      <input type="hidden" name="id" value={id} />
      {refus && <input name="motif" placeholder="Motif du refus (obligatoire)" required minLength={3} maxLength={300} aria-label="Motif du refus" />}
      <div className="boutons">
        {!refus ? (
          <>
            <button type="submit" name="decision" value="validee" disabled={enCours}>Valider</button>
            <button type="button" className="secondaire" onClick={() => setRefus(true)}>Refuser</button>
          </>
        ) : (
          <>
            <button type="submit" name="decision" value="refusee" disabled={enCours}>Confirmer le refus</button>
            <button type="button" className="secondaire" onClick={() => setRefus(false)}>Retour</button>
          </>
        )}
      </div>
      {etat.erreur && <p className="erreur" role="alert">{etat.erreur}</p>}
    </form>
  );
}
