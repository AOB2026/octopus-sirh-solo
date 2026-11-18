"use server";
import { redirect } from "next/navigation";
import { sql, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { utilisateurs, journalAudit } from "@/db/schema";
import { verifierMotDePasse } from "@/lib/password";
import { ouvrirSession, fermerSession, exigerRole } from "@/lib/session";
import { compteVerrouille } from "@/lib/compte-db";
import { importerCollaborateurs, type ResumeImport } from "@/lib/import-db";

export type EtatConnexion = { erreur?: string };

export async function connexion(_: EtatConnexion, form: FormData): Promise<EtatConnexion> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const mdp = String(form.get("motDePasse") ?? "");
  const MESSAGE = "Adresse e-mail ou mot de passe incorrect.";
  if (!email || !mdp) return { erreur: MESSAGE };

  const db = await getDb();
  if (await compteVerrouille(db, email)) {
    await new Promise((r) => setTimeout(r, 400));
    return { erreur: "Trop de tentatives. Réessayez dans 15 minutes." };
  }
  const [u] = await db.select().from(utilisateurs).where(sql`lower(${utilisateurs.email}) = ${email}`);
  const ok = u && u.actif && (await verifierMotDePasse(mdp, u.motDePasseHash));
  if (!ok) {
    await new Promise((r) => setTimeout(r, 400)); // ralentit les essais répétés
    await db.insert(journalAudit).values({ idUtilisateur: u?.id ?? null, action: "connexion_echec", objet: email });
    return { erreur: MESSAGE };
  }
  await ouvrirSession(u.id);
  await db.insert(journalAudit).values({ idUtilisateur: u.id, action: "connexion" });
  redirect("/accueil");
}

/** Comptes de démonstration accessibles par raccourci sur la page de connexion (désactivables : DEMO_RACCOURCIS=0). */
export const raccourcisActifs = async () => process.env.DEMO_RACCOURCIS !== "0";
const DEMO: Record<string, string> = { rh: "m.durand@entreprise.fr", manager: "a.francois@entreprise.fr", salarie: "j.noel@entreprise.fr" };
export async function connexionDemo(_: EtatConnexion, form: FormData): Promise<EtatConnexion> {
  if (!(await raccourcisActifs())) return { erreur: "Les raccourcis de démonstration sont désactivés." };
  const email = DEMO[String(form.get("profil") ?? "")];
  if (!email) return { erreur: "Profil de démonstration inconnu." };
  const db = await getDb();
  const [u] = await db.select().from(utilisateurs).where(sql`lower(${utilisateurs.email}) = ${email}`);
  if (!u || !u.actif) return { erreur: "Compte de démonstration indisponible." };
  await ouvrirSession(u.id);
  await db.insert(journalAudit).values({ idUtilisateur: u.id, action: "connexion_demo", objet: email });
  redirect("/accueil");
}

export async function deconnexion() {
  await fermerSession();
  redirect("/login");
}

export type EtatImport = { resume?: ResumeImport; erreur?: string };

export async function importer(_: EtatImport, form: FormData): Promise<EtatImport> {
  const s = await exigerRole("RH_ADMIN"); // vérifié côté serveur, quel que soit l'écran
  const fichier = form.get("fichier");
  if (!(fichier instanceof File) || fichier.size === 0) return { erreur: "Choisissez un fichier CSV avant de lancer l'import." };
  if (fichier.size > 1_000_000) return { erreur: "Le fichier dépasse 1 Mo." };
  const db = await getDb();
  const resume = await importerCollaborateurs(db, new Uint8Array(await fichier.arrayBuffer()), fichier.name, {
    motDePasseInitial: process.env.DEMO_PASSWORD ?? "Octopus!2026",
    idUtilisateur: s.idUtilisateur,
  });
  return { resume };
}
