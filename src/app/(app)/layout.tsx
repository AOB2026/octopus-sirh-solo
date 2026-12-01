import { getGuichetUrl } from "@/lib/api-robot";
import Link from "next/link";
import { MenuLateral } from "@/components/menu-lateral";
import { Octo } from "@/components/octo";
import { VoletDroit } from "@/components/volet-droit";
import { TraducteurPages } from "@/components/traducteur-pages";
import { BandeauRgpd } from "@/components/bandeau-rgpd";
import { construireVolet } from "@/lib/volet-db";
import { SUGGESTIONS } from "@/lib/assistant";
import { lirePreferences } from "@/lib/preferences";
import { t } from "@/lib/i18n";
import { exigerSession, type Role } from "@/lib/session";
import { getDb } from "@/db";
import { getDateReference, getEntreprise } from "@/lib/parametres";
import { frDate } from "@/lib/gta";
import { alertesPour } from "@/lib/adp-db";
import { compterNonLues } from "@/lib/notifications-db";
import { alertesHabilitations, listerInscriptions } from "@/lib/formation-db";
import { compterNouveaux } from "@/lib/recrutement-db";
import { entretiensATraiter } from "@/lib/performance-db";
import { compterDemandesATraiter } from "@/lib/demandes-admin-db";
import { compterDeclarations } from "@/lib/declarations-db";
import { Icone } from "@/components/icones";
import { BasculeTheme } from "@/components/bascule-theme";
import { BasculeLateral } from "@/components/bascule-lateral";
import { deconnexion } from "../actions";

export const dynamic = "force-dynamic";

const LIBELLE = { RH_ADMIN: "Administrateur RH", MANAGER: "Manager", COLLABORATEUR: "Collaborateur" } as const;

type Sous = { href: string; libelle: string; roles?: Role[] };
type Entree = { href: string; libelle: string; icone: string; roles?: Role[]; pastille?: boolean; compteur?: "formation" | "recrutement" | "performance" | "demandes"; sous?: Sous[] };
type Groupe = { id: string; titre: string; icone: string; entrees: Entree[] };
const RM: Role[] = ["RH_ADMIN", "MANAGER"], R: Role[] = ["RH_ADMIN"];

