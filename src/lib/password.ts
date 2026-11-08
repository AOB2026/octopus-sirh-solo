import { randomBytes, scrypt as scryptCb, timingSafeEqual, createHmac } from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCb) as (mdp: string, sel: Buffer, taille: number) => Promise<Buffer>;
const TAILLE = 32;

/** Mot de passe chiffré avec scrypt et un sel aléatoire : jamais stocké en clair. */
export async function hasherMotDePasse(mdp: string): Promise<string> {
  const sel = randomBytes(16);
  const h = await scrypt(mdp, sel, TAILLE);
  return `scrypt$${sel.toString("base64")}$${h.toString("base64")}`;
}

export async function verifierMotDePasse(mdp: string, stocke: string): Promise<boolean> {
  const [algo, selB64, hB64] = stocke.split("$");
  if (algo !== "scrypt" || !selB64 || !hB64) return false;
  const attendu = Buffer.from(hB64, "base64");
  const calcule = await scrypt(mdp, Buffer.from(selB64, "base64"), attendu.length);
  return calcule.length === attendu.length && timingSafeEqual(calcule, attendu);
}

/** Jeton de session signé (HMAC) : toute modification est détectée. */
export function signerJeton(donnees: { uid: number; exp: number }, secret: string): string {
  const corps = Buffer.from(JSON.stringify(donnees)).toString("base64url");
  const sig = createHmac("sha256", secret).update(corps).digest("base64url");
  return `${corps}.${sig}`;
}

export function lireJeton(jeton: string, secret: string, maintenant = Date.now()): { uid: number } | null {
  const [corps, sig] = jeton.split(".");
  if (!corps || !sig) return null;
  const attendu = createHmac("sha256", secret).update(corps).digest("base64url");
  const a = Buffer.from(sig), b = Buffer.from(attendu);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const d = JSON.parse(Buffer.from(corps, "base64url").toString()) as { uid: number; exp: number };
    if (typeof d.uid !== "number" || typeof d.exp !== "number" || d.exp < maintenant) return null;
    return { uid: d.uid };
  } catch {
    return null;
  }
}
