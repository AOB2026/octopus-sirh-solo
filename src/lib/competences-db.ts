import { and, eq, ne } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { collaborateurs, offres } from "@/db/schema";
import type { Session } from "./session";
import { porteeCollaborateurs } from "./droits";
import { cartographie, correspondances, lireCompetences, procheRetraite, type Personne } from "./competences";

export async function personnesAvecCompetences(db: Db, s: Session): Promise<Personne[]> {
  const l = await db.select().from(collaborateurs).where(and(porteeCollaborateurs(s), ne(collaborateurs.statut, "sorti")));
  return l.map((c) => ({ id: c.idCollaborateur, nom: c.nom, prenom: c.prenom, service: c.codeService, poste: c.intitulePoste, dateNaissance: c.dateNaissance, competences: lireCompetences(c.competencesCles) }));
}

/** Vue GPEC : cartographie dans la portée de l'utilisateur ; l'âge (risque retraite) n'est exploité que pour les RH. */
export async function gpec(db: Db, s: Session, ref: string) {
  const rh = s.role === "RH_ADMIN";
  const p = await personnesAvecCompetences(db, s);
  const carto = cartographie(p, ref, rh);
  const ouvertes = await db.select().from(offres).where(eq(offres.statut, "Publiée"));
  // Mobilité interne : seuls les RH voient les propositions nominatives (candidats internes potentiels).
  const offresVue = ouvertes.map((o) => {
    const requises = lireCompetences(o.competences);
    const internes = rh ? correspondances(requises, p).slice(0, 5) : [];
    return { id: o.id, intitule: o.intitule, service: o.codeService, requises, internes };
  });
  return { personnes: p.length, ...carto, retraite: rh ? procheRetraite(p, ref) : [], offres: offresVue, rh };
}
