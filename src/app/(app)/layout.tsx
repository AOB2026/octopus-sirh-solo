import { getGuichetUrl } from "@/lib/api-robot";
import Link from "next/link";
import { exigerSession, type Role } from "@/lib/session";
import { getDb } from "@/db";
import { getDateReference } from "@/lib/parametres";
import { frDate } from "@/lib/gta";
import { alertesPour } from "@/lib/adp-db";
import { compterNonLues } from "@/lib/notifications-db";
import { alertesHabilitations, listerInscriptions } from "@/lib/formation-db";
import { compterNouveaux } from "@/lib/recrutement-db";
import { entretiensATraiter } from "@/lib/performance-db";
import { compterDemandesATraiter } from "@/lib/demandes-admin-db";
import { Icone } from "@/components/icones";
import { BasculeTheme } from "@/components/bascule-theme";
import { MenuLien } from "@/components/menu-lien";
import { deconnexion } from "../actions";

export const dynamic = "force-dynamic";

const LIBELLE = { RH_ADMIN: "Administrateur RH", MANAGER: "Manager", COLLABORATEUR: "Collaborateur" } as const;

type Entree = { href: string; libelle: string; icone: string; roles?: Role[]; pastille?: boolean; compteur?: "formation" | "recrutement" | "performance" | "demandes" };
type Groupe = { titre: string; entrees: Entree[] };

function menu(role: Role): Groupe[] {
  const g: Groupe[] = [
    { titre: "Mon espace", entrees: [
      { href: "/accueil", libelle: "Accueil", icone: "accueil" },
      { href: "/assistant", libelle: "Assistant RH", icone: "bulle" },
      { href: "/collaborateurs", libelle: role === "COLLABORATEUR" ? "Mon dossier" : "Collaborateurs", icone: "personnes" },
      { href: "/absences", libelle: "Absences", icone: "absences" },
      { href: "/cycles", libelle: role === "COLLABORATEUR" ? "Mon cycle horaire" : "Cycles horaires", icone: "calendrier" },
      { href: role === "COLLABORATEUR" ? "/gta/journee" : "/gta", libelle: role === "COLLABORATEUR" ? "Mes temps" : "Temps et activités (GTA)", icone: "calendrier" },
      { href: "/demandes", libelle: "Démarches RH", icone: "dossier", compteur: "demandes" },
      { href: "/calendrier", libelle: "Calendrier", icone: "calendrier" },
      { href: "/organigramme", libelle: "Organigramme", icone: "organigramme" },
    ] },
    { titre: "Pilotage", entrees: [
      { href: "/equipe", libelle: role === "RH_ADMIN" ? "Suivi des absences" : "Mon équipe", icone: "equipe", roles: ["MANAGER", "RH_ADMIN"] },
      { href: "/alertes", libelle: "Alertes", icone: "alertes", roles: ["MANAGER", "RH_ADMIN"], pastille: true },
      { href: "/pilotage", libelle: "Tableau de bord", icone: "effectifs", roles: ["RH_ADMIN"] },
      { href: "/effectifs", libelle: "Effectifs", icone: "effectifs", roles: ["RH_ADMIN"] },
      { href: "/sorties", libelle: "Sorties", icone: "sortie", roles: ["RH_ADMIN"] },
      { href: "/visites", libelle: "Visites médicales", icone: "visites", roles: ["RH_ADMIN"] },
    ] },
    { titre: "Talents", entrees: [
      { href: "/competences", libelle: "Compétences", icone: "personnes", roles: ["RH_ADMIN", "MANAGER"] },
      { href: "/formation", libelle: "Formation", icone: "formation", compteur: "formation" },
      { href: "/performance", libelle: "Entretiens", icone: "entretiens", compteur: "performance" },
      { href: "/recrutement", libelle: "Recrutement", icone: "recrutement", roles: ["RH_ADMIN", "MANAGER"], compteur: "recrutement" },
    ] },
    { titre: "Paie", entrees: [{ href: "/paie", libelle: "Paie", icone: "paie", roles: ["RH_ADMIN"] }] },
    { titre: "Administration", entrees: [
      { href: "/documents", libelle: "Centre de documents", icone: "dossier", roles: ["RH_ADMIN"] },
      { href: "/import", libelle: "Import CSV", icone: "import", roles: ["RH_ADMIN"] },
      { href: "/comptes", libelle: "Comptes", icone: "comptes", roles: ["RH_ADMIN"] },
      { href: "/journal", libelle: "Journal d'activité", icone: "comptes", roles: ["RH_ADMIN"] },
      { href: "/reglages", libelle: "Réglages", icone: "reglages", roles: ["RH_ADMIN"] },
    ] },
  ];
  return g.map((x) => ({ ...x, entrees: x.entrees.filter((e) => !e.roles || e.roles.includes(role)) })).filter((x) => x.entrees.length > 0);
}

