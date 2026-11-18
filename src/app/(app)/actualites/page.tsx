import Link from "next/link";
import { desc, lte } from "drizzle-orm";
import { getDb } from "@/db";
import { actualites } from "@/db/schema";
import { exigerSession } from "@/lib/session";
import { getDateReference } from "@/lib/parametres";
import { frDate } from "@/lib/gta";
import { ABONNEMENTS, lirePreferences, type Abonnement } from "@/lib/preferences";
import { FormulaireAction } from "@/components/formulaire-action";
import { publierActualiteAction } from "../actualites-actions";

export const dynamic = "force-dynamic";

/** Actualités internes (lot 45). Chacun voit tout ici ; le volet droit n'affiche que ses abonnements. */
export default async function Actualites() {
  const s = await exigerSession(), db = await getDb(), ref = (await getDateReference(db)).date;
  const prefs = await lirePreferences(db, s.idUtilisateur);
  const liste = await db.select().from(actualites).where(lte(actualites.publieLe, ref)).orderBy(desc(actualites.publieLe), desc(actualites.id));
  return (
    <main>
      <h1>Actualités internes</h1>
      <p className="sous-titre">Vos abonnements : {prefs.abonnements.length ? prefs.abonnements.map((a) => ABONNEMENTS[a]).join(", ") : "aucun"}. <Link href="/compte">Modifier mes alertes</Link></p>
      <ul className="liste-actus">
        {liste.map((a) => (
          <li key={a.id} className="carte">
            <span className="etiquette">{ABONNEMENTS[a.theme as Abonnement] ?? a.theme}</span>
            <h2><Link href={`/actualites/${a.id}`}>{a.titre}</Link></h2>
            <p>{a.resume}</p>
            <p className="discret">Publié le {frDate(a.publieLe)}{a.dateEvenement ? ` · événement le ${frDate(a.dateEvenement)}` : ""}</p>
          </li>
        ))}
      </ul>
      {liste.length === 0 && <p>Aucune actualité publiée.</p>}
      {s.role === "RH_ADMIN" && (
        <section aria-labelledby="t-publier">
          <h2 id="t-publier">Publier une actualité</h2>
          <FormulaireAction action={publierActualiteAction} bouton="Publier" vider>
            <label>Thème<select name="theme" defaultValue="actualites"><option value="actualites">{ABONNEMENTS.actualites}</option><option value="seminaires">{ABONNEMENTS.seminaires}</option><option value="securite">{ABONNEMENTS.securite}</option></select></label>
            <label>Titre<input name="titre" required minLength={5} maxLength={120} /></label>
            <label>Résumé (affiché dans le volet)<input name="resume" required minLength={5} maxLength={200} /></label>
            <label>Texte complet<textarea name="contenu" rows={4} maxLength={5000} /></label>
            <label>Date de l&apos;événement (facultatif)<input type="date" name="dateEvenement" /></label>
          </FormulaireAction>
          <p className="discret">Les formations et les postes internes apparaissent automatiquement depuis leurs modules.</p>
        </section>
      )}
    </main>
  );
}
