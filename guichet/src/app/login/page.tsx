import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { sirhConfigure } from "@/lib/sirh";
import { Formulaire } from "@/components/formulaire";
import { connexion } from "../actions";

export const dynamic = "force-dynamic";

export default async function Login() {
  if (await getSession()) redirect("/");
  return (
    <main className="connexion">
      <h1>Guichet RH</h1>
      <p className="sous-titre">Vos demandes au service RH et les changements de cycle horaire. Connectez-vous avec vos identifiants habituels du SIRH Octopus : le Guichet ne conserve aucun mot de passe.</p>
      {!sirhConfigure() && <p className="erreur" role="alert">Le Guichet n'est pas encore relié au SIRH (adresse ou clé manquante).</p>}
      <Formulaire action={connexion} bouton="Se connecter" className="carte formulaire">
        <label>Adresse e-mail<input type="email" name="email" autoComplete="username" required /></label>
        <label>Mot de passe du SIRH<input type="password" name="motDePasse" autoComplete="current-password" required /></label>
      </Formulaire>
      <p className="sous-titre">Si le SIRH était en veille, la première connexion peut prendre jusqu'à une minute.</p>
    </main>
  );
}
