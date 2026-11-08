import { count, eq } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { collaborateurs, formations, formationSessions, formationInscriptions, habilitations, habilitationObtentions } from "@/db/schema";
import { ajouterJours } from "../gta";
import { ajouterMois, estConcerne } from "../formation";
import { prng } from "./prng";

type F = { intitule: string; objectifs: string; h: number; cout: number; organisme: string; type: string; domaine: string; services: string[]; places: number };
const CATALOGUE: F[] = [
  { intitule: "Sauveteur secouriste du travail (SST)", objectifs: "Porter secours à une victime et prévenir les risques dans son environnement de travail.", h: 14, cout: 280, organisme: "Prévention Plus", type: "présentiel", domaine: "Sécurité", services: ["LOG", "VENTES", "ACHAT"], places: 10 },
  { intitule: "Habilitation électrique B0/H0V", objectifs: "Intervenir en sécurité à proximité d'installations électriques.", h: 7, cout: 190, organisme: "Prévention Plus", type: "présentiel", domaine: "Sécurité", services: ["LOG", "IT"], places: 8 },
  { intitule: "CACES R489 : chariots élévateurs", objectifs: "Conduire en sécurité un chariot automoteur de manutention et obtenir l'autorisation de conduite.", h: 21, cout: 620, organisme: "Logistic Formation", type: "présentiel", domaine: "Technique métier", services: ["LOG"], places: 6 },
  { intitule: "Sensibilisation RGPD", objectifs: "Connaître les obligations liées aux données personnelles et les bons réflexes au quotidien.", h: 3.5, cout: 90, organisme: "Campus Digital", type: "distanciel", domaine: "Juridique", services: ["RH", "IT", "COMPTA", "MKT", "JUR", "DIR"], places: 40 },
  { intitule: "Excel avancé : tableaux croisés et formules", objectifs: "Automatiser ses tableaux de suivi et analyser des données avec les tableaux croisés dynamiques.", h: 14, cout: 450, organisme: "Campus Digital", type: "mixte", domaine: "Informatique", services: ["COMPTA", "ACHAT", "MKT", "RH"], places: 14 },
  { intitule: "Management d'équipe : les fondamentaux", objectifs: "Animer une équipe, conduire un entretien, donner du feedback et gérer les conflits.", h: 21, cout: 1200, organisme: "Cabinet Horizon", type: "présentiel", domaine: "Management", services: ["VENTES", "LOG", "IT", "RH"], places: 10 },
  { intitule: "Gestes et postures (PRAP)", objectifs: "Prévenir les troubles musculo-squelettiques liés à l'activité physique.", h: 14, cout: 320, organisme: "Prévention Plus", type: "présentiel", domaine: "Sécurité", services: ["LOG", "VENTES"], places: 12 },
  { intitule: "Techniques de vente et accueil client", objectifs: "Conseiller, argumenter et conclure une vente dans un environnement de grande distribution.", h: 14, cout: 540, organisme: "Retail Académie", type: "présentiel", domaine: "Technique métier", services: ["VENTES", "MKT"], places: 15 },
  { intitule: "Actualités de la paie et de la DSN", objectifs: "Mettre à jour ses connaissances sur les évolutions réglementaires de la paie.", h: 7, cout: 390, organisme: "Institut Paie & Droit", type: "distanciel", domaine: "Juridique", services: ["RH", "COMPTA"], places: 12 },
  { intitule: "Anglais professionnel (niveau intermédiaire)", objectifs: "Communiquer à l'oral et à l'écrit avec des interlocuteurs anglophones.", h: 30, cout: 900, organisme: "Langues & Cie", type: "mixte", domaine: "Langues", services: ["ACHAT", "IT", "DIR", "MKT"], places: 10 },
  { intitule: "Cybersécurité : les bons réflexes", objectifs: "Reconnaître l'hameçonnage et protéger les accès et les données de l'entreprise.", h: 3.5, cout: 120, organisme: "Campus Digital", type: "distanciel", domaine: "Informatique", services: ["RH", "IT", "COMPTA", "MKT", "VENTES", "LOG", "ACHAT", "JUR", "DIR"], places: 60 },
  { intitule: "Gestion du stress et des priorités", objectifs: "Organiser son temps, prioriser et gérer les situations de forte charge.", h: 7, cout: 350, organisme: "Cabinet Horizon", type: "présentiel", domaine: "Management", services: ["VENTES", "RH", "COMPTA"], places: 12 },
];

