import "server-only";
import type { ProfilSirh } from "./tickets-db";

/** Client du SIRH : le Guichet ne connaît du SIRH que ces trois points d'entrée, protégés par une clé. */
const base = () => (process.env.SIRH_URL ?? "").replace(/\/$/, "");
const cle = () => process.env.SIRH_API_KEY ?? process.env.ROBOT_API_KEY ?? "";
/** Adresse publique du Guichet, annoncée au SIRH pour qu'il puisse proposer un lien vers lui. */
const adressePublique = () => process.env.GUICHET_URL_PUBLIQUE ?? process.env.RENDER_EXTERNAL_URL ?? null;
export const sirhConfigure = () => !!base() && cle().length >= 24;
export const urlSirh = () => process.env.SIRH_URL_PUBLIQUE ?? base();

async function appel(chemin: string, corps?: unknown, delaiMs = 70_000): Promise<{ status: number; json: Record<string, unknown> | null }> {
  const r = await fetch(`${base()}/api/robot/v1${chemin}`, { method: corps === undefined ? "GET" : "POST", headers: { authorization: `Bearer ${cle()}`, "content-type": "application/json", ...(adressePublique() ? { "x-guichet-url": adressePublique()! } : {}) }, body: corps === undefined ? undefined : JSON.stringify(corps), cache: "no-store", signal: AbortSignal.timeout(delaiMs) });
  let json: Record<string, unknown> | null = null;
  try { json = await r.json(); } catch { /* corps vide */ }
  return { status: r.status, json };
}

export type Connexion = { ok: true; profil: ProfilSirh } | { ok: false; erreur: string };
export async function authentifier(email: string, motDePasse: string): Promise<Connexion> {
  if (!sirhConfigure()) return { ok: false, erreur: "Le Guichet n'est pas encore relié au SIRH (configuration manquante)." };
  try {
    const r = await appel("/authentification", { email, motDePasse });
    if (r.status === 200 && r.json?.ok) return { ok: true, profil: r.json.utilisateur as ProfilSirh };
    if (r.status === 401 && r.json && "utilisateur" in r.json === false && typeof r.json.erreur === "string" && /clé/i.test(r.json.erreur)) return { ok: false, erreur: "Le SIRH refuse la clé du Guichet : prévenez l'administrateur." };
    if ((r.status === 401 || r.status === 429) && typeof r.json?.erreur === "string") return { ok: false, erreur: r.json.erreur };
    return { ok: false, erreur: "Le SIRH ne répond pas correctement. Réessayez dans une minute." };
  } catch {
    return { ok: false, erreur: "Le SIRH est injoignable pour le moment (il se réveille peut-être). Réessayez dans une minute." };
  }
}

export type Referentiel = {
  dateReference: string;
  cycles: { code: string; libelle: string; description: string; heures: number }[];
  collaborateurs: { id: number; nom: string; prenom: string; service: string; contrat: string; tauxTemps: number; cycle: string | null }[];
};
export async function referentiel(idSirh: number): Promise<Referentiel | null> {
  if (!sirhConfigure()) return null;
  try {
    const r = await appel(`/referentiel?utilisateur=${idSirh}`);
    return r.status === 200 && r.json?.ok ? (r.json as unknown as Referentiel) : null;
  } catch { return null; }
}
export async function sirhJoignable(): Promise<boolean> {
  if (!sirhConfigure()) return false;
  try { const r = await appel("/sante", undefined, 8_000); return r.status === 200 && r.json?.ok === true; } catch { return false; }
}
