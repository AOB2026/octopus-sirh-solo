import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessionCompte } from "@/lib/session";
import { FormulaireMotDePasse } from "./formulaire";
import { getDb } from "@/db";
import { lirePreferences } from "@/lib/preferences";
import { ParametresPerso } from "@/components/parametres-perso";
import { TraducteurPages } from "@/components/traducteur-pages";

export const dynamic = "force-dynamic";

export default async function Compte() {
  const s = await getSessionCompte();
  if (!s) redirect("/login");
  const imposé = process.env.ENFORCE_PASSWORD_CHANGE === "true" && s.mdpAChanger;
  const prefs = await lirePreferences(await getDb(), s.idUtilisateur);
  return (
    <main className="etroit">
      {!imposé && <p><Link href="/accueil">← Retour à l'accueil</Link></p>}
      <h1>Paramètres et compte</h1>
      <p className="sous-titre">{s.prenom} {s.nom} · {s.email}</p>
      {imposé && <p className="erreur" role="alert">Votre mot de passe est le mot de passe initial : choisissez-en un nouveau pour continuer.</p>}
      {!imposé && <><h2>Mes paramètres</h2><ParametresPerso prefs={prefs} /></>}
      <h2>Changer de mot de passe</h2>
      <FormulaireMotDePasse />
      <TraducteurPages langue={prefs.langue} />
    </main>
  );
}
