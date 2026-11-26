import Link from "next/link";
import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { paiePeriodes } from "@/db/schema";
import { exigerRole } from "@/lib/session";
import { getDateReference } from "@/lib/parametres";
import { libelleMois } from "@/lib/paie";
import { personnesPayablesReg } from "@/lib/paie-reg-db";
import { recapVariables, TYPES_SAISIE } from "@/lib/paie-saisie-db";
import { FormulaireAction } from "@/components/formulaire-action";
import { SelectionSalaries } from "./selection";
import { saisirVariablesAction } from "./actions";

export const dynamic = "force-dynamic";
const eur = (n: number) => n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Saisie des variables du mois (lot 75) : un salarié ou en masse, sur la période de paie complète en cours. */
export default async function SaisieVariables({ searchParams }: { searchParams: Promise<{ periode?: string }> }) {
  await exigerRole("RH_ADMIN");
  const db = await getDb(), sp = await searchParams;
  const [ra, rm] = (await getDateReference(db)).date.split("-").map(Number);
  const ouvertes = await db.select().from(paiePeriodes).where(and(eq(paiePeriodes.moteur, "complet"), eq(paiePeriodes.statut, "en_cours"))).orderBy(desc(paiePeriodes.annee), desc(paiePeriodes.mois));
  const p = ouvertes.find((x) => x.id === Number(sp.periode)) ?? ouvertes.find((x) => x.annee === ra && x.mois === rm) ?? ouvertes[0];
  if (!p) return (
    <main>
      <h1>Saisie des variables</h1>
      <p className="vide">Aucune période de paie complète en cours. <Link href="/paie">Ouvrir une période</Link></p>
    </main>
  );
  const salaries = (await personnesPayablesReg(db, p.annee, p.mois)).map((c) => ({ id: c.idCollaborateur, nom: `${c.nom.toUpperCase()} ${c.prenom}`, service: c.codeService })).sort((a, b) => a.nom.localeCompare(b.nom));
  const services = [...new Set(salaries.map((s) => s.service))].sort();
  const recap = await recapVariables(db, p.id);
  return (
    <main>
      <h1>{`Saisie des variables · ${libelleMois(p.annee, p.mois)}`}</h1>
      <p className="sous-titre">Primes, frais, retenues, avantages en nature, heures supplémentaires, absences non rémunérées et acomptes : pour un salarié ou pour plusieurs en une fois. Une nouvelle saisie du même libellé remplace la précédente (pas de doublon).</p>
      {ouvertes.length > 1 && <p className="boutons">{ouvertes.map((x) => <Link key={x.id} href={`/paie/variables?periode=${x.id}`} aria-current={x.id === p.id ? "page" : undefined}>{libelleMois(x.annee, x.mois)}</Link>)}</p>}
      <FormulaireAction action={saisirVariablesAction} bouton="Enregistrer la saisie">
        <input type="hidden" name="periode" value={p.id} />
        <div className="trois-colonnes">
          <label>Variable<select name="type" defaultValue="prime">{Object.entries(TYPES_SAISIE).map(([k, t]) => <option key={k} value={k}>{`${t.libelle} (${t.unite})`}</option>)}</select></label>
          <label>Libellé sur le bulletin<input name="libelle" maxLength={80} placeholder="ex. Prime de fin d'année" /></label>
          <label>Montant, heures ou jours<input name="valeur" inputMode="decimal" required placeholder="ex. 150" /></label>
        </div>
        <SelectionSalaries salaries={salaries} services={services} />
      </FormulaireAction>

      <h2>{`Variables saisies sur ${libelleMois(p.annee, p.mois)}`}</h2>
      {recap.length === 0 ? <p className="vide">Aucune variable saisie pour l&apos;instant.</p> : (
        <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Variables saisies (défilement horizontal possible)">
          <table>
            <thead><tr><th>Salarié</th><th>Service</th><th>HS 25 %</th><th>HS 50 %</th><th>Absence (j)</th><th>Éléments ponctuels</th><th>Acompte</th><th>Bulletin</th></tr></thead>
            <tbody>{recap.map((r) => (
              <tr key={r.id}>
                <td>{r.nom}</td><td>{r.service}</td><td>{r.hs25 || ""}</td><td>{r.hs50 || ""}</td><td>{r.absence || ""}</td>
                <td>{r.lignes.map((l, i) => <div key={i}>{`${l.libelle} : ${eur(l.montant)} €`}</div>)}</td>
                <td>{r.acompte ? `${eur(r.acompte)} €` : ""}</td>
                <td><Link href={`/paie/${p.id}/agent/${r.id}`}>{r.verifie ? "Vérifié" : "À vérifier"}</Link></td>
              </tr>))}</tbody>
          </table>
        </div>
      )}
      <p className="discret">Import d&apos;un fichier (CSV) et saisie détaillée par salarié : depuis la <Link href={`/paie/${p.id}`}>période de paie</Link>.</p>
    </main>
  );
}
