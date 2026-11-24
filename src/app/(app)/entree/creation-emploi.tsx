"use client";
import { useEffect, useRef } from "react";
import { FormulaireEmploi, type ModeleEmploi } from "./formulaire-emploi";

/** Lot 69 : « Souhaitez-vous créer un nouveau code emploi ? » + bouton qui ouvre la création dans une fenêtre. */
export function CreationEmploi({ emplois, services, classes, ouvrir = false }: { emplois: ModeleEmploi[]; services: string[]; classes: string[]; ouvrir?: boolean }) {
  const d = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (ouvrir) d.current?.showModal(); }, [ouvrir]);
  return (
    <>
      <div className="carte appel-creation">
        <span className="appel-icone" aria-hidden="true">＋</span>
        <div><strong>Souhaitez-vous créer un nouveau code emploi ?</strong><p className="discret">À partir de rien ou en dupliquant un emploi existant, avec sa fiche (mission, activités, compétences, conditions).</p></div>
        <button type="button" className="bouton-plus grand" aria-label="Créer un nouveau code emploi" onClick={() => d.current?.showModal()}>+</button>
      </div>
      <dialog ref={d} className="popup popup-large" aria-labelledby="t-nouvel-emploi">
        <div className="popup-entete"><div><h2 id="t-nouvel-emploi">Nouveau code emploi</h2><p className="discret">Les champs marqués d&apos;un astérisque sont obligatoires.</p></div><button type="button" className="secondaire petit" onClick={() => d.current?.close()} aria-label="Fermer">✕</button></div>
        <FormulaireEmploi emplois={emplois} services={services} classes={classes} />
      </dialog>
    </>
  );
}
