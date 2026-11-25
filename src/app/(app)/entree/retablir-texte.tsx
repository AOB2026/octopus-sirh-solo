"use client";
import { useRef } from "react";

/** Lot 72 : rétablir le texte automatique demande une confirmation ; la version rédigée reste récupérable. */
export function RetablirTexte({ id, action, annuler, peutRetablir, peutAnnuler }: { id: number; action: (f: FormData) => Promise<void>; annuler: (f: FormData) => Promise<void>; peutRetablir: boolean; peutAnnuler: boolean }) {
  const d = useRef<HTMLDialogElement>(null);
  return (
    <div className="actions-retablir">
      {peutRetablir && <button type="button" className="secondaire" onClick={() => d.current?.showModal()}>Rétablir le texte automatique</button>}
      {peutAnnuler && <form action={annuler} className="en-ligne"><input type="hidden" name="id" value={id} /><button type="submit" className="secondaire">Annuler le rétablissement (revenir à ma version)</button></form>}
      <dialog ref={d} className="popup" aria-labelledby={`t-retablir-${id}`}>
        <div className="popup-entete"><h2 id={`t-retablir-${id}`}>Rétablir le texte automatique ?</h2><button type="button" className="secondaire petit" aria-label="Fermer" onClick={() => d.current?.close()}>✕</button></div>
        <p>Le préambule et les articles rédigés à la main seront remplacés par le texte généré à partir des informations du contrat.</p>
        <p>Les <strong>clauses ajoutées sont conservées</strong>, et vous pourrez revenir à votre version juste après avec « Annuler le rétablissement ».</p>
        <form action={action} className="boutons" onSubmit={() => d.current?.close()}>
          <input type="hidden" name="id" value={id} />
          <button type="submit">Rétablir le texte automatique</button>
          <button type="button" className="secondaire" onClick={() => d.current?.close()}>Garder mes modifications</button>
        </form>
      </dialog>
    </div>
  );
}
