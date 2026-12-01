import { eq, inArray, sql } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { collaborateurs, utilisateurs, lotsImport, journalAudit } from "@/db/schema";
import { lireCollaborateurs, type Anomalie, type LigneValide } from "./import-csv";
import { hasherMotDePasse } from "./password";

export type ResumeImport = {
  nomFichier: string;
  encodage: string;
  separateur: string;
  lignesLues: number;
  lignesImportees: number;
  lignesRejetees: number;
  crees: number;
  modifies: number;
  inchanges: number;
  comptesCrees: number;
  anomalies: Anomalie[];
  erreurFatale: string | null;
};

const num = (v: unknown) => Number(v);
const memeValeur = (e: typeof collaborateurs.$inferSelect, l: LigneValide) =>
  e.nom === l.nom && e.prenom === l.prenom && e.email === l.email &&
  e.dateNaissance === l.dateNaissance && e.dateEmbauche === l.dateEmbauche &&
  e.typeContrat === l.typeContrat && e.codeService === l.codeService &&
  e.intitulePoste === l.intitulePoste && e.niveauClassification === l.niveauClassification &&
  num(e.salaireBrutMensuel) === l.salaireBrutMensuel && num(e.tauxTempsTravail) === l.tauxTempsTravail &&
  num(e.soldeCp) === l.soldeCp && num(e.soldeRtt) === l.soldeRtt &&
  e.idManager === l.idManager && e.profilAcces === l.profilAcces &&
  e.niveauFormation === l.niveauFormation && e.competencesCles === l.competencesCles &&
  e.dateFinContrat === l.dateFinContrat;

/**
 * Importe le fichier. Un deuxième import du même fichier met à jour les collaborateurs
 * existants (selon id_collaborateur) au lieu de créer des doublons.
 * Les comptes de connexion sont créés pour les nouveaux collaborateurs avec le mot de passe de démonstration.
 */
export async function importerCollaborateurs(
  db: Db, octets: Uint8Array, nomFichier: string,
  options: { motDePasseInitial: string; idUtilisateur?: number | null },
): Promise<ResumeImport> {
  // Les managers déjà présents dans le SIRH sont connus : un import partiel (nouvelles embauches) ne les signale pas à tort.
  const connus = new Set((await db.select({ id: collaborateurs.idCollaborateur }).from(collaborateurs)).map((c) => c.id));
  const lecture = lireCollaborateurs(octets, connus);
  const resume: ResumeImport = {
    nomFichier, encodage: lecture.encodage, separateur: lecture.separateur,
    lignesLues: lecture.lignesLues, lignesImportees: 0,
    lignesRejetees: lecture.lignesLues - lecture.lignes.length,
    crees: 0, modifies: 0, inchanges: 0, comptesCrees: 0,
    anomalies: lecture.anomalies, erreurFatale: lecture.erreurFatale,
  };
  if (lecture.erreurFatale) {
    await db.insert(lotsImport).values({ nomFichier, lignesLues: 0, lignesRejetees: 0, rapport: resume });
    return resume;
  }

  const hashInitial = await hasherMotDePasse(options.motDePasseInitial);

  await db.transaction(async (tx) => {
    const ids = lecture.lignes.map((l) => l.idCollaborateur);
    const existants = new Map(
      (ids.length ? await tx.select().from(collaborateurs).where(inArray(collaborateurs.idCollaborateur, ids)) : [])
        .map((e) => [e.idCollaborateur, e]),
    );

    for (const l of lecture.lignes) {
      const valeurs = {
        idCollaborateur: l.idCollaborateur, nom: l.nom, prenom: l.prenom, email: l.email,
        dateNaissance: l.dateNaissance, dateEmbauche: l.dateEmbauche, typeContrat: l.typeContrat,
        codeService: l.codeService, intitulePoste: l.intitulePoste, niveauClassification: l.niveauClassification,
        salaireBrutMensuel: String(l.salaireBrutMensuel), tauxTempsTravail: String(l.tauxTempsTravail),
        soldeCp: String(l.soldeCp), soldeRtt: String(l.soldeRtt), idManager: l.idManager,
        profilAcces: l.profilAcces, niveauFormation: l.niveauFormation, competencesCles: l.competencesCles,
        dateFinContrat: l.dateFinContrat,
      };
      const ex = existants.get(l.idCollaborateur);
      if (!ex) {
        await tx.insert(collaborateurs).values(valeurs);
        resume.crees++;
      } else if (memeValeur(ex, l)) {
        resume.inchanges++;
      } else {
        await tx.update(collaborateurs).set({ ...valeurs, modifieLe: sql`now()` }).where(eq(collaborateurs.idCollaborateur, l.idCollaborateur));
        resume.modifies++;
      }
      resume.lignesImportees++;

      // Compte de connexion : un par collaborateur, une adresse e-mail ne sert qu'une fois.
      const aDejaCompte = await tx.select({ id: utilisateurs.id }).from(utilisateurs).where(eq(utilisateurs.idCollaborateur, l.idCollaborateur));
      if (aDejaCompte.length > 0) {
        await tx.update(utilisateurs).set({ role: l.profilAcces }).where(eq(utilisateurs.idCollaborateur, l.idCollaborateur));
        continue;
      }
      const pris = await tx.select({ id: utilisateurs.id }).from(utilisateurs).where(sql`lower(${utilisateurs.email}) = ${l.email.toLowerCase()}`);
      if (pris.length > 0) {
        resume.anomalies.push({
          ligne: l.ligne, idCollaborateur: String(l.idCollaborateur), nom: `${l.prenom} ${l.nom}`,
          colonne: "email", severite: "avertissement",
          message: `Aucun compte de connexion créé : l'adresse « ${l.email} » appartient déjà à un autre compte.`,
        });
        continue;
      }
      await tx.insert(utilisateurs).values({
        idCollaborateur: l.idCollaborateur, email: l.email, motDePasseHash: hashInitial, role: l.profilAcces,
      });
      resume.comptesCrees++;
    }

    resume.anomalies.sort((a, b) => a.ligne - b.ligne);
    await tx.insert(lotsImport).values({
      nomFichier, lignesLues: resume.lignesLues, lignesImportees: resume.lignesImportees,
      lignesRejetees: resume.lignesRejetees, rapport: resume,
    });
    await tx.insert(journalAudit).values({
      idUtilisateur: options.idUtilisateur ?? null, action: "import_csv", objet: nomFichier,
      detail: { crees: resume.crees, modifies: resume.modifies, inchanges: resume.inchanges, rejetees: resume.lignesRejetees },
    });
  });
  return resume;
}
