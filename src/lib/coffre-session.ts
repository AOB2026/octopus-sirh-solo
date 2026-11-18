import "server-only";
import { cookies } from "next/headers";
import { signerJeton, lireJeton } from "./password";

/** Session du coffre-fort : cookie distinct de celui du SIRH, limité au chemin /coffre, 30 minutes. */
const COOKIE = "octopus_coffre", DUREE = 30 * 60 * 1000;
const secret = () => `${process.env.SESSION_SECRET ?? "secret-de-developpement-uniquement"}::coffre`;
export async function ouvrirSessionCoffre(idCompte: number) {
  (await cookies()).set(COOKIE, signerJeton({ uid: idCompte, exp: Date.now() + DUREE }, secret()), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/coffre", maxAge: DUREE / 1000 });
}
export async function fermerSessionCoffre() { (await cookies()).set(COOKIE, "", { path: "/coffre", maxAge: 0 }); }
export async function sessionCoffre(): Promise<number | null> {
  const j = (await cookies()).get(COOKIE)?.value;
  return j ? lireJeton(j, secret())?.uid ?? null : null;
}
