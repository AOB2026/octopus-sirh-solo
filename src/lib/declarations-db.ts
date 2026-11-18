import { and, asc, count, desc, eq } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { collaborateurs, declarations, documents, infosPersonnelles, journalAudit, paieDossiers } from "@/db/schema";
import type { Acteur, Resultat } from "./gta-db";
import { TAILLE_MAX_OCTETS, typeReel } from "./adp-db";
import { TYPES_DECL, estTypeDecl, validerDeclaration, masquerIban } from "./declarations";
import { notifier, utilisateursDeCollaborateurs, utilisateursRH } from "./notifications-db";

/**
 * Déclarations de changement de situation (lot 48). Le salarié déclare, la RH valide : la modification n'est appliquée au dossier
 * (informations personnelles, dossier de paie) qu'à la validation, et l'ancienne valeur est conservée dans la déclaration.
 * Le journal d'audit ne contient jamais l'IBAN en clair.
 */
export async function declarer(db: Db, a: Acteur, type: string, d: Record<string, string>, j: { nom: string; contenu: Buffer } | null, aujourdhui: string): Promise<Resultat<{ id: number }>> {
  if (a.idCollaborateur === null) return { ok: false, erreur: "Votre compte n'est rattaché à aucun dossier salarié." };
  if (j && j.contenu.length > TAILLE_MAX_OCTETS) return { ok: false, erreur: "Le justificatif dépasse 5 Mo." };
  const t = j ? typeReel(j.contenu) : null;
  if (j && !t) return { ok: false, erreur: "Justificatif : PDF, PNG, JPEG ou Word uniquement." };
  const v = validerDeclaration(type, d, !!j, aujourdhui);
  if (!v.ok) return v;
  const [{ n }] = await db.select({ n: count() }).from(declarations).where(and(eq(declarations.idCollaborateur, a.idCollaborateur), eq(declarations.type, type), eq(declarations.statut, "soumise")));
  if (n > 0) return { ok: false, erreur: "Une déclaration de ce type est déjà en attente : annulez-la ou attendez sa validation." };
  const [r] = await db.insert(declarations).values({ idCollaborateur: a.idCollaborateur, type, donnees: v.donnees,
    justificatif: j?.contenu ?? null, justificatifNom: j ? j.nom.replace(/[^\w.\- ]/g, "_").slice(0, 100) : null, justificatifMime: t?.mime ?? null }).returning({ id: declarations.id });
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "declaration_deposee", objet: String(r.id), detail: { type } });
  const [c] = await db.select({ p: collaborateurs.prenom, n: collaborateurs.nom }).from(collaborateurs).where(eq(collaborateurs.idCollaborateur, a.idCollaborateur));
  await notifier(db, await utilisateursRH(db), { titre: "Déclaration à valider", message: `${c.p} ${c.n} : ${TYPES_DECL[type as keyof typeof TYPES_DECL].libelle}`, lien: "/demandes/declarations" });
  return { ok: true, id: r.id };
}

const cols = { d: declarations, prenom: collaborateurs.prenom, nom: collaborateurs.nom, service: collaborateurs.codeService };
export async function mesDeclarations(db: Db, a: Acteur) {
  if (a.idCollaborateur === null) return [];
  return db.select(cols).from(declarations).innerJoin(collaborateurs, eq(collaborateurs.idCollaborateur, declarations.idCollaborateur))
    .where(eq(declarations.idCollaborateur, a.idCollaborateur)).orderBy(desc(declarations.creeLe));
}
export async function fileDeclarations(db: Db, a: Acteur) {
  if (a.role !== "RH_ADMIN") return null;
  return db.select(cols).from(declarations).innerJoin(collaborateurs, eq(collaborateurs.idCollaborateur, declarations.idCollaborateur)).orderBy(asc(declarations.creeLe));
}
export async function compterDeclarations(db: Db, a: Acteur) {
  if (a.role !== "RH_ADMIN") return 0;
  const [{ n }] = await db.select({ n: count() }).from(declarations).where(eq(declarations.statut, "soumise"));
  return n;
}
export async function lireJustificatif(db: Db, a: Acteur, id: number) {
  const [d] = await db.select().from(declarations).where(eq(declarations.id, id));
  if (!d || !d.justificatif) return null;
  if (a.role !== "RH_ADMIN" && d.idCollaborateur !== a.idCollaborateur) return null;
  return { contenu: d.justificatif, nom: d.justificatifNom ?? "justificatif", mime: d.justificatifMime ?? "application/octet-stream" };
}

export async function annulerDeclaration(db: Db, a: Acteur, id: number): Promise<Resultat> {
  if (a.idCollaborateur === null) return { ok: false, erreur: "Action non autorisée." };
  const r = await db.update(declarations).set({ statut: "annulee", traiteLe: new Date() })
    .where(and(eq(declarations.id, id), eq(declarations.idCollaborateur, a.idCollaborateur), eq(declarations.statut, "soumise"))).returning({ id: declarations.id });
  return r.length ? { ok: true } : { ok: false, erreur: "Déclaration introuvable ou déjà traitée." };
}

