import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "../db";
import { utilisateurParId, type Utilisateur } from "./tickets-db";

const COOKIE = "guichet_session";
const DUREE_MS = 8 * 60 * 60 * 1000;
function secret(): string {
  const s = process.env.SESSION_SECRET;
  if (s) return s;
  if (process.env.NODE_ENV === "production") throw new Error("SESSION_SECRET doit être défini en production.");
  return "secret-de-developpement-du-guichet";
}
const signer = (corps: string) => createHmac("sha256", secret()).update(corps).digest("base64url");

export async function ouvrirSession(idUtilisateur: number) {
  const corps = Buffer.from(JSON.stringify({ uid: idUtilisateur, exp: Date.now() + DUREE_MS })).toString("base64url");
  (await cookies()).set(COOKIE, `${corps}.${signer(corps)}`, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: DUREE_MS / 1000 });
}
export async function fermerSession() { (await cookies()).delete(COOKIE); }

export async function getSession(): Promise<Utilisateur | null> {
  const jeton = (await cookies()).get(COOKIE)?.value;
  if (!jeton) return null;
  const [corps, sig] = jeton.split(".");
  if (!corps || !sig) return null;
  const a = Buffer.from(sig), b = Buffer.from(signer(corps));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const d = JSON.parse(Buffer.from(corps, "base64url").toString()) as { uid: number; exp: number };
    if (typeof d.uid !== "number" || d.exp < Date.now()) return null;
    return await utilisateurParId(await getDb(), d.uid);
  } catch { return null; }
}
export async function exigerSession(): Promise<Utilisateur> {
  const u = await getSession();
  if (!u) redirect("/login");
  return u;
}

/** Clé du robot pour les points d'entrée du Guichet. */
export function cleRobotValide(autorisation: string | null): boolean {
  const attendu = process.env.GUICHET_ROBOT_KEY ?? process.env.ROBOT_API_KEY ?? "";
  const m = /^Bearer\s+(\S+)$/.exec(autorisation ?? "");
  if (!m || attendu.length < 24) return false;
  const x = Buffer.from(m[1]), y = Buffer.from(attendu);
  return x.length === y.length && timingSafeEqual(x, y);
}
