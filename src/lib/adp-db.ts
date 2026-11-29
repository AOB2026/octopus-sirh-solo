import { and, eq, inArray, isNull, notInArray, or, desc, type SQL } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { collaborateurs, documents, alertesSuivi, journalAudit, visitesMedicales, habilitationObtentions, habilitations, contratsEmbauche, postes } from "@/db/schema";
import { PARAMETRES_ALERTES, alertesComplementaires, diffJours, genererAlertes, urgenceDe, type Alerte } from "./alertes";
import { lireDate } from "./import-csv";
import { ajouterJours, aujourdhuiParis } from "./gta";
import type { Acteur, Resultat } from "./gta-db";

const echec = (erreur: string): { ok: false; erreur: string } => ({ ok: false, erreur });

/** Périmètre de lecture d'un acteur, version "Acteur" (sans session HTTP). */
function portee(a: Acteur): SQL | undefined {
  if (a.role === "RH_ADMIN") return undefined;
  if (a.idCollaborateur === null) return eq(collaborateurs.idCollaborateur, -1);
  if (a.role === "MANAGER") return or(eq(collaborateurs.idCollaborateur, a.idCollaborateur), eq(collaborateurs.idManager, a.idCollaborateur));
  return eq(collaborateurs.idCollaborateur, a.idCollaborateur);
}

// ───────────── Alertes ─────────────

export type AlerteSuivie = Alerte & { suivi: "traitee" | "ignoree" | null };

/** Alertes visibles par l'acteur. Un collaborateur simple n'en voit aucune (ce sont des alertes de gestion). */
export async function alertesPour(db: Db, a: Acteur, ref: string, opts: { avecTraitees?: boolean } = {}): Promise<AlerteSuivie[]> {
  if (a.role === "COLLABORATEUR") return [];
  const lignes = await db.select().from(collaborateurs).where(and(eq(collaborateurs.statut, "en_poste"), portee(a)));
  const ids = lignes.map((c) => c.idCollaborateur);
  const visites = ids.length ? await db.select({ id: visitesMedicales.idCollaborateur, d: visitesMedicales.dateVisite }).from(visitesMedicales).where(inArray(visitesMedicales.idCollaborateur, ids)) : [];
  const obtentions = ids.length ? await db.select({ id: habilitationObtentions.idCollaborateur, idH: habilitationObtentions.idHabilitation, exp: habilitationObtentions.dateExpiration, lib: habilitations.nom })
    .from(habilitationObtentions).innerJoin(habilitations, eq(habilitations.id, habilitationObtentions.idHabilitation)).where(inArray(habilitationObtentions.idCollaborateur, ids)) : [];
  const derniereHab = new Map<string, { libelle: string; expiration: string }>();
  for (const o of obtentions) { const k = `${o.id}:${o.idH}`; const x = derniereHab.get(k); if (!x || o.exp > x.expiration) derniereHab.set(k, { libelle: o.lib, expiration: o.exp }); }
  const alertes = [...genererAlertes(lignes.map((c) => ({
    idCollaborateur: c.idCollaborateur, nom: c.nom, prenom: c.prenom, codeService: c.codeService, typeContrat: c.typeContrat,
    niveauClassification: c.niveauClassification, dateEmbauche: c.dateEmbauche, dateFinContrat: c.dateFinContrat, statut: c.statut,
  })), ref), ...alertesComplementaires(lignes.map((c) => ({
    personne: { idCollaborateur: c.idCollaborateur, prenom: c.prenom, nom: c.nom, codeService: c.codeService, dateEmbauche: c.dateEmbauche, soldeCp: Number(c.soldeCp), typeContrat: c.typeContrat },
    derniereVisite: visites.filter((v) => v.id === c.idCollaborateur && v.d <= ref).map((v) => v.d).sort().at(-1) ?? null,
    habilitations: [...derniereHab.entries()].filter(([k]) => k.startsWith(`${c.idCollaborateur}:`)).map(([, v]) => v),
  })), ref), ...await alertesDebutContrat(db, a, ref)].sort((x, y) => ({ rouge: 0, orange: 1, vert: 2 })[x.urgence] - ({ rouge: 0, orange: 1, vert: 2 })[y.urgence] || x.joursRestants - y.joursRestants);
  if (!alertes.length) return [];
  const suivis = await db.select().from(alertesSuivi).where(inArray(alertesSuivi.cle, alertes.map((x) => x.cle)));
  const parCle = new Map(suivis.map((s) => [s.cle, s.statut as "traitee" | "ignoree"]));
  const toutes = alertes.map((x) => ({ ...x, suivi: parCle.get(x.cle) ?? null }));
  return opts.avecTraitees ? toutes : toutes.filter((x) => x.suivi === null);
}

