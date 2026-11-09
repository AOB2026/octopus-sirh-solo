import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { exigerRole } from "@/lib/session";
import { getDb } from "@/db";
import { paieBulletins, paiePeriodes } from "@/db/schema";
import { preparation } from "@/lib/paie-db";
import { libelleMois } from "@/lib/paie";
import { LigneVariables, ActionsPeriode } from "./composants";
import { PeriodeComplete } from "./page-complete";

const eur = (v: unknown) => Number(v).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default async function Periode({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ valide?: string }> }) {
  await exigerRole("RH_ADMIN");
  const id = Number((await params).id);
  const { valide } = await searchParams;
  if (!Number.isInteger(id)) notFound();
  const db = await getDb();
  const [per] = await db.select().from(paiePeriodes).where(eq(paiePeriodes.id, id));
  if (per?.moteur === "complet") return <PeriodeComplete id={id} valide={valide} />;
  const prep = await preparation(db, id);
  if (!prep) notFound();
  const { periode: p, lignes } = prep;
  const validee = p.statut === "validee";
  const bulletins = validee ? new Map((await db.select().from(paieBulletins).where(eq(paieBulletins.idPeriode, id))).map((b) => [b.idCollaborateur, b])) : null;

  return (
    <main>
      <p><Link href="/paie">← Retour aux périodes</Link></p>
      <h1>Paie de {libelleMois(p.annee, p.mois)}</h1>
      <p><span className={`badge ${validee ? "vert" : "orange"}`}>{validee ? "Validée" : "En cours"}</span> <span className="sous-titre">{lignes.length} collaborateur{lignes.length > 1 ? "s" : ""} payé{lignes.length > 1 ? "s" : ""} sur ce mois</span></p>
      {validee && Number.isInteger(Number(valide)) && Number(valide) > 0 && <p className="succes" role="status">Période validée : {Number(valide)} bulletins générés et archivés dans les dossiers.</p>}
      {!validee && <ActionsPeriode idPeriode={id} />}
      {validee && <p className="boutons"><Link href={`/paie/masse?annee=${p.annee}&mois=${p.mois}`}>Voir la masse salariale</Link><a href={`/api/paie/export?annee=${p.annee}&mois=${p.mois}`}>Exporter le CSV comptabilité</a></p>}
      <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Tableau (défilement horizontal possible)">
        <table>
          <thead>
            {validee ? <tr><th>Collaborateur</th><th>Service</th><th>Brut</th><th>Cotisations sal.</th><th>Net à payer</th><th>Coût employeur</th><th>Bulletin</th></tr>
              : <tr><th>Collaborateur</th><th>H. sup.</th><th>Majoration %</th><th>Prime (€)</th><th>Libellé prime</th><th>Abs. non rém. (j)</th><th></th></tr>}
          </thead>
          <tbody>
            {lignes.map(({ c, variables }) => {
              const b = bulletins?.get(c.idCollaborateur);
              return validee ? (
                <tr key={c.idCollaborateur}>
                  <td><Link href={`/collaborateurs/${c.idCollaborateur}`}>{c.prenom} {c.nom}</Link></td><td>{c.codeService}</td>
                  <td>{b && eur(b.brutTotal)}</td><td>{b && eur(b.cotisationsSalariales)}</td><td><strong>{b && eur(b.netAPayer)}</strong></td><td>{b && eur(b.coutEmployeur)}</td>
                  <td>{b?.idDocument && <a href={`/api/documents/${b.idDocument}`}>PDF</a>}</td>
                </tr>
              ) : <LigneVariables key={c.idCollaborateur} idPeriode={id} id={c.idCollaborateur} nom={`${c.prenom} ${c.nom}`} v={variables} />;
            })}
          </tbody>
        </table>
      </div>
    </main>
  );
}
