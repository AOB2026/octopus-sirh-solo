import Link from "next/link";
import { exigerRole } from "@/lib/session";
import { getDb } from "@/db";
import { listerPeriodes, masseSalariale, type Groupe } from "@/lib/paie-db";
import { libelleMois, MOIS } from "@/lib/paie";
import { Histogramme } from "@/components/graphiques";

const eur = (n: number) => n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pct = (n: number | null) => (n === null ? "—" : `${n > 0 ? "+" : ""}${n.toLocaleString("fr-FR", { maximumFractionDigits: 2 })} %`);

function Tableau({ titre, lignes, colCle }: { titre: string; lignes: Groupe[]; colCle: string }) {
  return (
    <>
      <h2>{titre}</h2>
      <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Tableau (défilement horizontal possible)"><table>
        <thead><tr><th>{colCle}</th><th>Effectif</th><th>Masse brute</th><th>Coût employeur</th><th>Salaire brut moyen</th></tr></thead>
        <tbody>{lignes.map((g) => <tr key={g.cle}><td>{g.cle}</td><td>{g.effectif}</td><td>{eur(g.brut)} €</td><td>{eur(g.cout)} €</td><td>{eur(g.moyenneBrut)} €</td></tr>)}</tbody>
      </table></div>
    </>
  );
}

export default async function Masse({ searchParams }: { searchParams: Promise<{ annee?: string; mois?: string }> }) {
  const s = await exigerRole("RH_ADMIN");
  const q = await searchParams;
  const db = await getDb();
  const validees = (await listerPeriodes(db)).filter((p) => p.statut === "validee");
  const choisie = validees.find((p) => p.annee === Number(q.annee) && p.mois === Number(q.mois)) ?? validees[0];
  const m = choisie ? await masseSalariale(db, { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }, choisie.annee, choisie.mois) : null;
  return (
    <main>
      <p><Link href="/paie">← Retour à la paie</Link></p>
      <h1>Masse salariale</h1>
      {!choisie || !m ? <p className="sous-titre">Aucune période validée pour le moment. Validez une période de paie pour voir l'analyse.</p> : (
        <>
          <p className="boutons">{validees.map((p) => <Link key={p.id} href={`/paie/masse?annee=${p.annee}&mois=${p.mois}`} aria-current={p.id === choisie.id ? "page" : undefined}>{MOIS[p.mois - 1]} {p.annee}</Link>)}</p>
          <div className="grille">
            <section className="carte"><h2>Masse salariale brute</h2><p className="chiffre">{eur(m.brut)} €</p><p>{m.effectif} bulletins</p></section>
            <section className="carte"><h2>Coût total employeur</h2><p className="chiffre">{eur(m.cout)} €</p><p>Net à payer : {eur(m.net)} €</p></section>
            <section className="carte"><h2>Par rapport à {m.precedent ? libelleMois(m.precedent.annee, m.precedent.mois) : "N-1"}</h2>
              {m.precedent ? <><p className="chiffre">{pct(m.precedent.variationBrut)}</p><p>Brut : {eur(m.precedent.brut)} € avant. Coût employeur : {pct(m.precedent.variationCout)}.</p></> : <p>Pas de période validée le mois précédent.</p>}
            </section>
          </div>
          <h2>Évolution sur 12 mois</h2>
          <Histogramme titre={`Évolution de la masse salariale sur 12 mois jusqu'à ${libelleMois(m.annee, m.mois)}`} donnees={m.serie} />
          <p className="boutons"><a href={`/api/paie/export?annee=${m.annee}&mois=${m.mois}`}>Exporter le CSV de {libelleMois(m.annee, m.mois)} (comptabilité)</a></p>
          <Tableau titre="Répartition par service" lignes={m.parService} colCle="Service" />
          <Tableau titre="Salaire moyen par niveau de classification" lignes={m.parClassification} colCle="Classification" />
        </>
      )}
    </main>
  );
}