/** Contrats en cours de circuit (profil pas encore créé) dont la date de début approche : alerte « Début de contrat ». */
async function alertesDebutContrat(db: Db, a: Acteur, ref: string): Promise<Alerte[]> {
  const lignes = await db.select({ c: contratsEmbauche, p: postes }).from(contratsEmbauche).innerJoin(postes, eq(postes.id, contratsEmbauche.idPoste))
    .where(and(isNull(contratsEmbauche.idCollaborateurCree), notInArray(contratsEmbauche.statut, ["refuse", "annule", "profil_cree"]),
      a.role === "MANAGER" ? eq(postes.idManagerPoste, a.idCollaborateur ?? -1) : undefined));
  const out: Alerte[] = [];
  for (const { c, p } of lignes) {
    const j = diffJours(ref, c.dateDebut);
    if (j < 0 || j > PARAMETRES_ALERTES.debutContratFenetreJours) continue;
    out.push({ cle: `debut_contrat:contrat${c.id}:${c.dateDebut}`, type: "debut_contrat", idCollaborateur: 0, personne: `${c.prenom} ${c.nom}`, service: p.codeService,
      echeance: c.dateDebut, joursRestants: j, urgence: urgenceDe(j), detail: `Arrivée en ${c.typeContrat} (contrat en cours de signature)`, lien: `/entree/contrats/${c.id}` });
  }
  return out;
}

/** Marque une alerte comme traitée ou ignorée (réservé à celui qui peut la voir). */
export async function marquerAlerte(db: Db, a: Acteur, cle: string, statut: "traitee" | "ignoree" | "rouverte", ref: string): Promise<Resultat> {
  if (a.role === "COLLABORATEUR") return echec("Action non autorisée.");
  const visibles = await alertesPour(db, a, ref, { avecTraitees: true });
  if (!visibles.some((x) => x.cle === cle)) return echec("Alerte introuvable.");
  if (statut === "rouverte") await db.delete(alertesSuivi).where(eq(alertesSuivi.cle, cle));
  else await db.insert(alertesSuivi).values({ cle, statut, idUtilisateur: a.idUtilisateur }).onConflictDoUpdate({ target: alertesSuivi.cle, set: { statut, idUtilisateur: a.idUtilisateur } });
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: `alerte_${statut}`, objet: cle });
  return { ok: true };
}

// ───────────── Documents (GED) ─────────────

export const CATEGORIES_DOCUMENT = ["Contrat", "Avenant", "Pièce d'identité", "Diplôme", "Attestation", "Charte", "Entretien", "Justificatif médical", "Justificatif d'absence", "Courrier", "Autre"] as const;
/** Catégories qu'un manager peut déposer pour son équipe : jamais de document contractuel, d'identité ou médical. */
export const CATEGORIES_MANAGER = ["Attestation", "Diplôme", "Autre"] as const;
export const TAILLE_MAX_OCTETS = 5 * 1024 * 1024;

