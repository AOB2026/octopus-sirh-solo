"use server";
import { solderNotifications } from "@/lib/solder-notifications";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { exigerSession } from "@/lib/session";
import { deposerSignalement, traiterSignalement } from "@/lib/rps-db";
import type { Etat } from "./gta-actions";

const acteur = (s: Awaited<ReturnType<typeof exigerSession>>) => ({ idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role });

export async function signalerAction(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerSession(), db = await getDb();
  const r = await deposerSignalement(db, acteur(s), { type: String(f.get("type") ?? ""), qualite: String(f.get("qualite") ?? ""), idConcerne: Number(f.get("idConcerne")) || null,
    description: String(f.get("description") ?? ""), personnesMisesEnCause: String(f.get("personnesMisesEnCause") ?? ""), souhaiteEtreRappele: f.get("rappel") === "on",
    fichiers: await Promise.all(f.getAll("pieces").filter((x): x is File => typeof x === "object" && x.size > 0).map(async (x) => ({ nom: x.name, contenu: Buffer.from(await x.arrayBuffer()) }))) });
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/bien-etre");
  return { ok: "Signalement transmis de façon confidentielle à la RH. Vous serez informé(e) de sa prise en charge." };
}
export async function traiterSignalementAction(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerSession(), db = await getDb();
  const r = await traiterSignalement(db, acteur(s), Number(f.get("id")), String(f.get("statut") ?? ""), String(f.get("note") ?? ""));
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/bien-etre/signalements");
  await solderNotifications(await getDb(), s.idUtilisateur); return { ok: "Suivi enregistré." };
}