/** Charge un catalogue, des sessions, des inscriptions et des habilitations de démonstration, relatifs à la date de référence. N'agit que si le catalogue est vide. */
export async function chargerDemoFormation(db: Db, ref: string): Promise<{ charge: boolean }> {
  const [{ n }] = await db.select({ n: count() }).from(formations);
  if (Number(n) > 0) return { charge: false };
  const alea = prng(8);
  const personnes = await db.select({ id: collaborateurs.idCollaborateur, service: collaborateurs.codeService, poste: collaborateurs.intitulePoste, idManager: collaborateurs.idManager, role: collaborateurs.profilAcces })
    .from(collaborateurs).where(eq(collaborateurs.statut, "en_poste"));
  personnes.sort((a, b) => a.id - b.id);
  const decalages = [-120, -45, 18, 52];
  let rang = 0;
  for (const c of CATALOGUE) {
    const [f] = await db.insert(formations).values({ intitule: c.intitule, objectifs: c.objectifs, dureeHeures: String(c.h), coutUnitaire: String(c.cout), organisme: c.organisme, typeFormation: c.type, domaine: c.domaine, statut: "En cours" }).returning({ id: formations.id });
    const pool = personnes.filter((p) => c.services.includes(p.service));
    for (const [k, d] of decalages.entries()) {
      if (k >= 2 && rang % 2 === 1 && k === 3) continue; // toutes les formations n'ont pas 4 sessions
      const debut = ajouterJours(ref, d + (rang % 5) * 3), jours = Math.max(1, Math.ceil(c.h / 7)), fin = ajouterJours(debut, jours - 1);
      const [s] = await db.insert(formationSessions).values({ idFormation: f.id, dateDebut: debut, dateFin: fin, lieu: c.type === "distanciel" ? "Classe virtuelle" : k % 2 ? "Siège, salle Atlantique" : "Centre de formation partenaire", places: c.places }).returning({ id: formationSessions.id });
      const passee = d < 0, nbMax = Math.min(c.places, Math.max(2, Math.round(pool.length * (passee ? 0.4 : 0.25))));
      const choisis = pool.filter(() => alea() < 0.5).slice(0, nbMax);
      for (const [i, p] of choisis.entries()) {
        let statut = "confirmee";
        if (!passee) statut = i % 7 === 3 && p.idManager !== null ? "en_attente_manager" : i % 7 === 5 ? "validee_manager" : "confirmee";
        if (!passee && i % 11 === 10) statut = "refusee";
        await db.insert(formationInscriptions).values({ idSession: s.id, idCollaborateur: p.id, statut, motif: statut === "refusee" ? "Budget du trimestre atteint, à reporter" : null });
      }
    }
    rang++;
  }
  const HAB = [
    { nom: "SST (sauveteur secouriste du travail)", mois: 24, services: "LOG,VENTES,ACHAT", postes: null as string | null },
    { nom: "Habilitation électrique B0/H0V", mois: 36, services: "LOG", postes: "technicien,maintenance" },
    { nom: "CACES R489 (chariots élévateurs)", mois: 60, services: null as string | null, postes: "cariste,magasinier,préparateur,logisticien" },
    { nom: "Sensibilisation RGPD", mois: 24, services: "RH,IT,COMPTA,MKT,JUR,DIR", postes: null as string | null },
  ];
  for (const h of HAB) {
    const [x] = await db.insert(habilitations).values({ nom: h.nom, dureeValiditeMois: h.mois, services: h.services, postes: h.postes }).returning({ id: habilitations.id });
    for (const p of personnes) {
      if (!estConcerne({ services: h.services, postes: h.postes }, { codeService: p.service, intitulePoste: p.poste })) continue;
      const r = alea(); if (r < 0.12) continue; // non obtenue
      const age = Math.round(alea() * h.mois * 1.12), jours = Math.round(alea() * 25);
      const obt = ajouterJours(ajouterMois(ref, -age), -jours);
      await db.insert(habilitationObtentions).values({ idHabilitation: x.id, idCollaborateur: p.id, dateObtention: obt, dateExpiration: ajouterMois(obt, h.mois) });
    }
  }
  return { charge: true };
}
