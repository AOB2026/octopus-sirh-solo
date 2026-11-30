import Link from "next/link";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { paieBulletins } from "@/db/schema";
import { calculerPeriode } from "@/lib/paie-reg-db";
import { libelleMois } from "@/lib/paie";
import { eur } from "../apercu";
import { ActionsPeriodeComplete } from "./complete";
import { BandeauCycle, periodePaie } from "../cycle";

export async function PeriodeComplete({ id, valide }: { id: number; valide?: string }) {
  const db = await getDb();
  const calc = await calculerPeriode(db, id);
  if (!calc) return null;
  const { periode: p, lignes } = calc;
  const validee = p.statut === "validee";
  const bulletins = validee ? new Map((await db.select().from(paieBulletins).where(eq(paieBulletins.idPeriode, id))).map((b) => [b.idCollaborateur, b])) : null;
  const bloquants = lignes.reduce((n, l) => n + l.controles.filter((c) => c.niveau === "erreur").length, 0);
  const avert = lignes.reduce((n, l) => n + l.controles.filter((c) => c.niveau === "avertissement").length, 0);
  const tot = lignes.reduce((a, l) => ({ brut: a.brut + l.resultat.totaux.brut, net: a.net + l.resultat.totaux.netAPayer, cout: a.cout + l.resultat.totaux.coutEmployeur, pas: a.pas + l.resultat.totaux.pas, cs: a.cs + l.resultat.totaux.cotisationsSalariales, cp: a.cp + l.resultat.totaux.cotisationsPatronales }), { brut: 0, net: 0, cout: 0, pas: 0, cs: 0, cp: 0 });
  const verifies = lignes.filter((l) => l.variables.verifie).length;
  const { periodes } = await periodePaie(db, String(id));
  return (
    <main>
      <p><Link href="/paie">← Retour aux périodes</Link></p>
      <h1>Paie de {libelleMois(p.annee, p.mois)}</h1>
      <BandeauCycle db={db} idPeriode={id} chemin="/paie" periodes={periodes} />
      <p><span className={`badge ${validee ? "vert" : "orange"}`}>{validee ? "Validée" : "En cours"}</span> <span className="badge bleu">Paie complète 2026</span> <span className="sous-titre">{lignes.length} collaborateur{lignes.length > 1 ? "s" : ""} payé{lignes.length > 1 ? "s" : ""} sur ce mois</span></p>
      {validee && Number.isInteger(Number(valide)) && Number(valide) > 0 && <p className="succes" role="status">Période validée : {Number(valide)} bulletins générés et archivés dans les dossiers.</p>}
      <div className="cartes-kpi">
        <div className="carte"><p className="sous-titre">Brut total</p><p><strong>{eur(tot.brut)} €</strong></p></div>
        <div className="carte"><p className="sous-titre">Net à payer</p><p><strong>{eur(tot.net)} €</strong></p></div>
        <div className="carte"><p className="sous-titre">Coût employeur</p><p><strong>{eur(tot.cout)} €</strong></p></div>
        <div className="carte"><p className="sous-titre">PAS à reverser</p><p><strong>{eur(tot.pas)} €</strong></p></div>
        {!validee && <div className="carte"><p className="sous-titre">Contrôles</p><p><strong>{bloquants}</strong> bloquant{bloquants > 1 ? "s" : ""} · <strong>{avert}</strong> à vérifier · {verifies}/{lignes.length} vérifiés</p></div>}
      </div>
      {!validee ? <ActionsPeriodeComplete idPeriode={id} bloquants={bloquants} /> : (
        <p className="boutons">
          <Link href={`/paie/${id}/etats`}>États de fin de mois</Link>
          <Link href={`/paie/ecarts?periode=${id}`}>Écarts M / M-1</Link>
          <Link href={`/paie/masse?annee=${p.annee}&mois=${p.mois}`}>Masse salariale</Link>
          <a href={`/api/paie/export?annee=${p.annee}&mois=${p.mois}`}>CSV comptabilité</a>
        </p>
      )}
      <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Bulletins de la période (défilement horizontal possible)">
        <table>
          <thead><tr><th>Collaborateur</th><th>Catégorie</th><th>Brut</th><th>Cotisations sal.</th><th>PAS</th><th>Net à payer</th><th>Coût employeur</th><th>{validee ? "Bulletin" : "Contrôles"}</th><th></th></tr></thead>
          <tbody>
            {lignes.map((l) => {
              const b = bulletins?.get(l.c.idCollaborateur);
              const t = l.resultat.totaux;
              const nbE = l.controles.filter((c) => c.niveau === "erreur").length, nbA = l.controles.length - nbE;
              return (
                <tr key={l.c.idCollaborateur}>
                  <td><Link href={`/collaborateurs/${l.c.idCollaborateur}`}>{l.c.prenom} {l.c.nom}</Link></td>
                  <td>{l.categorie.replace("_", "-")}</td>
                  <td>{eur(b ? b.brutTotal : t.brut)}</td><td>{eur(b ? b.cotisationsSalariales : t.cotisationsSalariales)}</td><td>{eur(t.pas)}</td>
                  <td><strong>{eur(b ? b.netAPayer : t.netAPayer)}</strong></td><td>{eur(b ? b.coutEmployeur : t.coutEmployeur)}</td>
                  <td>{validee ? (b?.idDocument ? <><a href={`/api/documents/${b.idDocument}`}>PDF</a> · <a href={`/api/paie/bulletins/${b.id}/explique`} target="_blank" rel="noopener">Expliqué</a></> : null) : (
                    <>{nbE > 0 && <span className="badge rouge">{nbE} bloquant{nbE > 1 ? "s" : ""}</span>} {nbA > 0 && <span className="badge orange">{nbA} à vérifier</span>} {nbE + nbA === 0 && <span className="badge vert">OK</span>} {l.variables.verifie && <span className="badge bleu">Vérifié</span>}</>
                  )}</td>
                  <td><Link href={`/paie/${id}/agent/${l.c.idCollaborateur}`}>{validee ? "Détail" : "Saisir"}</Link></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </main>
  );
}
