import Link from "next/link";
import { exigerRole } from "@/lib/session";
import { getDb } from "@/db";
import { getDateReference } from "@/lib/parametres";
import { listerPeriodes } from "@/lib/paie-db";
import { libelleMois } from "@/lib/paie";
import { FormulaireOuverture } from "./ouverture";
import { calculerPeriode, listerDossiers } from "@/lib/paie-reg-db";
import { BandeauCycle, periodePaie } from "./cycle";

export default async function Paie({ searchParams }: { searchParams: Promise<{ periode?: string }> }) {
  await exigerRole("RH_ADMIN");
  const db = await getDb();
  const { periode: active, periodes: toutes } = await periodePaie(db, (await searchParams).periode);
  const ref = (await getDateReference(db)).date;
  const periodes = await listerPeriodes(db);
  const [a, m] = ref.split("-").map(Number);
  const courante = periodes.find((p) => p.annee === a && p.mois === m);
  const calc = courante?.moteur === "complet" ? await calculerPeriode(db, courante.id) : null;
  const nbBloq = calc?.lignes.reduce((n, l) => n + l.controles.filter((c) => c.niveau === "erreur").length, 0) ?? 0;
  const nbVerif = calc?.lignes.filter((l) => l.variables.verifie).length ?? 0;
  const dossiersIncomplets = (await listerDossiers(db, { idUtilisateur: 0, idCollaborateur: null, role: "RH_ADMIN" })).filter((d) => d.manques.length > 0).length;
  return (
    <main>
      <h1>Paie</h1>
      {active && <BandeauCycle db={db} idPeriode={active.id} chemin="/paie" periodes={toutes} />}
      <p className="sous-titre">Paie complète 2026 (simulation pédagogique d'après les barèmes publiés) ou paie simplifiée. Les freelances ne sont pas payés par ce module.</p>
      <h2>Clôture de {libelleMois(a, m)}</h2>
      <ol className="liste-simple">
        <li>{courante ? "✔" : "○"} Période ouverte{courante ? ` (${courante.moteur === "complet" ? "paie complète" : "paie simplifiée"})` : " : à ouvrir ci-dessous"}</li>
        <li>{dossiersIncomplets === 0 ? "✔" : "○"} Dossiers de paie complets{dossiersIncomplets > 0 ? ` : ${dossiersIncomplets} à compléter` : ""} <Link href="/paie/dossiers">Dossiers</Link></li>
        {courante?.moteur === "complet" && courante.statut === "en_cours" && <li>○ Variables du mois (primes, heures, absences, acomptes) <Link href={`/paie/variables?periode=${courante.id}`}>Saisir</Link></li>}
        {courante?.moteur === "complet" && <li>○ Écarts avec le mois précédent <Link href={`/paie/ecarts?periode=${courante.id}`}>Contrôler</Link></li>}
        {calc && courante?.statut === "en_cours" && <li>{nbVerif === calc.lignes.length ? "✔" : "○"} Bulletins vérifiés : {nbVerif}/{calc.lignes.length}{nbBloq > 0 ? ` · ${nbBloq} anomalie${nbBloq > 1 ? "s" : ""} bloquante${nbBloq > 1 ? "s" : ""}` : ""} <Link href={`/paie/${courante.id}`}>Préparer</Link></li>}
        <li>{courante?.statut === "validee" ? "✔" : "○"} Période validée{courante?.statut === "validee" ? <> · <Link href={`/paie/${courante.id}/etats`}>États de fin de mois</Link></> : ""}</li>
      </ol>
      <h2>Périodes de paie</h2>
      {periodes.length === 0 ? <p className="sous-titre">Aucune période ouverte.</p> : (
        <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Tableau (défilement horizontal possible)">
          <table>
            <thead><tr><th>Période</th><th>Type</th><th>Statut</th><th></th></tr></thead>
            <tbody>
              {periodes.map((p) => (
                <tr key={p.id}>
                  <td>{libelleMois(p.annee, p.mois)}</td>
                  <td><span className={`badge ${p.moteur === "complet" ? "bleu" : "gris"}`}>{p.moteur === "complet" ? "Complète" : "Simplifiée"}</span></td>
                  <td><span className={`badge ${p.statut === "validee" ? "vert" : "orange"}`}>{p.statut === "validee" ? "Validée" : "En cours"}</span></td>
                  <td><Link href={`/paie/${p.id}`}>{p.statut === "validee" ? "Consulter" : "Préparer"}</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <h2>Ouvrir une période</h2>
      <FormulaireOuverture annee={a} mois={m} />
    </main>
  );
}
