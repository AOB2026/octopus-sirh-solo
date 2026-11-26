import { BadgeuseVirtuelle } from "@/components/badgeuse-virtuelle";
import Link from "next/link";
import { and, asc, eq, gte } from "drizzle-orm";
import { getDb } from "@/db";
import { collaborateurs, demandesAbsence } from "@/db/schema";
import { exigerSession } from "@/lib/session";
import { alertesPour } from "@/lib/adp-db";
import { getDateReference } from "@/lib/parametres";
import { tableauDeBord } from "@/lib/gta-db";
import { statsEffectifs } from "@/lib/effectifs-db";
import { alertesHabilitations } from "@/lib/formation-db";
import { LIBELLE_ETAT } from "@/lib/formation";
import { entretiensAVenir } from "@/lib/recrutement-db";
import { entretiensATraiter } from "@/lib/performance-db";
import { ajouterJours, frDate } from "@/lib/gta";
import { evenementsEquipe } from "@/lib/calendrier-equipe-db";
import { trier } from "@/lib/calendrier-equipe";
import { tableauDirection } from "@/lib/pilotage-db";
import { Anneau, BarresHorizontales } from "@/components/graphiques";

export const dynamic = "force-dynamic";
const n1 = (x: number | null) => (x === null ? "—" : x.toLocaleString("fr-FR", { maximumFractionDigits: 1 }));