export async function traiterDeclaration(db: Db, a: Acteur, id: number, decision: "appliquee" | "refusee", motif: string): Promise<Resultat> {
  if (a.role !== "RH_ADMIN") return { ok: false, erreur: "Réservé à la RH." };
  const [d] = await db.select().from(declarations).where(eq(declarations.id, id));
  if (!d || d.statut !== "soumise") return { ok: false, erreur: "Déclaration introuvable ou déjà traitée." };
  if (!estTypeDecl(d.type)) return { ok: false, erreur: "Type inconnu." };
  if (a.idCollaborateur === d.idCollaborateur) return { ok: false, erreur: "Vous ne pouvez pas valider votre propre déclaration : un autre membre de la RH doit s'en charger." };
  if (decision === "refusee" && motif.trim().length < 3) return { ok: false, erreur: "Indiquez le motif du refus." };
  let ancien: Record<string, string | number | null> | null = null, idDocument: number | null = null;
  if (decision === "appliquee") {
    const idc = d.idCollaborateur, v = d.donnees;
    const [ip] = await db.select().from(infosPersonnelles).where(eq(infosPersonnelles.idCollaborateur, idc));
    const [pd] = await db.select().from(paieDossiers).where(eq(paieDossiers.idCollaborateur, idc));
    const majIp = async (m: Partial<typeof infosPersonnelles.$inferInsert>) =>
      db.insert(infosPersonnelles).values({ idCollaborateur: idc, ...m }).onConflictDoUpdate({ target: infosPersonnelles.idCollaborateur, set: { ...m, modifieLe: new Date() } });
    const majPaie = async (m: Partial<typeof paieDossiers.$inferInsert>) =>
      db.insert(paieDossiers).values({ idCollaborateur: idc, ...m }).onConflictDoUpdate({ target: paieDossiers.idCollaborateur, set: { ...m, modifieLe: new Date() } });
    switch (d.type) {
      case "nom": ancien = { nomUsage: ip?.nomUsage ?? null }; await majIp({ nomUsage: v.nomUsage }); break;
      case "rib": ancien = { iban: pd?.iban ? masquerIban(pd.iban) : null, bic: pd?.bic ?? null }; await majPaie({ iban: v.iban, bic: v.bic, modePaiement: "virement" }); break;
      case "adresse": ancien = { adresse: ip?.adresse ?? null, codePostal: ip?.codePostal ?? null, ville: ip?.ville ?? null }; await majIp({ adresse: v.adresse, codePostal: v.codePostal, ville: v.ville }); break;
      case "naissance": ancien = { enfants: ip?.enfants ?? 0 }; await majIp({ enfants: (ip?.enfants ?? 0) + 1 }); break;
      case "situation": ancien = { situationFamiliale: ip?.situationFamiliale ?? pd?.situationFamiliale ?? null }; await majIp({ situationFamiliale: v.situation }); await majPaie({ situationFamiliale: v.situation }); break;
      case "coordonnees": {
        ancien = { telephone: ip?.telephone ?? null, emailPerso: ip?.emailPerso ?? null, contactUrgence: ip?.contactUrgence ?? null };
        const m: Partial<typeof infosPersonnelles.$inferInsert> = {};
        if (v.telephone) m.telephone = v.telephone; if (v.emailPerso) m.emailPerso = v.emailPerso; if (v.contactUrgence) m.contactUrgence = v.contactUrgence;
        await majIp(m); break;
      }
    }
    if (d.justificatif) {
      const [doc] = await db.insert(documents).values({ idCollaborateur: idc, categorie: d.type === "nom" ? "Pièce d'identité" : "Autre", nomFichier: d.justificatifNom ?? "justificatif",
        typeMime: d.justificatifMime ?? "application/pdf", tailleOctets: d.justificatif.length, contenu: d.justificatif, idDeposant: a.idUtilisateur }).returning({ id: documents.id });
      idDocument = doc.id;
    }
  }
  const r = await db.update(declarations).set({ statut: decision, motif: motif.trim() || null, ancien, idDocument, idTraitant: a.idUtilisateur, traiteLe: new Date() })
    .where(and(eq(declarations.id, id), eq(declarations.statut, "soumise"))).returning({ id: declarations.id });
  if (!r.length) return { ok: false, erreur: "Déclaration déjà traitée." };
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: decision === "appliquee" ? "declaration_appliquee" : "declaration_refusee", objet: String(id), detail: { type: d.type, idCollaborateur: d.idCollaborateur } });
  await notifier(db, await utilisateursDeCollaborateurs(db, [d.idCollaborateur]), {
    titre: decision === "appliquee" ? "Votre déclaration a été validée" : "Votre déclaration a été refusée",
    message: `${TYPES_DECL[d.type].libelle}${decision === "refusee" ? ` : ${motif.trim()}` : " : votre dossier est à jour."}`, lien: "/demandes/declarations" });
  return { ok: true };
}
