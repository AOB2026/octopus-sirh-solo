"use server";
import { getDb } from "@/db";
import { getDateReference } from "@/lib/parametres";
import { CHAMPS_INFOS } from "@/lib/entree";
import { soumettreInfos, type Piece } from "@/lib/entree-db";

export async function infosAction(_: { ok?: string; erreur?: string }, f: FormData): Promise<{ ok?: string; erreur?: string }> {
  const db = await getDb();
  const infos = Object.fromEntries(CHAMPS_INFOS.map((c) => [c.cle, String(f.get(c.cle) ?? "")]));
  const pieces: Piece[] = [];
  for (const nature of ["identite", "titre_sejour", "photo"] as const) {
    const x = f.get(nature);
    if (x && typeof x === "object" && x.size > 0) pieces.push({ nature, nom: x.name, contenu: Buffer.from(await x.arrayBuffer()) });
  }
  const r = await soumettreInfos(db, String(f.get("jeton") ?? ""), infos, pieces, (await getDateReference(db)).date);
  if (!r.ok) return { erreur: r.erreur };
  const contact = r.contact ? `${r.contact.nom} (${r.contact.email})` : "le service RH";
  return { ok: `Merci pour ces informations ! Vous recevrez votre contrat prochainement, pour toutes questions n'hésitez pas à contacter ${contact}.` };
}
