import Link from "next/link";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { exigerSession } from "@/lib/session";
import { getDateReference } from "@/lib/parametres";
import { entretiensAVenir, type Acteur } from "@/lib/recrutement-db";
import { frDate } from "@/lib/gta";
import { OngletsRecrutement } from "../onglets";
import { ClotureEntretien } from "../formulaires";

export const dynamic = "force-dynamic";

export default async function Entretiens() {
  const s = await exigerSession();
  if (s.role === "COLLABORATEUR") redirect("/accueil?acces=refuse");
  const db = await getDb(); const ref = (await getDateReference(db)).date;
  const a: Acteur = { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role };
  const liste = await entretiensAVenir(db, a, ref, 60);
  const sept = liste.filter((l) => l.e.dateEntretien <= new Date(Date.parse(ref) + 7 * 86400000).toISOString().slice(0, 10));
  const jours = [...new Set(liste.map((l) => l.e.dateEntretien))];
  return (
    <main>
      <div className="page-entete"><h1>Recrutement</h1></div>
      <OngletsRecrutement actif="entretiens" />
      <p className="sous-titre">{sept.length} entretien{sept.length > 1 ? "s" : ""} dans les 7 prochains jours · agenda des 60 prochains jours</p>
      {liste.length === 0 ? <div className="vide">Aucun entretien planifié.</div> : jours.map((j) => (
        <section key={j} className="carte" style={{ marginBottom: 12 }}>
          <h2 style={{ marginTop: 0 }}>{frDate(j)}{j === ref && <> <span className="badge orange">Aujourd'hui</span></>}</h2>
          <ul className="liste-simple">{liste.filter((l) => l.e.dateEntretien === j).map((l) => (
            <li key={l.e.id}><span><strong>{l.e.heure}</strong> · <Link href={`/recrutement/candidats/${l.c.id}`}>{l.c.prenom} {l.c.nom}</Link> — {l.o.intitule}<br /><small style={{ color: "var(--discret)" }}>Avec {l.iv ? `${l.iv.prenom} ${l.iv.nom}` : "—"}{l.e.lieu ? ` · ${l.e.lieu}` : ""}</small></span><ClotureEntretien id={l.e.id} /></li>))}</ul>
        </section>))}
    </main>
  );
}