export default async function MiseEnPageApp({ children }: { children: React.ReactNode }) {
  const s = await exigerSession();
  const db = await getDb();
  const ref = await getDateReference(db);
  const nbAlertes = s.role === "COLLABORATEUR" ? 0 : (await alertesPour(db, { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }, ref.date)).length;
  const nbNotifs = await compterNonLues(db, s.idUtilisateur);
  const acteurF = { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role };
  // Formation : inscriptions à traiter + habilitations expirées ou à renouveler (managers et RH).
  const nbFormation = s.role === "COLLABORATEUR" ? 0 :
    (await listerInscriptions(db, acteurF)).filter((l) => (l.i.statut === "en_attente_manager" && s.idCollaborateur !== null && l.c.idManager === s.idCollaborateur) || (s.role === "RH_ADMIN" && l.i.statut === "validee_manager" && l.i.idCollaborateur !== s.idCollaborateur)).length
    + (await alertesHabilitations(db, acteurF, ref.date)).length;
  const nbRecrutement = await compterNouveaux(db, acteurF);
  const trait = await entretiensATraiter(db, acteurF);
  const nbPerformance = trait.aConduire.length + trait.aSigner.length;
  const nbDemandes = await compterDemandesATraiter(db, acteurF);
  const guichetUrl = await getGuichetUrl(db);
  const initiales = `${s.prenom[0] ?? ""}${s.nom[0] ?? ""}`.toUpperCase() || "?";
  return (
    <div className="app">
      <a className="lien-evitement" href="#contenu">Aller au contenu</a>
      <input type="checkbox" id="bascule-menu" aria-label="Afficher le menu" />
      <aside className="lateral">
        <Link href="/accueil" className="lateral-marque"><span className="logo" aria-hidden="true">O</span> Octopus</Link>
        <nav aria-label="Navigation principale">
          {menu(s.role).map((g) => (
            <div key={g.titre} style={{ display: "contents" }}>
              <div className="menu-groupe">{g.titre}</div>
              {g.entrees.map((e) => (
                <MenuLien key={e.href} href={e.href}>
                  <Icone nom={e.icone} />
                  <span>{e.libelle}</span>
                  {e.pastille && nbAlertes > 0 && <span className="pastille" aria-label={`${nbAlertes} à traiter`}>{nbAlertes}</span>}
                  {e.compteur === "performance" && nbPerformance > 0 && <span className="compteur-menu" aria-label={`${nbPerformance} à traiter`}>{nbPerformance}</span>}
                  {e.compteur === "recrutement" && nbRecrutement > 0 && <span className="compteur-menu" aria-label={`${nbRecrutement} nouvelle${nbRecrutement > 1 ? "s" : ""} candidature${nbRecrutement > 1 ? "s" : ""}`}>{nbRecrutement}</span>}
                  {e.compteur === "demandes" && nbDemandes > 0 && <span className="compteur-menu" aria-label={`${nbDemandes} demande${nbDemandes > 1 ? "s" : ""} à traiter`}>{nbDemandes}</span>}
                  {e.compteur === "formation" && nbFormation > 0 && <span className="compteur-menu" aria-label={`${nbFormation} à traiter`}>{nbFormation}</span>}
                </MenuLien>
              ))}
            </div>
          ))}
        </nav>
        <div className="lateral-pied">
          {guichetUrl && <><a href={guichetUrl} target="_blank" rel="noopener noreferrer" style={{ color: "inherit", fontWeight: 600 }}>Guichet RH (demandes) ↗</a><br /><br /></>}
          Octopus · SIRH pédagogique<br />Convention IDCC 2216 · données fictives
        </div>
      </aside>
      <label htmlFor="bascule-menu" className="voile-menu" aria-hidden="true" />
      <div className="zone">
        {ref.simulee && <div className="bandeau-simulation" role="status">Date de référence simulée : {frDate(ref.date)}</div>}
        <header className="barre-haut">
          <label htmlFor="bascule-menu" className="icone-bouton menu-burger"><Icone nom="menu" taille={22} /><span className="sr-only">Ouvrir le menu</span></label>
          <form className="recherche-globale" action="/recherche" method="get" role="search">
            <Icone nom="recherche" />
            <input type="search" name="q" placeholder="Rechercher une personne, un poste, un service…" aria-label="Recherche globale" />
          </form>
          <div className="barre-actions">
            <Link href="/notifications" className="icone-bouton" aria-label={nbNotifs > 0 ? `${nbNotifs} notification${nbNotifs > 1 ? "s" : ""} non lue${nbNotifs > 1 ? "s" : ""}` : "Notifications"} title="Notifications">
              <Icone nom="cloche" taille={20} />
              {nbNotifs > 0 && <span className="compteur">{nbNotifs > 99 ? "99+" : nbNotifs}</span>}
            </Link>
            <BasculeTheme />
            <div className="profil-court">
              <span className="avatar" aria-hidden="true">{initiales}</span>
              <div><strong>{s.prenom} {s.nom}</strong><small>{LIBELLE[s.role]}</small></div>
              <Link href="/compte" className="icone-bouton" aria-label="Mon compte" title="Mon compte"><Icone nom="reglages" taille={19} /></Link>
              <form action={deconnexion}><button type="submit" className="icone-bouton" aria-label="Déconnexion" title="Déconnexion" style={{ background: "transparent", color: "var(--texte)", border: "1px solid transparent" }}><Icone nom="sortie" taille={19} /></button></form>
            </div>
          </div>
        </header>
        <span id="contenu" tabIndex={-1} />
        {children}
        <Link href="/assistant" className="bouton-assistant">Une question ? Assistant RH</Link>
      </div>
    </div>
  );
}
