import { getDb } from "@/db";
import { compteParInvitation } from "@/lib/coffre-db";
import { ActivationCoffre } from "../../formulaires";

export const dynamic = "force-dynamic";
export default async function Activer({ params }: { params: Promise<{ jeton: string }> }) {
  const { jeton } = await params;
  const c = await compteParInvitation(await getDb(), jeton);
  return (
    <main className="etroit">
      <h1>Activer votre coffre-fort</h1>
      {!c ? <p className="erreur" role="alert">Lien invalide ou expiré : relancez l&apos;activation depuis le portail RH.</p> : <>
        <p className="sous-titre">Identifiant : {c.email}</p>
        <ActivationCoffre jeton={jeton} email={c.email} />
      </>}
    </main>
  );
}
