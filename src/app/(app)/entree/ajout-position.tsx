"use client";
import { useRef } from "react";
import { FormulaireAction } from "@/components/formulaire-action";
import { SelectRecherche } from "@/components/select-recherche";
import { TYPES_CONTRAT } from "@/lib/entree";
import { creerPositionAction } from "./actions";

type Opt = { valeur: string; libelle: string };
type Emploi = { id: number; code: string; intitule: string; service: string; classification: string; typeContrat: string; grille: string; salaireDefaut: number };

/** Bouton « + » d'une ligne de code emploi : pop-up pour vérifier ou compléter les informations clés de la position et, au besoin, choisir le salarié. */
export function AjoutPosition({ emploi, etablissements, managers, salaries, managerDefaut }: { emploi: Emploi; etablissements: readonly string[]; managers: Opt[]; salaries: Opt[]; managerDefaut?: string }) {
  const d = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" className="bouton-plus" aria-label={`Ajouter une position à l'emploi ${emploi.code}`} title="Ajouter une position" onClick={() => d.current?.showModal()}>+</button>
      <dialog ref={d} className="popup" aria-labelledby={`pos-${emploi.id}`}>
        <div className="popup-entete"><h2 id={`pos-${emploi.id}`}>Nouvelle position <small>{emploi.code}</small></h2><button type="button" className="secondaire petit" onClick={() => d.current?.close()} aria-label="Fermer">✕</button></div>
        <dl className="reprise-poste" aria-label="Informations de l'emploi">
          <div><dt>Emploi</dt><dd>{emploi.intitule}</dd></div><div><dt>Service</dt><dd>{emploi.service}</dd></div><div><dt>Classification</dt><dd>{emploi.classification}</dd></div><div><dt>Grille</dt><dd>{emploi.grille}</dd></div>
        </dl>
        <FormulaireAction action={creerPositionAction} bouton="Créer la position" vider className="formulaire pleine-largeur">
          <input type="hidden" name="idEmploi" value={emploi.id} />
          <div className="deux-colonnes">
            <label>Établissement<select name="etablissement">{etablissements.map((x) => <option key={x}>{x}</option>)}</select></label>
            <label>Type de contrat<select name="typeContrat" defaultValue={emploi.typeContrat}>{TYPES_CONTRAT.map((t) => <option key={t}>{t}</option>)}</select></label>
            <label>Salaire de référence (€, annuel brut)<input name="salaireReference" inputMode="decimal" defaultValue={emploi.salaireDefaut} /></label>
            <label>Code position (vide = automatique)<input name="code" placeholder={`ex. ${emploi.service}-120`} /></label>
            <SelectRecherche nom="idManagerPoste" libelle="Manager de la position" options={managers} defaut={managerDefaut ?? ""} />
            <SelectRecherche nom="idTitulaire" libelle="Salarié (vide = position à pourvoir)" options={salaries} vide="Aucun : position à pourvoir" />
          </div>
        </FormulaireAction>
      </dialog>
    </>
  );
}
