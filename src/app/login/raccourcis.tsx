"use client";
import { useActionState } from "react";
import { connexionDemo, type EtatConnexion } from "../actions";

/** Raccourcis de démonstration (lot 43) : connexion en un clic sur un compte fictif, sans afficher de mot de passe. */
export function RaccourcisDemo() {
  const [etat, action, enCours] = useActionState<EtatConnexion, FormData>(connexionDemo, {});
  const profils: [string, string, string][] = [["rh", "Administrateur RH", "Maxime Durand"], ["manager", "Manager", "Adrien François"], ["salarie", "Salarié", "Jean Noël"]];
  return (
    <section className="raccourcis-demo" aria-labelledby="t-demo">
      <h2 id="t-demo">Démonstration : connexion rapide</h2>
      <div className="raccourcis-liste">
        {profils.map(([p, role, nom]) => (
          <form key={p} action={action}><input type="hidden" name="profil" value={p} />
            <button type="submit" className="secondaire" disabled={enCours}><strong>{role}</strong><small>{nom}</small></button></form>
        ))}
      </div>
      {etat.erreur && <p className="erreur" role="alert">{etat.erreur}</p>}
      <p className="sous-titre">Comptes fictifs de démonstration, données fictives.</p>
    </section>
  );
}
