// Réinitialisation unique des mots de passe de démonstration, par profil (une seule fois par déploiement de base).
// Seules les empreintes (scrypt) figurent ici, jamais les mots de passe eux-mêmes.
import { eq } from "drizzle-orm";
import { journalAudit, parametres, utilisateurs } from "../src/db/schema";

const EMPREINTES: Record<string, string> = {
  RH_ADMIN: "scrypt$XDt6ZmY/LENC5fe+TDBfLA==$McQr5S3bpvVLYAHVDh8Sd8J15cgVRO5QjglKJHvLXhY=",
  MANAGER: "scrypt$tTW2h/sNg3VimLrAJedXOA==$XDqW3PWhnpVYpu7o+wLXTMwUbd7BH9ivmRQ3WI29B4Y=",
  COLLABORATEUR: "scrypt$W9Dy2ASwPpK0omh9qyS+pg==$EAG84y3xIwdinA12cj68wOV0Pemt6eCMP47trPFxTWQ=",
};
const MARQUEUR = "reinit_mdp_demo_2026_11";

export async function appliquerMotsDePasseDemo(db: any): Promise<boolean> {
  const [deja] = await db.select().from(parametres).where(eq(parametres.cle, MARQUEUR));
  if (deja) return false;
  const comptes = await db.select({ id: utilisateurs.id, email: utilisateurs.email, role: utilisateurs.role }).from(utilisateurs);
  for (const c of comptes) {
    const hash = EMPREINTES[c.role];
    if (!hash) continue;
    await db.update(utilisateurs).set({ motDePasseHash: hash, mdpAChanger: false }).where(eq(utilisateurs.id, c.id));
    await db.insert(journalAudit).values({ idUtilisateur: null, action: "compte_debloque", objet: c.email.toLowerCase(), detail: { origine: "reinit_mdp_demo" } });
  }
  await db.insert(parametres).values({ cle: MARQUEUR, valeur: new Date().toISOString(), description: "Réinitialisation unique des mots de passe de démonstration par profil" });
  return true;
}
