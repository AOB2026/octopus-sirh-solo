import Link from "next/link";
import { getDb } from "@/db";
import { collaborateurs } from "@/db/schema";
import { exigerSession } from "@/lib/session";
import { CATEGORIES, DETAIL_CATEGORIE, LIBELLE_CATEGORIE, categoriesDemandees, parJour, trier } from "@/lib/calendrier-equipe";
import { evenementsEquipe } from "@/lib/calendrier-equipe-db";
import { getDateReference } from "@/lib/parametres";
import { grilleMois, moisValide, moisVoisin, cleMois, NOMS_MOIS } from "@/lib/calendrier";
import { ajouterJours, frDate, semaineDe } from "@/lib/gta";
import { evenementsRdv } from "@/lib/rdv-db";
import { ETABLISSEMENTS, CSPS } from "@/lib/organisation";
import type { Evenement } from "@/lib/calendrier-equipe";

export const dynamic = "force-dynamic";
const MAX_PAR_JOUR = 3;

export default async function Calendrier({ searchParams }: { searchParams: Promise<{ mois?: string; service?: string; cat?: string | string[]; etab?: string; csp?: string; q?: string; vue?: string; date?: string }> }) {
  const s = await exigerSession();
  const { mois: m, service = "", cat, etab = "", csp = "", q = "", vue: v, date: d } = await searchParams;
  const vue = v === "semaine" || v === "jour" ? v : "mois";
  const cats = Array.isArray(cat) ? cat.join(",") : cat;
  const db = await getDb();
  const ref = await getDateReference(db);
  // Lot 71 : vue au mois, à la semaine ou au jour (bureau et mobile) ; « date » = jour de référence de la vue
  const jour = /^\d{4}-\d{2}-\d{2}$/.test(d ?? "") ? d! : m && /^\d{4}-\d{2}$/.test(m) ? `${m}-01` : ref.date;
  const { annee, mois } = moisValide(vue === "mois" ? m ?? jour.slice(0, 7) : jour.slice(0, 7), ref.date);
  const semaines = grilleMois(annee, mois);
  const sem = semaineDe(jour);
  const debut = vue === "mois" ? semaines[0][0].iso : vue === "semaine" ? sem.debut : jour;
  const fin = vue === "mois" ? semaines[semaines.length - 1][6].iso : vue === "semaine" ? sem.fin : jour;
  const rh = s.role === "RH_ADMIN";

  const categories = categoriesDemandees(cats);
  const eq0 = await evenementsEquipe(db, s, debut, fin, { service, categories: categories.filter((c) => c !== "rendezvous"), etablissement: etab, csp });
  const personnes = eq0.personnes;
  const evenements = categories.includes("rendezvous") ? [...eq0.evenements, ...(await evenementsRdv(db, { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }, debut, fin))] : eq0.evenements;
  const services = rh ? (await db.selectDistinct({ c: collaborateurs.codeService }).from(collaborateurs)).map((x) => x.c).sort() : [];
  const nq = (x: string) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const filtres = q.trim() ? evenements.filter((e) => nq(`${e.texte} ${e.detail}`).includes(nq(q.trim()))) : evenements;
  const parJourEvt = parJour(filtres, debut, fin);
  const agenda = trier(filtres.filter((e) => vue === "mois" ? e.dateFin >= `${cleMois(annee, mois)}-01` && e.dateDebut <= `${cleMois(annee, mois)}-31` : e.dateFin >= debut && e.dateDebut <= fin));
  const prec = moisVoisin(annee, mois, -1), suiv = moisVoisin(annee, mois, 1);
  const garde = { ...(service && { service }), ...(etab && { etab }), ...(csp && { csp }), ...(cats && { cat: cats }), ...(q && { q }) };
  const lien = (x: { annee: number; mois: number }) => `/calendrier?${new URLSearchParams({ mois: cleMois(x.annee, x.mois), ...garde })}`;
  const lienVue = (vv: string, dd: string) => `/calendrier?${new URLSearchParams({ vue: vv, date: dd, ...garde })}`;
  const pas = vue === "semaine" ? 7 : 1;
  const navPrec = vue === "mois" ? lien(prec) : lienVue(vue, ajouterJours(jour, -pas)), navSuiv = vue === "mois" ? lien(suiv) : lienVue(vue, ajouterJours(jour, pas));
  const JOURS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];
  const nomJour = (iso: string) => `${JOURS[(new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7]} ${Number(iso.slice(8))} ${NOMS_MOIS[Number(iso.slice(5, 7)) - 1]}`;
  const titrePeriode = vue === "mois" ? `${NOMS_MOIS[mois - 1]} ${annee}` : vue === "semaine" ? `Semaine du ${frDate(sem.debut)} au ${frDate(sem.fin)}` : `${nomJour(jour)} ${jour.slice(0, 4)}`;
  const carteEvt = (e: Evenement, i: number) => { const h = vers(e); const c = <><span className="evt-heure">{e.heure ?? "Journée"}</span><span className="evt-texte">{e.detail}</span>{e.attente && <small> (en attente)</small>}</>; return h ? <Link key={i} href={h} className={`evt-carte lg-${e.categorie}${e.attente ? " attente" : ""}`}>{c}</Link> : <div key={i} className={`evt-carte lg-${e.categorie}${e.attente ? " attente" : ""}`}>{c}</div>; };
  const joursSemaine = Array.from({ length: 7 }, (_, k) => ajouterJours(sem.debut, k));
  const vers = (e: Evenement) => e.lien ?? (e.id ? `/collaborateurs/${e.id}?onglet=${e.onglet ?? "synthese"}` : null);
  const titre = s.role === "COLLABORATEUR" ? "Mon calendrier" : rh ? "Calendrier de l'entreprise" : "Calendrier de mon équipe";
  return (
    <main>
      <div className="page-entete">
        <h1>{titre}</h1>
        <div className="boutons navigation-calendrier">
          <nav className="choix-vue" aria-label="Affichage du calendrier">
            {([["mois", "Mois"], ["semaine", "Semaine"], ["jour", "Jour"]] as const).map(([k, t]) => <Link key={k} href={lienVue(k, jour)} aria-current={vue === k ? "page" : undefined}>{t}</Link>)}
          </nav>
          <Link className="btn secondaire petit" href={navPrec} aria-label={vue === "mois" ? "Mois précédent" : vue === "semaine" ? "Semaine précédente" : "Jour précédent"}>←</Link>
          <strong className="titre-periode">{titrePeriode.charAt(0).toUpperCase() + titrePeriode.slice(1)}</strong>
          <Link className="btn secondaire petit" href={navSuiv} aria-label={vue === "mois" ? "Mois suivant" : vue === "semaine" ? "Semaine suivante" : "Jour suivant"}>→</Link>
          <Link className="btn secondaire petit" href={lienVue(vue, ref.date)}>Aujourd&apos;hui</Link>
        </div>
      </div>
      <p className="sous-titre">{s.role === "COLLABORATEUR" ? "Vos absences, formations et entretiens." : `${personnes} personne${personnes > 1 ? "s" : ""} · absences, formations, entretiens annuels et entretiens de recrutement. Éléments confirmés en plein, en attente en pointillés.`}</p>
      <form className="filtres" method="get">
        <input type="hidden" name="vue" value={vue} /><input type="hidden" name="date" value={jour} />
        {rh && <select name="service" defaultValue={service} aria-label="Service"><option value="">Tous les services</option>{services.map((c) => <option key={c} value={c}>{c}</option>)}</select>}
        {s.role !== "COLLABORATEUR" && <>
          <select name="etab" defaultValue={etab} aria-label="Localisation"><option value="">Toutes les localisations</option>{ETABLISSEMENTS.map((x) => <option key={x} value={x}>{x}</option>)}</select>
          <select name="csp" defaultValue={csp} aria-label="Catégorie socioprofessionnelle"><option value="">Toutes les CSP</option>{CSPS.map((x) => <option key={x} value={x}>{x}</option>)}</select>
        </>}
        <fieldset className="cases"><legend>Afficher</legend>
          {CATEGORIES.map((c) => <label key={c} className="cat-legende" title={DETAIL_CATEGORIE[c]}><input type="checkbox" name="cat" value={c} defaultChecked={categories.includes(c)} /> {c !== "absence" && <span className={`pastille-cat lg-${c}`} aria-hidden="true" />} {LIBELLE_CATEGORIE[c]}</label>)}
          {categories.includes("absence") && <p className="legende-absences"><small><span className="pastille-cat lg-cp" aria-hidden="true" /> congés payés · <span className="pastille-cat lg-rtt" aria-hidden="true" /> RTT · {rh && <><span className="pastille-cat lg-maladie" aria-hidden="true" /> maladie · </>}<span className="pastille-cat lg-autre" aria-hidden="true" /> autres absences · pointillés : en attente</small></p>}
        </fieldset>
        {s.role !== "COLLABORATEUR" && <label className="recherche-salarie"><span className="sr-only">Rechercher un salarié</span><input type="search" name="q" defaultValue={q} placeholder="Rechercher un salarié…" /></label>}
        <button type="submit">Filtrer</button>
        <a className="btn secondaire petit" href="/api/calendrier/ics">Exporter (.ics)</a>
      </form>
      {vue === "mois" && <>
      <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Tableau (défilement horizontal possible)">
        <table className="calendrier">
          <thead><tr>{["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"].map((j) => <th key={j}>{j}</th>)}</tr></thead>
          <tbody>
            {semaines.map((sem) => (
              <tr key={sem[0].iso}>
                {sem.map((j) => {
                  const evts = parJourEvt.get(j.iso) ?? [];
                  const visibles = j.weekend ? evts.filter((e) => e.categorie !== "absence") : evts;
                  return (
                    <td key={j.iso} className={[!j.dansMois && "hors-mois", (j.weekend || j.ferie) && "ferie", j.iso === ref.date && "aujourdhui"].filter(Boolean).join(" ")} title={j.ferie ? "Jour férié" : undefined}>
                      <Link className="jour-num" href={lienVue("jour", j.iso)} title={`Voir le ${frDate(j.iso)}`}>{Number(j.iso.slice(8))}</Link><span>{j.ferie && <span className="badge gris" style={{ marginLeft: 4 }}>férié</span>}</span>
                      {visibles.slice(0, MAX_PAR_JOUR).map((e, i) => { const h = vers(e), cl = `evt ${e.classe}${e.attente ? " attente" : ""}`, t = `${e.detail}${e.attente ? " (en attente)" : ""}`; return h ? <Link key={i} href={h} className={cl} title={t}>{e.texte}</Link> : <span key={i} className={cl} title={t}>{e.texte}</span>; })}
                      {visibles.length > MAX_PAR_JOUR && <span className="plus">+{visibles.length - MAX_PAR_JOUR} autre{visibles.length - MAX_PAR_JOUR > 1 ? "s" : ""}</span>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      </>}
      {vue === "semaine" && (
        <div className="vue-semaine" role="region" aria-label="Semaine">
          {joursSemaine.map((j) => { const evts = trier(parJourEvt.get(j) ?? []); return (
            <section key={j} className={`colonne-jour${j === ref.date ? " aujourdhui" : ""}`} aria-label={nomJour(j)}>
              <h3><Link href={lienVue("jour", j)}>{nomJour(j)}</Link></h3>
              {evts.length === 0 ? <p className="vide">—</p> : evts.map(carteEvt)}
            </section>); })}
        </div>
      )}
      {vue === "jour" && (() => { const evts = trier(parJourEvt.get(jour) ?? []); const heures = evts.filter((e) => e.heure), journee = evts.filter((e) => !e.heure); return (
        <div className="vue-jour" role="region" aria-label={nomJour(jour)}>
          <section className="carte"><h3>Toute la journée ({journee.length})</h3>{journee.length === 0 ? <p className="vide">Aucun événement sur la journée.</p> : <div className="liste-evts">{journee.map(carteEvt)}</div>}</section>
          <section className="carte"><h3>Horaires ({heures.length})</h3>{heures.length === 0 ? <p className="vide">Aucun rendez-vous à heure fixe.</p> : <div className="liste-evts">{heures.map(carteEvt)}</div>}</section>
        </div>); })()}
      <p className="legende"><span><i style={{ background: "var(--ok)" }} /> Congés payés</span><span><i style={{ background: "var(--accent)" }} /> RTT</span>{rh && <span><i style={{ background: "var(--erreur)" }} /> Maladie</span>}<span><i style={{ background: "var(--alerte)" }} /> Autre absence</span><span><i style={{ background: "#7c3aed" }} /> Formation</span><span><i style={{ background: "#0d9488" }} /> Entretien annuel</span><span><i style={{ background: "#db2777" }} /> Recrutement</span><span><i style={{ background: "#b45309" }} /> Événement RH</span><span>Période affichée : {frDate(debut)} → {frDate(fin)}</span></p>
      <section aria-label="Agenda du mois">
        <h2>{vue === "mois" ? `Agenda de ${NOMS_MOIS[mois - 1]} ${annee}` : "Agenda de la période"}</h2>
        {agenda.length === 0 ? <p className="vide">{vue === "mois" ? "Aucun événement ce mois-ci." : "Aucun événement sur la période."}</p> : (
          <ul className="liste-simple agenda">
            {agenda.map((e, i) => <li key={i}><strong>{e.dateFin === e.dateDebut ? frDate(e.dateDebut) : `${frDate(e.dateDebut)} → ${frDate(e.dateFin)}`}</strong> <span className={`badge-cat lg-${e.categorie}${e.attente ? " attente" : ""}`}>{LIBELLE_CATEGORIE[e.categorie]}</span> {vers(e) ? <Link href={vers(e)!}>{e.detail}</Link> : e.detail}{e.attente ? " (en attente)" : ""}</li>)}
          </ul>
        )}
      </section>
    </main>
  );
}
