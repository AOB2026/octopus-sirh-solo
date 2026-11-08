import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { utilisateurs, collaborateurs } from "@/db/schema";
import { signerJeton, lireJeton } from "./password";

const COOKIE = "octopus_session";
const DUREE_MS = 8 * 60 * 60 * 1000;

function secret(): string {
  const s = process.env.SESSION_SECRET;
  if (s) return s;
  if (process.env.NODE_ENV === "production") throw new Error("SESSION_SECRET doit être défini en production.");
  return "secret-de-developpement-uniquement";
}

export type Role = "RH_ADMIN" | "MANAGER" | "COLLABORATEUR";
export type Session = {
  idUtilisateur: number;
  idCollaborateur: number | null;
  email: string;
  role: Role;
  prenom: string;
  nom: string;
  mdpAChanger: boolean;
};

export async function ouvrirSession(idUtilisateur: number) {
  const jeton = signerJeton({ uid: idUtilisateur, exp: Date.now() + DUREE_MS }, secret());
  (await cookies()).set(COOKIE, jeton, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: DUREE_MS / 1000,
  });
}

export async function fermerSession() {
  (await cookies()).delete(COOKIE);
}

/** Le rôle est relu en base à chaque requête : il ne vient jamais du cookie. */
const imposerChangement = () => process.env.ENFORCE_PASSWORD_CHANGE === "true";

/** Session sans contrôle du changement de mot de passe : réservée à la page /compte. */
export async function getSessionCompte(): Promise<Session | null> {
  const jeton = (await cookies()).get(COOKIE)?.value;
  if (!jeton) return null;
  const lu = lireJeton(jeton, secret());
  if (!lu) return null;
  const db = await getDb();
  const [u] = await db
    .select({
      id: utilisateurs.id, idCollaborateur: utilisateurs.idCollaborateur, email: utilisateurs.email,
      role: utilisateurs.role, actif: utilisateurs.actif, mdpAChanger: utilisateurs.mdpAChanger, prenom: collaborateurs.prenom, nom: collaborateurs.nom,
    })
    .from(utilisateurs)
    .leftJoin(collaborateurs, eq(utilisateurs.idCollaborateur, collaborateurs.idCollaborateur))
    .where(eq(utilisateurs.id, lu.uid));
  if (!u || !u.actif) return null;
  return { idUtilisateur: u.id, idCollaborateur: u.idCollaborateur, email: u.email, role: u.role as Role, prenom: u.prenom ?? "", nom: u.nom ?? "", mdpAChanger: u.mdpAChanger };
}

/** Pour les API : un compte dont le mot de passe doit être changé n'a accès à rien d'autre que /compte. */
export async function getSession(): Promise<Session | null> {
  const s = await getSessionCompte();
  return s && imposerChangement() && s.mdpAChanger ? null : s;
}

export async function exigerSession(): Promise<Session> {
  const s = await getSessionCompte();
  if (!s) redirect("/login");
  if (imposerChangement() && s.mdpAChanger) redirect("/compte");
  return s;
}

export async function exigerRole(...roles: Role[]): Promise<Session> {
  const s = await exigerSession();
  if (!roles.includes(s.role)) redirect("/accueil?acces=refuse");
  return s;
}
