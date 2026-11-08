import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { FormulaireConnexion } from "./formulaire";

export const dynamic = "force-dynamic";

export default async function Login() {
  if (await getSession()) redirect("/accueil");
  return (
    <main className="etroit">
      <h1>Connexion à Octopus</h1>
      <p className="sous-titre">Utilisez votre adresse e-mail professionnelle.</p>
      <FormulaireConnexion />
    </main>
  );
}
