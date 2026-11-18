import { headers } from "next/headers";

/** Adresse publique du site (pour les QR codes) : variable PUBLIC_URL, sinon en-têtes de la requête (Render fournit x-forwarded-proto/host). */
export async function urlPublique(): Promise<string> {
  if (process.env.PUBLIC_URL) return process.env.PUBLIC_URL.replace(/\/$/, "");
  const h = await headers();
  const hote = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (hote.startsWith("localhost") ? "http" : "https");
  return `${proto}://${hote}`;
}
