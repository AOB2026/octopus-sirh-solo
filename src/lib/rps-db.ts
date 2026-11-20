import { and, desc, eq } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { collaborateurs, journalAudit, rpsFichiers, rpsSignalements } from "@/db/schema";
import { TAILLE_MAX_OCTETS, typeReel } from "./adp-db";
import type { Acteur, Resultat } from "./gta-db";
import { TYPES_RPS, QUALITES, STATUTS_RPS, type TypeRps, type Qualite, type StatutRps } from "./rps";
import { notifier, utilisateursRH } from "./notifications-db";

/**
 * Signalements RPS (lot 46). Confidentialité : seule la RH lit le contenu ; l'auteur ne voit que l'état de ses propres signalements ;
 * le journal d'audit et les notifications ne contiennent aucun détail (ni description, ni nom).
 */
export type Depot = { type: string; qualite: string; idConcerne?: number | null; description: string; personnesMisesEnCause?: string; souhaiteEtreRappele: boolean; fichiers?: { nom: string; contenu: Buffer }[] };

export async function equipeDirecte(db: Db, a: Acteur) {
  if (a.idCollaborateur === null) return [];
  return db.select({ id: collaborateurs.idCollaborateur, prenom: collaborateurs.prenom, nom: collaborateurs.nom }).from(collaborateurs)
    .where(eq(collaborateurs.idManager, a.idCollaborateur)).orderBy(collaborateurs.nom);
}

export async function deposerSignalement(db: Db, a: Acteur, d: Depot): Promise<Resultat<{ id: number }>> {
  if (!(d.type in TYPES_RPS)) return { ok: false, erreur: "Type de signalement inconnu." };
  if (!(d.qualite in QUALITES)) return { ok: false, erreur: "Précisez si vous êtes concerné(e), témoin ou manager." };
  const description = d.description.trim();
  if (description.length < 20) return { ok: false, erreur: "Décrivez la situation en quelques phrases (20 caractères au moins)." };
  let idConcerne: number | null = null;
  if (d.type === "detresse") {
    if (d.qualite !== "manager") return { ok: false, erreur: "Le signalement de détresse est réservé au manager. Vous pouvez aussi appeler le 3114 ou en parler à la RH." };
    if (!d.idConcerne) return { ok: false, erreur: "Choisissez la personne concernée." };
    const eq0 = await equipeDirecte(db, a);
    if (!eq0.some((x) => x.id === d.idConcerne) && a.role !== "RH_ADMIN") return { ok: false, erreur: "Cette personne ne fait pas partie de votre équipe." };
    idConcerne = d.idConcerne;
  } else if (d.qualite === "manager") return { ok: false, erreur: "Pour un harcèlement, indiquez si vous êtes concerné(e) ou témoin." };
  const pj = (d.fichiers ?? []).filter((f) => f.contenu.length);
  if (pj.length > 5) return { ok: false, erreur: "5 pièces jointes au plus." };
  const fichiers = [];
  for (const f of pj) {
    if (f.contenu.length > TAILLE_MAX_OCTETS) return { ok: false, erreur: `« ${f.nom} » dépasse 5 Mo.` };
    const t = typeReel(f.contenu);
    if (!t) return { ok: false, erreur: `« ${f.nom} » : PDF, PNG, JPEG ou Word (.docx) uniquement.` };
    fichiers.push({ nomFichier: `${f.nom.replace(/[\\/\r\n"]/g, "_").replace(/\.[^.]*$/, "").slice(0, 100) || "piece"}.${t.ext}`, typeMime: t.mime, tailleOctets: f.contenu.length, contenu: f.contenu });
  }
  const [r] = await db.insert(rpsSignalements).values({ type: d.type, qualite: d.qualite, idAuteur: a.idUtilisateur, idConcerne, description: description.slice(0, 5000),
    personnesMisesEnCause: d.personnesMisesEnCause?.trim().slice(0, 500) || null, souhaiteEtreRappele: d.souhaiteEtreRappele }).returning({ id: rpsSignalements.id });
  if (fichiers.length) await db.insert(rpsFichiers).values(fichiers.map((f) => ({ idSignalement: r.id, ...f })));
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "rps_signalement", objet: String(r.id), detail: { type: d.type, pieces: fichiers.length } });
  await notifier(db, await utilisateursRH(db), { titre: "Nouveau signalement confidentiel (santé au travail)", message: "À traiter rapidement.", lien: "/bien-etre/signalements" });
  return { ok: true, id: r.id };
}

export async function mesSignalements(db: Db, a: Acteur) {
  return db.select({ id: rpsSignalements.id, type: rpsSignalements.type, statut: rpsSignalements.statut, creeLe: rpsSignalements.creeLe }).from(rpsSignalements)
    .where(eq(rpsSignalements.idAuteur, a.idUtilisateur)).orderBy(desc(rpsSignalements.creeLe));
}

export async function signalementsRh(db: Db, a: Acteur) {
  if (a.role !== "RH_ADMIN") return null;
  return db.select().from(rpsSignalements).orderBy(desc(rpsSignalements.creeLe));
}

export async function traiterSignalement(db: Db, a: Acteur, id: number, statut: string, note: string): Promise<Resultat> {
  if (a.role !== "RH_ADMIN") return { ok: false, erreur: "Réservé à la RH." };
  if (!(statut in STATUTS_RPS)) return { ok: false, erreur: "Statut inconnu." };
  if (note.trim().length < 5) return { ok: false, erreur: "Ajoutez une note de suivi (action menée, prochain contact…)." };
  const [s] = await db.select().from(rpsSignalements).where(eq(rpsSignalements.id, id));
  if (!s) return { ok: false, erreur: "Signalement introuvable." };
  if (s.idAuteur === a.idUtilisateur) return { ok: false, erreur: "Vous ne pouvez pas traiter votre propre signalement : un autre membre de la RH doit s'en charger." };
  const suivi = [...s.suivi, { le: new Date().toISOString(), par: a.idUtilisateur, statut, note: note.trim().slice(0, 2000) }];
  await db.update(rpsSignalements).set({ statut, suivi }).where(and(eq(rpsSignalements.id, id)));
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "rps_suivi", objet: String(id), detail: { statut } });
  if (statut !== s.statut) await notifier(db, [s.idAuteur], { titre: `Votre signalement : ${STATUTS_RPS[statut as StatutRps].toLowerCase()}`, lien: "/bien-etre" });
  return { ok: true };
}

export type { TypeRps, Qualite };

/** Pièces jointes d'un signalement : liste (RH) et lecture (RH ou auteur). */
export async function piecesSignalement(db: Db, a: Acteur, id: number) {
  if (a.role !== "RH_ADMIN") return [];
  return db.select({ id: rpsFichiers.id, nomFichier: rpsFichiers.nomFichier, tailleOctets: rpsFichiers.tailleOctets }).from(rpsFichiers).where(eq(rpsFichiers.idSignalement, id));
}
export async function lirePieceSignalement(db: Db, a: Acteur, idFichier: number) {
  const [f] = await db.select({ f: rpsFichiers, auteur: rpsSignalements.idAuteur }).from(rpsFichiers).innerJoin(rpsSignalements, eq(rpsSignalements.id, rpsFichiers.idSignalement)).where(eq(rpsFichiers.id, idFichier));
  if (!f || (a.role !== "RH_ADMIN" && f.auteur !== a.idUtilisateur)) return null;
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "rps_piece_lue", objet: String(f.f.idSignalement), detail: {} });
  return f.f;
}
