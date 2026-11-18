import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";

export const dynamic = "force-dynamic";
/** La page d'accueil publique est la page de connexion (lot 43). */
export default async function Racine() {
  redirect((await getSession()) ? "/accueil" : "/login");
}
