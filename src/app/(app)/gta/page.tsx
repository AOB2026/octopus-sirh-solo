import Link from "next/link";
import { exigerRole } from "@/lib/session";
import { getDb } from "@/db";
import { getDateReference } from "@/lib/parametres";
import { absencesEnAttente, etatPeriode } from "@/lib/gta-periodes-db";
import { salariesGta } from "@/lib/gta-temps-db";
import { hm, NIVEAUX, type Niveau } from "@/lib/gta-temps";
import { GtaNav } from "@/components/gta-nav";
import { libelleMois } from "@/lib/paie";

export const dynamic = "force-dynamic";
const Barres = ({ titre, donnees, format }: { titre: string; donnees: [string, number, number?][]; format: (x: number) => string }) => {
  const max = Math.max(1, ...donnees.flatMap(([, a, b]) => [a, b ?? 0]));
  return (
    <figure className="graphe-barres carte" aria-label={titre}>
      <figcaption><strong>{titre}</strong></figcaption>
      {donnees.map(([l, a, b]) => <div key={l}><div className="barre-ligne"><span className="barre-libelle">{l}</span><span className="barre" style={{ width: `${Math.round(a / max * 100)}%` }} /><span className="barre-valeur">{format(a)}</span></div>
        {b !== undefined && <div className="barre-ligne"><span className="barre-libelle sous-titre">réalisé</span><span className="barre" style={{ width: `${Math.round(b / max * 100)}%`, background: "var(--ok)" }} /><span className="barre-valeur">{format(b)}</span></div>}</div>)}
    </figure>
  );
};

