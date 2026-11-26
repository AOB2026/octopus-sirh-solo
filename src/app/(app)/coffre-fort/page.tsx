import Link from "next/link";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { coffreDocuments, infosPersonnelles } from "@/db/schema";
import { exigerSession } from "@/lib/session";
import { compteDe, statsCoffre } from "@/lib/coffre-db";
import { FormulaireAction } from "@/components/formulaire-action";
import { activerAction, deposerTousAction, synchroniserAction } from "./actions";

export const dynamic = "force-dynamic";

/** Accès au coffre-fort numérique depuis le portail (lot 52). Le coffre est un service distinct : identifiants personnels, accès après le départ. */
export default async function CoffreFort() {
  const s = await exigerSession(), db = await getDb();
  const compte = s.idCollaborateur !== null ? await compteDe(db, s.idCollaborateur) : null;
  const [ip] = s.idCollaborateur !== null ? await db.select().from(infosPersonnelles).where(eq(infosPersonnelles.idCollaborateur, s.idCollaborateur)) : [];
  const nb = compte ? (await db.select({ id: coffreDocuments.id }).from(coffreDocuments).where(eq(coffreDocuments.idCompte, compte.id))).length : 0;
  const stats = s.role === "RH_ADMIN" ? await statsCoffre(db) : null;
  return (
    <main>
      <h1>Coffre-fort numérique</h1>
      <p className="sous-titre">Un espace personnel et sécurisé, <strong>séparé du SIRH</strong>, où sont déposés vos bulletins de paie, contrats et suivi des visites médicales. Vous vous y connectez avec votre <strong>e-mail personnel</strong> : vous gardez l&apos;accès après votre départ de l&apos;entreprise.</p>
      {s.idCollaborateur !== null && (
        <section className="carte" aria-labelledby="t-direct">
          <h2 id="t-direct">Accès direct</h2>
          <p>Vous êtes connecté(e) au portail : ouvrez votre coffre sans ressaisir d&apos;identifiant. Vous y trouvez vos bulletins de paie, leur <strong>version expliquée</strong> (une page « Comprendre mon bulletin » en langage simple), vos contrats et attestations.</p>
          <p className="boutons"><a className="bouton" href="/coffre/acces-direct" target="_blank" rel="noopener">Ouvrir mon coffre-fort ↗</a></p>
          {compte && <p className="discret">{`${nb} document(s) · dernier accès : ${compte.dernierAcces ? compte.dernierAcces.toLocaleString("fr-FR", { timeZone: "Europe/Paris" }) : "jamais"}`}</p>}
        </section>
      )}
      {s.idCollaborateur !== null && (!compte?.motDePasseHash ? (
        <section className="carte" aria-labelledby="t-activer">
          <h2 id="t-activer">Garder l&apos;accès après mon départ</h2>
          <p className="discret">Choisissez un identifiant personnel (votre e-mail personnel) et un mot de passe : vous pourrez vous connecter au coffre même sans compte sur le portail RH.</p>
          <FormulaireAction action={activerAction} bouton={compte?.jetonInvitation ? "Renvoyer l'invitation" : "Recevoir mon lien d'activation"} className="formulaire">
            <label>Mon e-mail personnel<input type="email" name="email" required defaultValue={compte && !compte.email.endsWith("@coffre.nereis.fr") ? compte.email : ip?.emailPerso ?? ""} autoComplete="email" /></label>
          </FormulaireAction>
          {compte?.jetonInvitation && (
            <div className="courriel-simule carte">
              <p><strong>À :</strong> {compte.email}<br /><strong>Objet :</strong> Activez votre coffre-fort numérique</p>
              <p>Bonjour, choisissez votre mot de passe personnel pour accéder à vos documents RH, à tout moment, même après votre départ.</p>
              <p><Link href={`/coffre/activer/${compte.jetonInvitation}`} className="lien-activation">Activer mon coffre-fort</Link> (lien valable 7 jours)</p>
              <p className="discret">E-mail simulé : aucun envoi réel dans ce projet pédagogique.</p>
            </div>
          )}
        </section>
      ) : (
        <section className="carte" aria-labelledby="t-mon">
          <h2 id="t-mon">Accès personnel activé</h2>
          <p>{`Identifiant personnel : ${compte.email}`}</p>
          <p><a href="/coffre" target="_blank" rel="noopener">Page de connexion du coffre-fort (après votre départ) ↗</a></p>
          <FormulaireAction action={synchroniserAction} bouton="Déposer mes nouveaux documents" secondaire className="formulaire"><p className="discret">Les nouveaux bulletins et contrats sont aussi déposés par la RH après chaque paie.</p></FormulaireAction>
        </section>
      ))}
      {stats && (
        <section className="carte" aria-labelledby="t-rh">
          <h2 id="t-rh">Pilotage RH</h2>
          <p>{stats.actives} coffre(s) activé(s) · {stats.invitations} invitation(s) en attente.</p>
          <FormulaireAction action={deposerTousAction} bouton="Déposer les documents dans tous les coffres" secondaire className="formulaire"><p className="discret">À lancer après la clôture de la paie : chaque coffre activé reçoit une copie des nouveaux bulletins, contrats et attestations.</p></FormulaireAction>
        </section>
      )}
    </main>
  );
}
