import { etatMobilite } from "@/lib/mobilite-db";
import { MODES, type Mode } from "@/lib/mobilite";
import Link from "next/link";
import { and, eq, ne, or, inArray } from "drizzle-orm";
import { exigerSession } from "@/lib/session";
import { getDb } from "@/db";
import { collaborateurs, infosPersonnelles, utilisateurs } from "@/db/schema";
import { lirePreferences } from "@/lib/preferences";
import { frDate } from "@/lib/gta";

export const dynamic = "force-dynamic";
type C = typeof collaborateurs.$inferSelect;
const Carte = ({ c, role }: { c: Pick<C, "idCollaborateur" | "prenom" | "nom" | "intitulePoste" | "email" | "codeService">; role?: string }) => (
  <li className="carte-personne"><Link href={`/collaborateurs/${c.idCollaborateur}`}><strong>{c.prenom} {c.nom}</strong></Link>{role && <span className="badge">{role}</span>}<br /><span className="sous-titre">{c.intitulePoste} · {c.codeService}</span><br /><a href={`mailto:${c.email}`}>{c.email}</a></li>
);

/** Mon profil (lot 43) : données personnelles, contacts RH, manager, équipe. */
export default async function Profil() {
  const s = await exigerSession(), db = await getDb();
  const prefs = await lirePreferences(db, s.idUtilisateur);
  if (s.idCollaborateur === null) return <main><h1>Mon profil</h1><p>Compte sans dossier salarié rattaché.</p><p><Link href="/compte">Paramètres</Link></p></main>;
  const [c] = await db.select().from(collaborateurs).where(eq(collaborateurs.idCollaborateur, s.idCollaborateur));
  const [ip] = await db.select().from(infosPersonnelles).where(eq(infosPersonnelles.idCollaborateur, s.idCollaborateur));
  const [manager] = c.idManager ? await db.select().from(collaborateurs).where(eq(collaborateurs.idCollaborateur, c.idManager)) : [];
  const equipe = await db.select().from(collaborateurs).where(and(ne(collaborateurs.idCollaborateur, c.idCollaborateur), c.idManager ? or(eq(collaborateurs.idManager, c.idManager), eq(collaborateurs.idManager, c.idCollaborateur)) : eq(collaborateurs.idManager, c.idCollaborateur)));
  const rhIds = (await db.select({ id: utilisateurs.idCollaborateur }).from(utilisateurs).where(and(eq(utilisateurs.role, "RH_ADMIN"), eq(utilisateurs.actif, true)))).map((x) => x.id).filter((x): x is number => x !== null);
  const rh = rhIds.length ? (await db.select().from(collaborateurs).where(inArray(collaborateurs.idCollaborateur, rhIds))).filter((x) => !x.dateSortie).slice(0, 4) : [];
  const mob = await etatMobilite(db, c.idCollaborateur);
  const directs = equipe.filter((x) => x.idManager === c.idCollaborateur), collegues = equipe.filter((x) => x.idManager !== c.idCollaborateur && !x.dateSortie);
  return (
    <main>
      <div className="profil-entete carte">
        {prefs.photo ? <img src={prefs.photo} alt="" className="profil-photo" /> : <span className="avatar profil-photo" aria-hidden="true">{`${c.prenom[0]}${c.nom[0]}`}</span>}
        <div><h1>{c.prenom} {ip?.nomUsage ? `${ip.nomUsage} (née ${c.nom})` : c.nom}</h1><p className="sous-titre">{c.intitulePoste} · {c.codeService} · matricule {c.idCollaborateur}</p>
          <p className="boutons"><Link href="/compte">Paramètres (langue, photo, alertes)</Link><Link href={`/collaborateurs/${c.idCollaborateur}`}>Mon dossier complet</Link><Link href="/demandes/declarations">Déclarer un changement</Link><Link href="/reglement-interieur">Règlement intérieur</Link></p></div>
      </div>
      <div className="cartes-gta">
        <section className="carte" aria-labelledby="t-perso"><h2 id="t-perso">Mes données personnelles</h2>
          <dl className="fiche">
            <div><dt>E-mail professionnel</dt><dd>{c.email}</dd></div>
            <div><dt>Date de naissance</dt><dd>{frDate(c.dateNaissance)}</dd></div>
            <div><dt>Adresse</dt><dd>{ip?.adresse ? `${ip.adresse}, ${ip.codePostal ?? ""} ${ip.ville ?? ""}` : "Non renseignée"}</dd></div>
            <div><dt>Téléphone</dt><dd>{ip?.telephone ?? "Non renseigné"}</dd></div>
            <div><dt>E-mail personnel</dt><dd>{ip?.emailPerso ?? "Non renseigné"}</dd></div>
            <div><dt>Situation familiale</dt><dd>{ip?.situationFamiliale ?? "Non renseignée"}{ip?.enfants ? ` · ${ip.enfants} enfant(s)` : ""}</dd></div>
            <div><dt>Contrat</dt><dd>{c.typeContrat} depuis le {frDate(c.dateEmbauche)} · {Math.round(Number(c.tauxTempsTravail) * 100)} %</dd></div>
            <div><dt>Mode de déplacement</dt><dd>{mob.valide ? <>{MODES[mob.valide.mode as Mode]?.libelle} · prime {Number(mob.valide.montantMensuel).toLocaleString("fr-FR", { minimumFractionDigits: 2 })} € par mois</> : "Non déclaré"}{mob.enAttente && <> · en attente : {MODES[mob.enAttente.mode as Mode]?.libelle}</>} · <Link href="/mobilite">{mob.valide ? "modifier" : "choisir"}</Link></dd></div>
          </dl>
          <p className="sous-titre">Une donnée a changé ? Faites une déclaration dans « Démarches RH » : la RH la valide puis met votre dossier à jour.</p>
        </section>
        <section className="carte" aria-labelledby="t-rh"><h2 id="t-rh">Mes contacts RH</h2>
          <ul className="liste-personnes">{rh.map((x) => <Carte key={x.idCollaborateur} c={x} role="RH" />)}</ul>
          <p className="boutons"><Link href="/demandes">Démarches RH</Link><Link href="/assistant">Poser une question à Octo</Link></p>
        </section>
        <section className="carte" aria-labelledby="t-man"><h2 id="t-man">Mon manager</h2>
          {manager ? <ul className="liste-personnes"><Carte c={manager} role="Manager" /></ul> : <p>Aucun manager renseigné.</p>}
        </section>
        <section className="carte" aria-labelledby="t-eq"><h2 id="t-eq">Mon équipe</h2>
          {directs.length > 0 && <><h3>Mes collaborateurs directs ({directs.length})</h3><ul className="liste-personnes">{directs.map((x) => <Carte key={x.idCollaborateur} c={x} />)}</ul></>}
          {collegues.length > 0 ? <><h3>Mes collègues ({collegues.length})</h3><ul className="liste-personnes">{collegues.slice(0, 30).map((x) => <Carte key={x.idCollaborateur} c={x} />)}</ul></> : !directs.length && <p>Aucun collègue rattaché au même manager.</p>}
        </section>
      </div>
    </main>
  );
}
