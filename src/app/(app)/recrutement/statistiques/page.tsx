import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { exigerSession } from "@/lib/session";
import { getDateReference } from "@/lib/parametres";
import { statistiquesRecrutement, type Acteur } from "@/lib/recrutement-db";
import { BarresHorizontales, HistogrammeSimple } from "@/components/graphiques";
import { OngletsRecrutement } from "../onglets";

export const dynamic = "force-dynamic";

export default async function Stats() {
  const s = await exigerSession();
  if (s.role === "COLLABORATEUR") redirect("/accueil?acces=refuse");
  const db = await getDb(); const ref = (await getDateReference(db)).date;
  const a: Acteur = { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role };
  const st = await statistiquesRecrutement(db, a, ref);
  return (
    <main>
      <div className="page-entete"><h1>Recrutement</h1></div>
      <OngletsRecrutement actif="stats" />
      <div className="grille">
        <div className="kpi"><span>Offres publiées</span><strong>{st.offresPubliees}</strong></div>
        <div className="kpi"><span>Candidatures</span><strong>{st.candidats}</strong><small>{st.enCours} en cours</small></div>
        <div className="kpi"><span>Délai moyen de recrutement</span><strong>{st.delaiMoyen === null ? "—" : `${st.delaiMoyen} j`}</strong><small>publication → arrivée</small></div>
        <div className="kpi"><span>Taux de conversion</span><strong>{String(st.tauxConversion).replace(".", ",")} %</strong><small>{st.integres} intégré{st.integres > 1 ? "s" : ""} sur {st.candidats}</small></div>
      </div>
      <div className="grille" style={{ marginTop: 16 }}>
        <section className="carte"><h2 style={{ marginTop: 0 }}>Entonnoir de recrutement</h2><BarresHorizontales titre="Candidats ayant atteint chaque étape" donnees={st.entonnoir} /></section>
        <section className="carte"><h2 style={{ marginTop: 0 }}>Sources des candidatures</h2><BarresHorizontales titre="Candidatures par source" donnees={st.sources.map((x) => ({ cle: x.cle, n: x.n }))} />
          {st.sources.length > 0 && <p className="estimation">Intégrés par source : {st.sources.filter((x) => x.integres > 0).map((x) => `${x.cle} (${x.integres})`).join(", ") || "aucun pour l'instant"}.</p>}</section>
      </div>
      <section className="carte" style={{ marginTop: 16 }}><h2 style={{ marginTop: 0 }}>Recrutements par mois d'arrivée</h2>
        {st.parMois.length === 0 ? <div className="vide">Aucune intégration enregistrée.</div> : <HistogrammeSimple titre="Recrutements par mois" donnees={st.parMois} />}</section>
    </main>
  );
}