const SIGNATURES: { mime: string; ext: string; test: (b: Buffer) => boolean }[] = [
  { mime: "application/pdf", ext: "pdf", test: (b) => b.subarray(0, 5).toString("latin1") === "%PDF-" },
  { mime: "image/png", ext: "png", test: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { mime: "image/jpeg", ext: "jpg", test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", ext: "docx", test: (b) => b[0] === 0x50 && b[1] === 0x4b && b[2] === 3 && b[3] === 4 },
];

/** Détermine le type réel d'après les premiers octets, sans se fier à l'extension ni au type annoncé par le navigateur. */
export function typeReel(contenu: Buffer) {
  return SIGNATURES.find((s) => s.test(contenu)) ?? null;
}

const nettoyerNom = (n: string) => n.replace(/[\\/\r\n"]/g, "_").replace(/[^\p{L}\p{N} ._()-]/gu, "_").slice(0, 120) || "document";

/** Le manager direct de la personne (et personne d'autre) : c'est lui qui peut déposer et revoir ses propres dépôts. */
async function estManagerDe(db: Db, a: Acteur, idCollaborateur: number) {
  if (a.role !== "MANAGER" || a.idCollaborateur === null || a.idCollaborateur === idCollaborateur) return false;
  const [c] = await db.select({ m: collaborateurs.idManager }).from(collaborateurs).where(eq(collaborateurs.idCollaborateur, idCollaborateur));
  return c?.m === a.idCollaborateur;
}

/** Dépôt : RH pour tout le monde ; manager pour son équipe directe, dans les catégories autorisées (CDC 8.1). */
export async function deposerDocument(db: Db, a: Acteur, d: { idCollaborateur: number; categorie: string; nomFichier: string; contenu: Buffer; dateDocument?: string | null }): Promise<Resultat<{ id: number }>> {
  const manager = await estManagerDe(db, a, d.idCollaborateur);
  if (a.role !== "RH_ADMIN" && !manager) return echec("Vous ne pouvez pas déposer de document pour cette personne.");
  if (!(CATEGORIES_DOCUMENT as readonly string[]).includes(d.categorie)) return echec("Catégorie inconnue.");
  if (manager && !(CATEGORIES_MANAGER as readonly string[]).includes(d.categorie)) return echec(`Un manager peut déposer : ${CATEGORIES_MANAGER.join(", ")}.`);
  let dateDoc: string | null = null;
  if (d.dateDocument) {
    dateDoc = lireDate(d.dateDocument);
    if (!dateDoc) return echec("La date du document n'est pas valide.");
    if (dateDoc < "1950-01-01" || dateDoc > ajouterJours(aujourdhuiParis(), 1)) return echec("La date du document n'est pas plausible.");
  }
  if (d.contenu.length === 0) return echec("Le fichier est vide.");
  if (d.contenu.length > TAILLE_MAX_OCTETS) return echec("Le fichier dépasse 5 Mo.");
  const t = typeReel(d.contenu);
  if (!t) return echec("Format non accepté : PDF, PNG, JPEG ou Word (.docx) uniquement.");
  const [c] = await db.select({ id: collaborateurs.idCollaborateur }).from(collaborateurs).where(eq(collaborateurs.idCollaborateur, d.idCollaborateur));
  if (!c) return echec("Collaborateur introuvable.");
  let nom = nettoyerNom(d.nomFichier);
  if (!nom.toLowerCase().endsWith("." + t.ext)) nom = nom.replace(/\.[^.]*$/, "") + "." + t.ext; // le nom suit le vrai format
  const [cree] = await db.insert(documents).values({
    idCollaborateur: d.idCollaborateur, categorie: d.categorie, nomFichier: nom, typeMime: t.mime, dateDocument: dateDoc,
    tailleOctets: d.contenu.length, contenu: d.contenu, idDeposant: a.idUtilisateur,
  }).returning({ id: documents.id });
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "document_depose", objet: String(cree.id), detail: { idCollaborateur: d.idCollaborateur, categorie: d.categorie, nom } });
  return { ok: true, id: cree.id };
}

/**
 * RH : tous les dossiers. Salarié : le sien en entier. Manager : uniquement les documents qu'il a lui-même déposés pour son équipe
 * (jamais les contrats, bulletins ou pièces déposés par les RH).
 */
async function peutLire(db: Db, a: Acteur, doc: { idCollaborateur: number; idDeposant: number | null }) {
  if (a.role === "RH_ADMIN" || a.idCollaborateur === doc.idCollaborateur) return true;
  return doc.idDeposant === a.idUtilisateur && (await estManagerDe(db, a, doc.idCollaborateur));
}

export async function listerDocuments(db: Db, a: Acteur, idCollaborateur: number) {
  const tous = await db.select({
    id: documents.id, categorie: documents.categorie, nomFichier: documents.nomFichier, typeMime: documents.typeMime, dateDocument: documents.dateDocument,
    tailleOctets: documents.tailleOctets, genere: documents.genere, creeLe: documents.creeLe, idDeposant: documents.idDeposant,
  }).from(documents).where(eq(documents.idCollaborateur, idCollaborateur)).orderBy(desc(documents.creeLe), desc(documents.id));
  const out = [];
  for (const d of tous) if (await peutLire(db, a, { idCollaborateur, idDeposant: d.idDeposant })) out.push(d);
  return out;
}

export async function lireDocument(db: Db, a: Acteur, id: number) {
  const [d] = await db.select().from(documents).where(eq(documents.id, id));
  if (!d || !(await peutLire(db, a, d))) return null; // même réponse : inexistant ou interdit
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "document_telecharge", objet: String(id) });
  if (d.categorie === "Bulletin de paie" && d.typeMime === "application/pdf") {
    // Lot 80 : tout bulletin officiel est servi au nouveau modèle (format clarifié), montants inchangés
    const { pdfBulletinNouveauModele } = await import("./bulletin-explique-db");
    const neuf = await pdfBulletinNouveauModele(db, d.id, d.nomFichier);
    if (neuf) return { ...d, contenu: Buffer.from(neuf) };
  }
  return { ...d, contenu: Buffer.from(d.contenu) }; // PGlite renvoie un Uint8Array, pg un Buffer
}