/** Menu en arbre (lot 68) : domaines du SIRH → fonctionnalités → sous-pages, filtrés selon le rôle. */
function menu(role: Role): Groupe[] {
  const collab = role === "COLLABORATEUR";
  const g: Groupe[] = [
    { id: "espace", titre: "Portail RH", icone: "accueil", entrees: [
      { href: "/accueil", libelle: "Accueil", icone: "accueil" },
      { href: "/assistant", libelle: "Octo (assistant RH)", icone: "bulle" },
      { href: "/mon-dossier", libelle: "Mon dossier", icone: "personnes" },
      { href: "/demandes", libelle: "Démarches RH", icone: "dossier", compteur: "demandes", sous: [{ href: "/demandes", libelle: "Mes démarches" }, { href: "/demandes/declarations", libelle: "Valider les déclarations", roles: R }] },
      { href: "/rendez-vous", libelle: "Rendez-vous", icone: "calendrier" },
      { href: "/calendrier", libelle: "Calendrier", icone: "calendrier" },
      { href: "/organigramme", libelle: "Organigramme", icone: "organigramme" },
      { href: "/actualites", libelle: "Actualités", icone: "cloche" },
    ] },
    { id: "adp", titre: "Administration du personnel", icone: "dossier", entrees: [
      { href: "/collaborateurs", libelle: "Collaborateurs", icone: "personnes", roles: RM },
      { href: "/entree", libelle: "Entrées", icone: "recrutement", roles: RM, sous: role === "RH_ADMIN" ? [{ href: "/entree", libelle: "Codes Emploi" }, { href: "/entree?vue=positions", libelle: "Codes Positions" }, { href: "/entree?vue=pourvoir", libelle: "Positions à pourvoir" }, { href: "/entree?vue=grille", libelle: "Grille Rémunération" }, { href: "/entree?vue=contrats", libelle: "Contrats" }] : undefined },
      { href: "/sorties", libelle: "Sorties", icone: "sortie", roles: R },
      { href: "/visites", libelle: "Visites médicales", icone: "visites", roles: R },
      { href: "/documents", libelle: "Documents", icone: "dossier", roles: R, sous: [{ href: "/documents", libelle: "Centre de documents" }, { href: "/documents/generer", libelle: "Générer des courriers" }, { href: "/documents/modeles", libelle: "Modèles de courriers" }] },
    ] },
    { id: "gta", titre: "Temps et activités (GTA)", icone: "horloge", entrees: [
      { href: "/absences", libelle: "Absences", icone: "absences", sous: collab ? undefined : [{ href: "/absences", libelle: "Mes absences" }, { href: "/equipe", libelle: role === "RH_ADMIN" ? "Absences de l'entreprise" : "Absences de mon équipe" }] },
      { href: "/cycles", libelle: collab ? "Mon cycle horaire" : "Cycles horaires", icone: "horloge", sous: role === "RH_ADMIN" ? [{ href: "/cycles", libelle: "Mon cycle" }, { href: "/cycles/definitions", libelle: "Définir les cycles" }, { href: "/cycles/robot", libelle: "Robot et accès" }] : undefined },
      { href: collab ? "/gta/journee" : "/gta", libelle: collab ? "Mes temps" : "Temps et activités", icone: "calendrier", sous: collab ? [{ href: "/gta/journee", libelle: "Ma journée" }, { href: "/gta/compteurs", libelle: "Mes compteurs" }]
        : [{ href: "/gta", libelle: "Tableau de bord GTA" }, { href: "/gta/journee", libelle: "Journée salarié" }, { href: "/gta/saisie-masse", libelle: "Saisie en masse" }, { href: "/gta/periodes", libelle: "Anomalies et clôture" }, { href: "/gta/compteurs", libelle: "Compteurs de temps" }, ...(role === "RH_ADMIN" ? [{ href: "/gta/badgeuses", libelle: "Gestion des badgeuses" }] : [])] },
    ] },
    { id: "paie", titre: "Paie", icone: "paie", entrees: [
      { href: "/paie", libelle: "Paie", icone: "paie", roles: R, sous: [{ href: "/paie", libelle: "Tableau de bord" }, { href: "/paie/variables", libelle: "Saisie des variables" }, { href: "/paie/calcul", libelle: "Lancement du calcul" }, { href: "/paie/controles", libelle: "Contrôles" },
        { href: "/paie/ecarts", libelle: "Écarts M / M-1" }, { href: "/paie/dsn", libelle: "DSN" }, { href: "/paie/comptabilisation", libelle: "Comptabilisation" }, { href: "/paie/datalab", libelle: "DataLab Paie" }, { href: "/paie/dossiers", libelle: "Dossiers de paie" }] },
    ] },
    { id: "talents", titre: "Talents", icone: "etoile", entrees: [
      { href: "/recrutement", libelle: "Recrutement", icone: "recrutement", roles: RM, compteur: "recrutement", sous: [{ href: "/recrutement/offres", libelle: "Offres" }, { href: "/recrutement/entretiens", libelle: "Entretiens de recrutement" }, { href: "/recrutement/statistiques", libelle: "Statistiques" }] },
      { href: "/competences", libelle: "Compétences", icone: "personnes", roles: RM },
      { href: "/formation", libelle: "Formation", icone: "formation", compteur: "formation", sous: [{ href: "/formation", libelle: "Catalogue" }, { href: "/formation/inscriptions", libelle: "Inscriptions" }, { href: "/formation/habilitations", libelle: "Habilitations" }, { href: "/formation/bilan", libelle: "Bilan", roles: R }] },
      { href: "/performance", libelle: "Entretiens", icone: "entretiens", compteur: "performance", sous: [{ href: "/performance", libelle: "Mes entretiens" }, { href: "/performance/objectifs", libelle: "Objectifs" }, { href: "/performance/talents", libelle: "Revue des talents", roles: RM }, { href: "/performance/campagnes", libelle: "Campagnes", roles: R }] },
    ] },
    { id: "services", titre: "Services et avantages", icone: "coeur", entrees: [
      { href: "/mobilite", libelle: "Prime mobilité", icone: "velo" },
      { href: "/bien-etre", libelle: "Santé et bien-être", icone: "visites" },
      { href: "/ce", libelle: "Offres du CSE", icone: "formation" },
      { href: "/coffre-fort", libelle: "Coffre-fort numérique", icone: "comptes" },
      { href: "/reglement-interieur", libelle: "Règlement intérieur", icone: "dossier" },
      { href: "/rgpd", libelle: "Données personnelles (RGPD)", icone: "comptes" },
      { href: "/application", libelle: "Application mobile", icone: "accueil" },
    ] },
    { id: "pilotage", titre: "Pilotage", icone: "effectifs", entrees: [
      { href: "/pilotage", libelle: "Tableau de bord", icone: "effectifs", roles: R },
      { href: "/effectifs", libelle: "Effectifs", icone: "effectifs", roles: R },
      { href: "/reporting", libelle: "Reporting", icone: "effectifs", roles: RM },
      { href: "/alertes", libelle: "Alertes", icone: "alertes", roles: RM, pastille: true },
      { href: "/equipe", libelle: role === "RH_ADMIN" ? "Suivi des absences" : "Mon équipe", icone: "equipe", roles: RM },
    ] },
    { id: "administration", titre: "Administration", icone: "reglages", entrees: [
      { href: "/import", libelle: "Import CSV", icone: "import", roles: R },
      { href: "/comptes", libelle: "Comptes", icone: "comptes", roles: R },
      { href: "/journal", libelle: "Journal d'activité", icone: "comptes", roles: R },
      { href: "/reglages", libelle: "Réglages", icone: "reglages", roles: R },
      { href: "/cahiers-recette", libelle: "Cahiers de recette", icone: "import", roles: R },
    ] },
  ];
  return g.map((x) => ({ ...x, entrees: x.entrees.filter((e) => !e.roles || e.roles.includes(role)).map((e) => ({ ...e, sous: e.sous?.filter((z) => z.href !== e.href && (!z.roles || z.roles.includes(role))) })) })).filter((x) => x.entrees.length > 0);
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
  const nbDemandes = await compterDemandesATraiter(db, acteurF) + await compterDeclarations(db, acteurF);
  const guichetUrl = await getGuichetUrl(db);
  const entreprise = await getEntreprise(db);
  const initiales = `${s.prenom[0] ?? ""}${s.nom[0] ?? ""}`.toUpperCase() || "?";
  const prefs = await lirePreferences(db, s.idUtilisateur), L = prefs.langue;
  const volet = await construireVolet(db, acteurF, ref.date);
  return (
    <div className="app">
      <a className="lien-evitement" href="#contenu">Aller au contenu</a>
      <input type="checkbox" id="bascule-menu" aria-label="Afficher le menu" />
      <aside className="lateral">
        <Link href="/accueil" className="lateral-marque"><img src="/octopus-logo.png" alt="" className="logo-image" width={36} height={36} /> <span>Octopus<small>SIRH</small></span></Link>
        <MenuLateral favoris={prefs.favoris} replies={prefs.groupesReplies}
          libelles={{ favoris: t(L, "Favoris"), ajouter: t(L, "Ajouter aux favoris"), retirer: t(L, "Retirer des favoris"), replier: t(L, "Replier"), deplier: t(L, "Déplier") }}
          groupes={menu(s.role).map((g) => ({ id: g.id, titre: t(L, g.titre), icone: g.icone, entrees: g.entrees.map((e) => ({ href: e.href, libelle: t(L, e.libelle), icone: e.icone, sous: e.sous?.map((x) => ({ href: x.href, libelle: t(L, x.libelle) })),
            badge: e.pastille ? { n: nbAlertes, label: `${nbAlertes} à traiter`, classe: "pastille" }
              : e.compteur === "performance" ? { n: nbPerformance, label: `${nbPerformance} à traiter`, classe: "compteur-menu" }
              : e.compteur === "recrutement" ? { n: nbRecrutement, label: `${nbRecrutement} nouvelle(s) candidature(s)`, classe: "compteur-menu" }
              : e.compteur === "demandes" ? { n: nbDemandes, label: `${nbDemandes} demande(s) à traiter`, classe: "compteur-menu" }
              : e.compteur === "formation" ? { n: nbFormation, label: `${nbFormation} à traiter`, classe: "compteur-menu" } : undefined })) }))} />
        <div className="lateral-pied">
          {guichetUrl && <><a href={guichetUrl} target="_blank" rel="noopener noreferrer" style={{ color: "inherit", fontWeight: 600 }}>Guichet RH (demandes) ↗</a><br /><br /></>}
          {`Octopus · SIRH de ${entreprise.nom}`}<br />Convention IDCC 2216 · données fictives
        </div>
      </aside>
      <label htmlFor="bascule-menu" className="voile-menu" aria-hidden="true" />
      <div className="zone">
        {ref.simulee && <div className="bandeau-simulation" role="status">Date de référence simulée : {frDate(ref.date)}</div>}
        <header className="barre-haut">
          <label htmlFor="bascule-menu" className="icone-bouton menu-burger"><Icone nom="menu" taille={22} /><span className="sr-only">Ouvrir le menu</span></label>
          <BasculeLateral />
          <form className="recherche-globale" action="/recherche" method="get" role="search">
            <Icone nom="recherche" />
            <input type="search" name="q" placeholder={t(L, "Rechercher une personne, un poste, un service…")} aria-label="Recherche globale" />
          </form>
          <div className="barre-actions">
            <Link href="/notifications" className="icone-bouton" aria-label={nbNotifs > 0 ? `${nbNotifs} notification${nbNotifs > 1 ? "s" : ""} non lue${nbNotifs > 1 ? "s" : ""}` : "Notifications"} title="Notifications">
              <Icone nom="cloche" taille={20} />
              {nbNotifs > 0 && <span className="compteur">{nbNotifs > 99 ? "99+" : nbNotifs}</span>}
            </Link>
            <BasculeTheme />
            <div className="profil-court">
              <Link href="/profil" className="lien-profil" title={t(L, "Mon profil")}>
                {prefs.photo ? <img src={prefs.photo} alt="" className="avatar avatar-photo" /> : <span className="avatar" aria-hidden="true">{initiales}</span>}
                <div><strong>{s.prenom} {s.nom}</strong><small>{t(L, LIBELLE[s.role])}</small></div>
              </Link>
              <Link href="/compte" className="icone-bouton" aria-label={t(L, "Paramètres")} title={t(L, "Paramètres")}><Icone nom="reglages" taille={19} /></Link>
              <form action={deconnexion}><button type="submit" className="icone-bouton" aria-label={t(L, "Déconnexion")} title={t(L, "Déconnexion")} style={{ background: "transparent", color: "var(--texte)", border: "1px solid transparent" }}><Icone nom="sortie" taille={19} /></button></form>
            </div>
          </div>
        </header>
        <span id="contenu" tabIndex={-1} />
        <div className="corps-volet">
          <div className="corps-principal">{children}</div>
          <VoletDroit ouvert={volet.ouvert} ce={volet.ce} planning={volet.planning} actualites={volet.actualites}
            libelles={{ ce: t(L, "Offres du CSE"), planning: t(L, "Mon planning"), actus: t(L, "Actualités"), replier: t(L, "Replier le volet"), deplier: t(L, "Déplier le volet"), aide: t(L, "Besoin d'aide ?") }} />
        </div>
        <TraducteurPages langue={L} />
        <BandeauRgpd />
        <Octo prenom={s.prenom} suggestions={SUGGESTIONS} libelle={t(L, "Une question ? Octo")} />
      </div>
    </div>
  );
}