export default async function Accueil({ searchParams }: { searchParams: Promise<{ acces?: string }> }) {
  const s = await exigerSession();
  const { acces } = await searchParams;
  const db = await getDb();
  const ref = await getDateReference(db);
  const acteur = { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role };
  const rh = s.role === "RH_ADMIN", manager = s.role === "MANAGER";

  const [moi] = s.idCollaborateur === null ? [] : await db.select({ cp: collaborateurs.soldeCp, rtt: collaborateurs.soldeRtt, poste: collaborateurs.intitulePoste, service: collaborateurs.codeService })
    .from(collaborateurs).where(eq(collaborateurs.idCollaborateur, s.idCollaborateur));
  const mesDemandes = s.idCollaborateur === null ? [] : await db.select().from(demandesAbsence)
    .where(and(eq(demandesAbsence.idCollaborateur, s.idCollaborateur), gte(demandesAbsence.dateFin, ref.date))).orderBy(asc(demandesAbsence.dateDebut));
  const enAttente = mesDemandes.filter((d) => d.statut === "soumise");
  const prochaine = mesDemandes.find((d) => d.statut === "validee");

  const alertes = s.role === "COLLABORATEUR" ? [] : await alertesPour(db, acteur, ref.date);
  const urgentes = alertes.filter((a) => a.urgence === "rouge");
  const equipe = s.role === "COLLABORATEUR" ? null : await tableauDeBord(db, rh ? undefined : eq(collaborateurs.idManager, s.idCollaborateur ?? -1), ref.date, rh ? s.idCollaborateur : null);
  const habAlertes = s.role === "COLLABORATEUR" ? [] : await alertesHabilitations(db, acteur, ref.date);
  const perf = await entretiensATraiter(db, acteur);
  const entretiensProches = await entretiensAVenir(db, acteur, ref.date);
  const stats = rh ? await statsEffectifs(db, acteur, ref.date) : null;
  const pilotage = rh ? await tableauDirection(db, acteur, ref.date) : null;
  const aVenir = trier((await evenementsEquipe(db, s, ref.date, ajouterJours(ref.date, 14))).evenements).slice(0, 8);

  return (
    <main>
      <div className="page-entete">
        <div>
          <p className="fil">{frDate(ref.date)}{moi ? ` · ${moi.poste} · ${moi.service}` : ""}</p>
          <h1>Bonjour {s.prenom}</h1>
        </div>
        <div className="boutons">
          <Link className="btn" href="/absences">Poser une absence</Link>
          <Link className="btn secondaire" href="/calendrier">Calendrier</Link>
        </div>
      </div>
      {acces === "refuse" && <p className="erreur" role="alert">Vous n'avez pas accès à cette page.</p>}
      {s.idCollaborateur !== null && <BadgeuseVirtuelle />}

      <h2 style={{ marginTop: 18 }}>{rh ? "Vue d'ensemble de l'entreprise" : manager ? "Mon équipe" : "Mon espace"}</h2>
      <div className="grille">
        {moi && (
          <>
            <div className="kpi ok"><div className="kpi-valeur">{n1(Number(moi.cp))} j</div><div className="kpi-libelle">Congés payés disponibles</div></div>
            <div className="kpi"><div className="kpi-valeur">{n1(Number(moi.rtt))} j</div><div className="kpi-libelle">RTT disponibles</div></div>
          </>
        )}
        {s.role === "COLLABORATEUR" && (
          <>
            <div className="kpi alerte"><div className="kpi-valeur">{enAttente.length}</div><div className="kpi-libelle">demande{enAttente.length > 1 ? "s" : ""} en attente de validation</div></div>
            <div className="kpi"><div className="kpi-valeur" style={{ fontSize: "1.25rem" }}>{prochaine ? `${frDate(prochaine.dateDebut)}` : "Aucune"}</div><div className="kpi-libelle">{prochaine ? `prochaine absence validée (${prochaine.type}, ${Number(prochaine.jours)} j)` : "absence validée à venir"}</div></div>
          </>
        )}
        {equipe && (
          <>
            <div className={`kpi ${equipe.enAttente.length > 0 ? "alerte" : ""}`}><div className="kpi-valeur">{equipe.enAttente.length}</div><div className="kpi-libelle">demande{equipe.enAttente.length > 1 ? "s" : ""} à valider</div><div className="kpi-detail"><Link href="/equipe">Traiter les demandes</Link></div></div>
            <div className="kpi"><div className="kpi-valeur">{equipe.absentsSemaine.length}</div><div className="kpi-libelle">absence{equipe.absentsSemaine.length > 1 ? "s" : ""} cette semaine</div><div className="kpi-detail">{equipe.equipe.length} personne{equipe.equipe.length > 1 ? "s" : ""} suivie{equipe.equipe.length > 1 ? "s" : ""}</div></div>
            <div className={`kpi ${urgentes.length > 0 ? "erreur" : "ok"}`}><div className="kpi-valeur">{alertes.length}</div><div className="kpi-libelle">alerte{alertes.length > 1 ? "s" : ""} à traiter</div><div className="kpi-detail">{urgentes.length} urgente{urgentes.length > 1 ? "s" : ""} · <Link href="/alertes">Voir</Link></div></div>
          </>
        )}
        {stats && (
          <>
            <div className="kpi"><div className="kpi-valeur">{stats.total}</div><div className="kpi-libelle">personnes en poste</div><div className="kpi-detail">dont {n1(stats.tauxPrecaires)} % de contrats précaires</div></div>
            <div className="kpi"><div className="kpi-valeur">{n1(stats.ageMoyen)} ans</div><div className="kpi-libelle">âge moyen</div></div>
          </>
        )}
      </div>

      {equipe && equipe.enAttente.length > 0 && (
        <>
          <h2>Demandes d'absence à traiter</h2>
          <ul className="liste-simple">
            {equipe.enAttente.slice(0, 5).map((d) => (
              <li key={d.id}><strong>{d.personne.prenom} {d.personne.nom}</strong><span>{!rh && d.type === "Maladie" ? "Absence" : d.type} · {frDate(d.dateDebut)} → {frDate(d.dateFin)} · {Number(d.jours)} j</span><span className="meta"><Link href="/equipe">Traiter</Link></span></li>
            ))}
          </ul>
        </>
      )}
      {alertes.length > 0 && (
        <>
          <h2>Échéances à surveiller</h2>
          <ul className="liste-simple">
            {alertes.slice(0, 5).map((a) => (
              <li key={a.cle}><span className={`badge ${a.urgence === "rouge" ? "rouge" : a.urgence === "orange" ? "orange" : "vert"}`}>{a.urgence === "rouge" ? "Urgent" : a.urgence === "orange" ? "Bientôt" : "À prévoir"}</span><strong>{a.personne}</strong><span>{a.type === "fin_contrat" ? "Fin de contrat" : a.type === "contrat_echu" ? "Contrat échu" : a.type === "fin_essai" ? "Fin de période d'essai" : "Anniversaire d'ancienneté"} · {frDate(a.echeance)}</span><span className="meta"><Link href={`/collaborateurs/${a.idCollaborateur}`}>Fiche</Link></span></li>
            ))}
          </ul>
        </>
      )}
      {(perf.aConduire.length > 0 || perf.aSigner.length > 0) && (
        <>
          <h2>Entretiens à traiter <span className="badge rouge">{perf.aConduire.length + perf.aSigner.length}</span></h2>
          <ul className="liste-simple">
            {perf.aSigner.map((x) => (<li key={x.e.id}><span className="badge bleu">À signer</span><strong>{x.camp.intitule}</strong><span>avant le {frDate(x.camp.dateFin)}</span><span className="meta"><Link href={`/performance/entretiens/${x.e.id}`}>Ouvrir</Link></span></li>))}
            {perf.aConduire.slice(0, 5).map((x) => (<li key={x.e.id}><span className="badge orange">À conduire</span><strong>{x.c.prenom} {x.c.nom}</strong><span>{x.camp.intitule} · avant le {frDate(x.camp.dateFin)}</span><span className="meta"><Link href={`/performance/entretiens/${x.e.id}`}>Ouvrir</Link></span></li>))}
          </ul>
        </>
      )}
      {entretiensProches.length > 0 && (
        <>
          <h2>Entretiens de recrutement cette semaine <span className="badge bleu">{entretiensProches.length}</span></h2>
          <ul className="liste-simple">
            {entretiensProches.slice(0, 5).map((x) => (
              <li key={x.e.id}><strong>{frDate(x.e.dateEntretien)} · {x.e.heure}</strong><span>{x.c.prenom} {x.c.nom} — {x.o.intitule}</span><span className="meta"><Link href={`/recrutement/candidats/${x.c.id}`}>Dossier</Link></span></li>
            ))}
          </ul>
        </>
      )}
      {habAlertes.length > 0 && (
        <>
          <h2>Habilitations à renouveler <span className="badge rouge">{habAlertes.length}</span></h2>
          <ul className="liste-simple">
            {habAlertes.slice(0, 5).map((h) => (
              <li key={`${h.idHabilitation}-${h.idCollaborateur}`}><span className={`badge ${h.etat === "expiree" ? "rouge" : "orange"}`}>{LIBELLE_ETAT[h.etat]}</span><strong>{h.prenom} {h.nom}</strong><span>{h.habilitation} · expire le {frDate(h.dateExpiration)}</span><span className="meta"><Link href="/formation/habilitations">Voir</Link></span></li>
            ))}
          </ul>
          {habAlertes.length > 5 && <p className="sous-titre"><Link href="/formation/habilitations">Voir les {habAlertes.length} habilitations concernées</Link></p>}
        </>
      )}
      {pilotage && (
        <>
          <h2>Indicateurs RH sur 12 mois <span className="meta"><Link href="/pilotage">Tableau de bord complet</Link></span></h2>
          <div className="grille">
            <div className="kpi"><div className="kpi-valeur">{n1(pilotage.turnover)} %</div><div className="kpi-libelle">turnover</div><div className="kpi-detail">{pilotage.entrees12} entrée{pilotage.entrees12 > 1 ? "s" : ""} · {pilotage.sorties12} sortie{pilotage.sorties12 > 1 ? "s" : ""}</div></div>
            <div className="kpi"><div className="kpi-valeur">{n1(pilotage.absenteisme)} %</div><div className="kpi-libelle">absentéisme</div><div className="kpi-detail">{pilotage.joursAbsence} jours d'absence</div></div>
            <div className="kpi"><div className="kpi-valeur">{pilotage.masseBrute.toLocaleString("fr-FR")} €</div><div className="kpi-libelle">masse salariale brute mensuelle</div></div>
            <div className={`kpi ${pilotage.contratsEchus + pilotage.finsContrat60j > 0 ? "alerte" : ""}`}><div className="kpi-valeur">{pilotage.finsContrat60j}</div><div className="kpi-libelle">fin{pilotage.finsContrat60j > 1 ? "s" : ""} de contrat sous 60 jours</div><div className="kpi-detail">{pilotage.contratsEchus} contrat{pilotage.contratsEchus > 1 ? "s" : ""} échu{pilotage.contratsEchus > 1 ? "s" : ""}</div></div>
          </div>
        </>
      )}
      {aVenir.length > 0 && (
        <>
          <h2>À venir dans les 14 jours <span className="meta"><Link href="/calendrier">Calendrier</Link></span></h2>
          <ul className="liste-simple">
            {aVenir.map((e, i) => (
              <li key={`${e.categorie}-${e.dateDebut}-${i}`}><strong>{frDate(e.dateDebut)}{e.heure ? ` · ${e.heure}` : ""}</strong><span>{e.detail}{e.attente ? " (à confirmer)" : ""}</span></li>
            ))}
          </ul>
        </>
      )}
      {stats && (
        <div className="deux-graphiques">
          <div><h2>Contrats</h2><Anneau titre="Répartition des effectifs par type de contrat" donnees={stats.parContrat} /></div>
          <div><h2>Effectif par service</h2><BarresHorizontales titre="Effectif par service" donnees={stats.parService} /></div>
        </div>
      )}
      {s.role === "COLLABORATEUR" && (
        <>
          <h2>Accès rapides</h2>
          <div className="grille">
            <Link className="carte cliquable" href="/collaborateurs" style={{ textDecoration: "none", color: "inherit" }}><h2>Mon dossier</h2><p>Mes informations, documents et bulletins de paie.</p></Link>
            <Link className="carte cliquable" href="/absences" style={{ textDecoration: "none", color: "inherit" }}><h2>Mes absences</h2><p>Poser un congé, suivre mes demandes et mes soldes.</p></Link>
            <Link className="carte cliquable" href="/organigramme" style={{ textDecoration: "none", color: "inherit" }}><h2>Organigramme</h2><p>Qui fait quoi dans l'entreprise.</p></Link>
          </div>
        </>
      )}
    </main>
  );
}
