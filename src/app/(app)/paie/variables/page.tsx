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
import { BandeauCycle, periodePaie } from "../cycle";
import { validerVariablesAction } from "../cycle-actions";
import { etatCycle, historiqueVariables } from "@/lib/paie-cycle-db";

export const dynamic = "force-dynamic";
const eur = (n: number) => n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Saisie des variables du mois (lot 75) : un salarié ou en masse, sur la période de paie complète en cours. */
export default async function SaisieVariables({ searchParams }: { searchParams: Promise<{ periode?: string }> }) {
  await exigerRole("RH_ADMIN");
  const db = await getDb(), sp = await searchParams;
  const [ra, rm] = (await getDateReference(db)).date.split("-").map(Number);
  const ouvertes = await db.select().from(paiePeriodes).where(and(eq(paiePeriodes.moteur, "complet"), eq(paiePeriodes.statut, "en_cours"))).orderBy(desc(paiePeriodes.annee), desc(paiePeriodes.mois));
  const { periode: active, periodes } = await periodePaie(db, sp.periode);
  const p = ouvertes.find((x) => x.id === active?.id) ?? ouvertes.find((x) => x.id === Number(sp.periode)) ?? ouvertes.find((x) => x.annee === ra && x.mois === rm) ?? ouvertes[0];
  if (!p) return (
    <main>
      <h1>Saisie des variables</h1>
      {active && <BandeauCycle db={db} idPeriode={active.id} courante="variables" chemin="/paie/variables" periodes={periodes} />}
      <p className="vide">Aucune période de paie complète en cours. <Link href="/paie">Ouvrir une période</Link></p>
    </main>
  );
  const salaries = (await personnesPayablesReg(db, p.annee, p.mois)).map((c) => ({ id: c.idCollaborateur, nom: `${c.nom.toUpperCase()} ${c.prenom}`, service: c.codeService })).sort((a, b) => a.nom.localeCompare(b.nom));
  const services = [...new Set(salaries.map((s) => s.service))].sort();
  const recap = await recapVariables(db, p.id);
  const etat = await etatCycle(db, p.id), etapeV = etat?.etapes.find((x) => x.cle === "variables");
  const histo = await historiqueVariables(db, p.id);
  const resume = (v: unknown) => {
    if (!v) return "—";
    const x = v as { hs25: number; hs50: number; absNonRemJours: number; lignes: { libelle: string; montant: number }[] };
    return [x.hs25 ? `HS 25 % : ${x.hs25} h` : "", x.hs50 ? `HS 50 % : ${x.hs50} h` : "", x.absNonRemJours ? `Absence : ${x.absNonRemJours} j` : "", ...x.lignes.map((l) => `${l.libelle} : ${eur(l.montant)} €`)].filter(Boolean).join(" · ") || "aucune";
  };
  return (
    <main>
      <h1>{`① Saisie des variables · ${libelleMois(p.annee, p.mois)}`}</h1>
      <BandeauCycle db={db} idPeriode={p.id} courante="variables" chemin="/paie/variables" periodes={periodes} />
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

      <div className="carte action-cycle">
        <p><strong>{etapeV?.detail}</strong></p>
        {etapeV?.statut !== "termine" && <FormulaireAction action={validerVariablesAction} bouton="Valider les variables du mois"><input type="hidden" name="periode" value={p.id} /></FormulaireAction>}
      </div>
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
      {histo.length > 0 && (
        <details className="carte" id="historique-variables">
          <summary><strong>Historique des modifications ({histo.length})</strong> : l&apos;ancienne valeur est conservée</summary>
          <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Historique des variables">
            <table>
              <thead><tr><th>Le</th><th>Salarié</th><th>Avant</th><th>Après</th><th>Origine</th></tr></thead>
              <tbody>{histo.map(({ h, prenom, nom }) => <tr key={h.id}><td>{h.le.toLocaleString("fr-FR", { timeZone: "Europe/Paris" })}</td><td>{nom.toUpperCase()} {prenom}</td><td>{resume(h.avant)}</td><td>{resume(h.apres)}</td><td>{h.source}</td></tr>)}</tbody>
            </table>
          </div>
        </details>
      )}
    </main>
  );
}
