import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessionCompte } from "@/lib/session";
import { FormulaireMotDePasse } from "./formulaire";

export const dynamic = "force-dynamic";

export default async function Compte() {
  const s = await getSessionCompte();
  if (!s) redirect("/login");
  const imposé = process.env.ENFORCE_PASSWORD_CHANGE === "true" && s.mdpAChanger;
  return (
    <main className="etroit">
      {!imposé && <p><Link href="/accueil">← Retour à l'accueil</Link></p>}
      <h1>Mon compte</h1>
      <p className="sous-titre">{s.prenom} {s.nom} · {s.email}</p>
      {imposé && <p className="erreur" role="alert">Votre mot de passe est le mot de passe initial : choisissez-en un nouveau pour continuer.</p>}
      <h2>Changer de mot de passe</h2>
      <FormulaireMotDePasse />
    </main>
  );
}
