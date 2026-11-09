import { and, asc, eq, gte } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { collaborateurs, demandesAbsence, journalAudit } from "@/db/schema";
import type { Session } from "./session";
import { peutVoirSalaire, porteeCollaborateurs } from "./droits";
import { ajouterJours } from "./gta";
import { tableauDirection } from "./pilotage-db";
import type { FeuilleExport } from "./xlsx";

export const TYPES_EXPORT = ["collaborateurs", "absences", "pilotage"] as const;
export type TypeExport = (typeof TYPES_EXPORT)[number];
export const TITRES_EXPORT: Record<TypeExport, string> = { collaborateurs: "Liste des collaborateurs", absences: "Absences sur 12 mois", pilotage: "Tableau de bord direction" };

/** Données exportables, toujours restreintes à la portée de l'utilisateur (RH : tout ; manager : son équipe ; collaborateur : lui-même). */
export async function donneesExport(db: Db, s: Session, type: TypeExport, ref: string): Promise<FeuilleExport[] | null> {
  const acteur = { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role };
  const rh = s.role === "RH_ADMIN";
  let feuilles: FeuilleExport[] | null = null;

  if (type === "collaborateurs") {
    const l = await db.select().from(collaborateurs).where(porteeCollaborateurs(s)).orderBy(asc(collaborateurs.nom), asc(collaborateurs.prenom));
    const noms = new Map(l.map((c) => [c.idCollaborateur, `${c.prenom} ${c.nom}`]));
    const colonnes: FeuilleExport["colonnes"] = [
      { titre: "Matricule", cle: "id", largeur: 10, format: "entier" }, { titre: "Nom", cle: "nom", largeur: 16 }, { titre: "Prénom", cle: "prenom", largeur: 16 },
      { titre: "Service", cle: "service", largeur: 10 }, { titre: "Poste", cle: "poste", largeur: 28 }, { titre: "Contrat", cle: "contrat", largeur: 12 },
      { titre: "Classification", cle: "classification", largeur: 14 }, { titre: "Embauche", cle: "embauche", largeur: 12 }, { titre: "Fin de contrat", cle: "fin", largeur: 12 },
      { titre: "Manager", cle: "manager", largeur: 20 },
    ];
    if (rh) colonnes.push({ titre: "Salaire brut mensuel", cle: "salaire", largeur: 16, format: "euro" });
    feuilles = [{ nom: "Collaborateurs", colonnes, lignes: l.map((c) => ({
      id: c.idCollaborateur, nom: c.nom, prenom: c.prenom, service: c.codeService, poste: c.intitulePoste, contrat: c.typeContrat, classification: c.niveauClassification,
      embauche: c.dateEmbauche, fin: c.dateFinContrat, manager: c.idManager ? noms.get(c.idManager) ?? "" : "",
      ...(peutVoirSalaire(s, c.idCollaborateur) && rh ? { salaire: Number(c.salaireBrutMensuel) } : {}),
    })) }];
  } else if (type === "absences") {
    const l = await db.select({ d: demandesAbsence, nom: collaborateurs.nom, prenom: collaborateurs.prenom, service: collaborateurs.codeService })
      .from(demandesAbsence).innerJoin(collaborateurs, eq(collaborateurs.idCollaborateur, demandesAbsence.idCollaborateur))
      .where(and(porteeCollaborateurs(s), gte(demandesAbsence.dateFin, ajouterJours(ref, -365)))).orderBy(asc(demandesAbsence.dateDebut));
    feuilles = [{ nom: "Absences", colonnes: [
      { titre: "Matricule", cle: "id", largeur: 10, format: "entier" }, { titre: "Nom", cle: "nom", largeur: 16 }, { titre: "Prénom", cle: "prenom", largeur: 16 }, { titre: "Service", cle: "service", largeur: 10 },
      { titre: "Type", cle: "type", largeur: 20 }, { titre: "Début", cle: "debut", largeur: 12 }, { titre: "Fin", cle: "fin", largeur: 12 }, { titre: "Jours", cle: "jours", largeur: 8, format: "decimal" }, { titre: "Statut", cle: "statut", largeur: 12 },
    ], lignes: l.map((x) => ({
      id: x.d.idCollaborateur, nom: x.nom, prenom: x.prenom, service: x.service,
      // la nature médicale d'une absence n'est visible que des RH et de l'intéressé
      type: x.d.type === "Maladie" && !rh && x.d.idCollaborateur !== s.idCollaborateur ? "Absence" : x.d.type,
      debut: x.d.dateDebut, fin: x.d.dateFin, jours: Number(x.d.jours), statut: x.d.statut,
    })) }];
  } else {
    const p = await tableauDirection(db, acteur, ref);
    if (!p) return null;
    feuilles = [
      { nom: "Indicateurs mensuels", colonnes: [
        { titre: "Mois", cle: "mois", largeur: 10 }, { titre: "Effectif", cle: "effectif", format: "entier" }, { titre: "Entrées", cle: "entrees", format: "entier" }, { titre: "Sorties", cle: "sorties", format: "entier" },
        { titre: "Jours d'absence", cle: "jours", format: "decimal" }, { titre: "Absentéisme", cle: "abs", format: "pourcent" }, { titre: "Masse salariale brute", cle: "masse", largeur: 20, format: "euro" },
      ], lignes: p.serie.map((x) => ({ mois: x.cle, effectif: x.effectif, entrees: x.entrees, sorties: x.sorties, jours: Math.round(x.jourAbsence * 10) / 10, abs: x.absenteisme, masse: x.masse })) },
      { nom: "Par service", colonnes: [
        { titre: "Service", cle: "service", largeur: 12 }, { titre: "Effectif", cle: "n", format: "entier" }, { titre: "Masse brute mensuelle", cle: "masse", largeur: 20, format: "euro" },
        { titre: "Âge moyen", cle: "age", format: "decimal" }, { titre: "Ancienneté (ans)", cle: "anc", format: "decimal" }, { titre: "Absentéisme", cle: "abs", format: "pourcent" }, { titre: "Départs 12 mois", cle: "dep", format: "entier" },
      ], lignes: p.parService.map((g) => ({ service: g.cle, n: g.n, masse: g.masse, age: g.age, anc: g.anciennete, abs: g.absenteisme, dep: g.departs })) },
    ];
  }
  if (feuilles) await db.insert(journalAudit).values({ idUtilisateur: s.idUtilisateur, action: "export", objet: type, detail: { lignes: feuilles.reduce((n, f) => n + f.lignes.length, 0) } });
  return feuilles;
}