export async function supprimerDocument(db: Db, a: Acteur, id: number): Promise<Resultat> {
  if (a.role !== "RH_ADMIN") return echec("Action non autorisée.");
  const r = await db.delete(documents).where(eq(documents.id, id)).returning({ id: documents.id });
  if (!r.length) return echec("Document introuvable.");
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "document_supprime", objet: String(id) });
  return { ok: true };
}

// ───────────── Documents PDF générés ─────────────
import { TYPES_DOCUMENT, genererPdf, type TypeDocument } from "./documents-pdf";
import { getEntreprise } from "./parametres";
import { finPeriodeEssai } from "./alertes";

/** Génère un PDF depuis les données du collaborateur et l'archive dans son dossier. Réservé aux RH. */
export async function genererDocument(db: Db, a: Acteur, idCollaborateur: number, type: string, ref: string): Promise<Resultat<{ id: number }>> {
  if (a.role !== "RH_ADMIN") return echec("Seuls les RH peuvent générer un document.");
  if (!Object.hasOwn(TYPES_DOCUMENT, type)) return echec("Type de document inconnu.");
  const t = type as TypeDocument, def = TYPES_DOCUMENT[t];
  const [c] = await db.select().from(collaborateurs).where(eq(collaborateurs.idCollaborateur, idCollaborateur));
  if (!c) return echec("Collaborateur introuvable.");
  if (def.contrats && !(def.contrats as readonly string[]).includes(c.typeContrat)) return echec(`« ${def.libelle} » ne s'applique pas à un contrat ${c.typeContrat}.`);
  if (t === "fin_contrat" && !c.dateFinContrat) return echec("Ce collaborateur n'a pas de date de fin de contrat.");
  const finEssai = finPeriodeEssai(c);
  if (t === "fin_essai" && !finEssai) return echec("Durée de période d'essai inconnue pour cette classification.");
  const octets = await genererPdf(t, {
    prenom: c.prenom, nom: c.nom, typeContrat: c.typeContrat, intitulePoste: c.intitulePoste, niveauClassification: c.niveauClassification,
    dateEmbauche: c.dateEmbauche, dateFinContrat: c.dateFinContrat, salaireBrutMensuel: Number(c.salaireBrutMensuel),
    tauxTempsTravail: Number(c.tauxTempsTravail), finEssai, dateEdition: ref, service: c.codeService,
  }, await getEntreprise(db));
  const nom = `${def.libelle} - ${c.prenom} ${c.nom} - ${ref}.pdf`.replace(/[\\/"]/g, "_");
  const contenu = Buffer.from(octets);
  const [cree] = await db.insert(documents).values({
    idCollaborateur, categorie: "Attestation", nomFichier: nom, typeMime: "application/pdf", tailleOctets: contenu.length,
    contenu, genere: true, idDeposant: a.idUtilisateur,
  }).returning({ id: documents.id });
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "document_genere", objet: String(cree.id), detail: { type, idCollaborateur } });
  return { ok: true, id: cree.id };
}