export default async function TableauGta({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await exigerRole("RH_ADMIN", "MANAGER");
  const a = { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role };
  const sp = await searchParams, db = await getDb(), ref = (await getDateReference(db)).date;
  const choix = /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.mois ?? "") ? sp.mois! : ref.slice(0, 7);
  const [an, mo] = choix.split("-").map(Number);
  const e = await etatPeriode(db, a, an, mo, ref, { service: sp.service || undefined, manager: Number(sp.manager) || undefined });
  const tous = await salariesGta(db, a), services = [...new Set(tous.map((c) => c.codeService))].sort(), managers = [...new Set(tous.map((c) => c.idManager).filter((x): x is number => !!x))];
  const L = e.lignes, som = (f: (l: typeof L[number]) => number) => L.reduce((t, l) => t + f(l), 0);
  const parNiveau = new Map<Niveau, number>(); for (const l of L) for (const x of l.anomalies) parNiveau.set(x.niveau, (parNiveau.get(x.niveau) ?? 0) + 1);
  const parCode = new Map<string, number>(); for (const l of L) for (const x of l.anomalies) parCode.set(x.code, (parCode.get(x.code) ?? 0) + 1);
  const planifies = som((l) => l.joursPlanifies), valides = som((l) => l.joursValides);
  const enAttente = await absencesEnAttente(db, a);
  const kpis: [string, string, string?][] = [
    ["Période GTA", `${libelleMois(an, mo)} · ${e.statut === "cloturee" ? "clôturée" : "ouverte"}`],
    ["Salariés actifs", String(L.length)], ["Anomalies", String(som((l) => l.anomalies.length)), "alerte"], ["Anomalies bloquantes", String(parNiveau.get("bloquante") ?? 0), (parNiveau.get("bloquante") ?? 0) ? "erreur" : "ok"],
    ["Journées sans badgeage", String(som((l) => l.sansBadgeage))], ["Badgeages incomplets", String(som((l) => l.incomplets))], ["Repos insuffisants", String(som((l) => l.reposInsuffisants))], ["Dépassements horaires", String(som((l) => l.depassements))],
    ["Absences à valider", String(enAttente)], ["Heures supplémentaires", `${som((l) => l.hs).toLocaleString("fr-FR")} h`], ["Heures complémentaires", `${som((l) => l.hc).toLocaleString("fr-FR")} h`],
    ["Avancement des validations", `${planifies ? Math.round(valides / planifies * 100) : 0} %`], ["Variables prêtes pour la paie", e.statut === "cloturee" ? String(som((l) => l.variables.length)) : "après clôture"],
    ["Congés payés à prendre (soldes)", `${tous.filter((c) => L.some((l) => l.id === c.idCollaborateur)).reduce((t, c) => t + Number(c.soldeCp), 0).toLocaleString("fr-FR")} j`],
  ];
  const parService = new Map<string, { t: number; v: number; pl: number; va: number; hs: number }>();
  for (const l of L) { const x = parService.get(l.service) ?? { t: 0, v: 0, pl: 0, va: 0, hs: 0 }; x.t += l.theorique; x.v += l.valide; x.pl += l.joursPlanifies; x.va += l.joursValides; x.hs += l.hs + l.hc; parService.set(l.service, x); }
  return (
    <main>
      <GtaNav actif="/gta" role={s.role} />
      <h1>Tableau de bord GTA</h1>
      <form className="filtres" method="get">
        <label>Mois<input type="month" name="mois" defaultValue={choix} /></label>
        {s.role === "RH_ADMIN" && <><label>Service<select name="service" defaultValue={sp.service ?? ""}><option value="">Tous</option>{services.map((x) => <option key={x}>{x}</option>)}</select></label>
          <label>Manager<select name="manager" defaultValue={sp.manager ?? ""}><option value="">Tous</option>{managers.map((m) => { const c = tous.find((x) => x.idCollaborateur === m); return <option key={m} value={m}>{c ? `${c.prenom} ${c.nom}` : m}</option>; })}</select></label></>}
        <button type="submit" className="secondaire">Filtrer</button>
      </form>
      <p className="sous-titre">Calcul à la volée jusqu&apos;au {e.jusquA.split("-").reverse().join("/")} (jours futurs exclus). Données de badgeage fictives de démonstration.</p>
      <section className="grille" aria-label="Indicateurs">{kpis.map(([l, v, c]) => <div key={l} className={`kpi ${c ?? ""}`}><div className="kpi-valeur">{v}</div><div className="kpi-libelle">{l}</div></div>)}</section>
      <div className="cartes-gta">
        <Barres titre="Heures théoriques et réalisées par service" donnees={[...parService.entries()].map(([k, x]) => [k, x.t, x.v])} format={hm} />
        <Barres titre="Anomalies par type" donnees={[...parCode.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, v]) => [k, v])} format={(x) => String(x)} />
        <Barres titre="Anomalies par niveau" donnees={(Object.keys(NIVEAUX) as Niveau[]).map((k) => [NIVEAUX[k], parNiveau.get(k) ?? 0])} format={(x) => String(x)} />
        <Barres titre="Avancement des validations par service (%)" donnees={[...parService.entries()].map(([k, x]) => [k, x.pl ? Math.round(x.va / x.pl * 100) : 0])} format={(x) => `${x} %`} />
        <Barres titre="Heures supplémentaires et complémentaires par service" donnees={[...parService.entries()].map(([k, x]) => [k, Math.round(x.hs * 100) / 100])} format={(x) => `${x.toLocaleString("fr-FR")} h`} />
      </div>
      <h2>Salariés approchant un seuil ou en anomalie</h2>
      <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Salariés à suivre (défilement horizontal possible)">
        <table><thead><tr><th>Salarié</th><th>Service</th><th>Anomalies</th><th>Pire niveau</th><th>Validé / théorique</th><th>HS / HC</th></tr></thead>
          <tbody>{L.filter((l) => l.anomalies.length || l.hs + l.hc > 10).sort((x, y) => y.anomalies.length - x.anomalies.length).slice(0, 25).map((l) => {
            const premiere = l.anomalies.find((x) => x.niveau === l.pire);
            return <tr key={l.id}><td><Link href={`/gta/journee?c=${l.id}&d=${premiere?.date ?? e.jusquA}`}>{l.prenom} {l.nom}</Link></td><td>{l.service}</td><td>{l.anomalies.length}</td><td>{l.pire ? NIVEAUX[l.pire] : ""}</td><td>{hm(l.valide)} / {hm(l.theorique)}</td><td>{(l.hs + l.hc).toLocaleString("fr-FR")} h</td></tr>;
          })}</tbody></table>
      </div>
    </main>
  );
}
