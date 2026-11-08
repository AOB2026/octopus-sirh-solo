"use client";
import { useActionState, useState, useTransition } from "react";
import { enregistrerLigne, importerGta, valider } from "../../paie-actions";
import type { Etat } from "../../gta-actions";
import type { VariablesMois } from "@/lib/paie";

export function LigneVariables({ idPeriode, id, nom, v }: { idPeriode: number; id: number; nom: string; v: VariablesMois }) {
  // Envoi sans « action » de formulaire : React 19 réinitialiserait sinon les champs après l'enregistrement et effacerait la saisie à l'écran.
  const [etat, setEtat] = useState<Etat>({});
  const [enCours, demarrer] = useTransition();
  const f = `ligne-${id}`;
  const envoyer = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    demarrer(async () => setEtat(await enregistrerLigne({}, fd)));
  };
  const n = (x: number) => (x === 0 ? "" : String(x).replace(".", ","));
  return (
    <tr>
      <td>{nom}</td>
      <td><input form={f} name="hsNombre" inputMode="decimal" defaultValue={n(v.hsNombre)} aria-label={`Heures supplémentaires de ${nom}`} size={5} /></td>
      <td><input form={f} name="hsMajoration" inputMode="decimal" defaultValue={String(v.hsMajoration).replace(".", ",")} aria-label={`Majoration de ${nom}`} size={4} /></td>
      <td><input form={f} name="primeMontant" inputMode="decimal" defaultValue={n(v.primeMontant)} aria-label={`Prime de ${nom}`} size={7} /></td>
      <td><input form={f} name="primeLibelle" defaultValue={v.primeLibelle} maxLength={80} aria-label={`Libellé de la prime de ${nom}`} /></td>
      <td><input form={f} name="absNonRemJours" inputMode="decimal" defaultValue={n(v.absNonRemJours)} aria-label={`Jours d'absence non rémunérée de ${nom}`} size={4} /></td>
      <td>
        <form id={f} onSubmit={envoyer}>
          <input type="hidden" name="idPeriode" value={idPeriode} /><input type="hidden" name="idCollaborateur" value={id} />
          <button type="submit" className="secondaire" disabled={enCours}>Enregistrer</button>
        </form>
        {etat.erreur && <span className="erreur" role="alert">{etat.erreur}</span>}
        {etat.ok && <span className="succes" role="status">{etat.ok}</span>}
      </td>
    </tr>
  );
}

export function ActionsPeriode({ idPeriode }: { idPeriode: number }) {
  const [e1, a1, p1] = useActionState<Etat, FormData>(importerGta, {});
  const [e2, a2, p2] = useActionState<Etat, FormData>(valider, {});
  const [confirmer, setConfirmer] = useState(false);
  return (
    <div className="grille">
      <form action={a1} className="carte formulaire">
        <h3>Absences non rémunérées</h3>
        <p className="sous-titre">Importe depuis la GTA les absences non rémunérées validées sur le mois. Remplace les jours saisis pour les personnes concernées.</p>
        <input type="hidden" name="idPeriode" value={idPeriode} />
        {e1.erreur && <p className="erreur" role="alert">{e1.erreur}</p>}
        {e1.ok && <p className="succes" role="status">{e1.ok} Rechargez la page pour voir les valeurs.</p>}
        <button type="submit" className="secondaire" disabled={p1}>Importer depuis la GTA</button>
      </form>
      <form action={a2} className="carte formulaire">
        <h3>Valider la période</h3>
        <p className="sous-titre">Calcule tous les bulletins et les archive dans les dossiers. Après validation, les variables ne sont plus modifiables.</p>
        <input type="hidden" name="idPeriode" value={idPeriode} />
        {e2.erreur && <p className="erreur" role="alert">{e2.erreur}</p>}
        {e2.ok && <p className="succes" role="status">{e2.ok}</p>}
        {!confirmer ? <button type="button" onClick={() => setConfirmer(true)}>Valider la période…</button> : (
          <div className="boutons"><button type="submit" disabled={p2}>Confirmer la validation</button><button type="button" className="secondaire" onClick={() => setConfirmer(false)}>Annuler</button></div>
        )}
      </form>
    </div>
  );
}
