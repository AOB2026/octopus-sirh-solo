import Link from "next/link";
import { exigerRole } from "@/lib/session";
import { getDb } from "@/db";
import { getDateReference } from "@/lib/parametres";
import { getParamReg } from "@/lib/paie-reg-db";
import { calculerBulletinReg, CUMULS_VIDES, VARIABLES_REG_VIDES, type Categorie } from "@/lib/paie-reglementaire";
import { dernierJour, premierJour } from "@/lib/paie";
import { ApercuBulletin, eur } from "../apercu";

type SP = { brut?: string; categorie?: string; temps?: string; mutuelle?: string; tickets?: string; pas?: string; hs?: string };
const num = (v: string | undefined, d: number) => { const n = Number(String(v ?? "").replace(",", ".").replace(/\s/g, "")); return v === undefined || v === "" || !Number.isFinite(n) ? d : n; };

/** Simulateur « du brut au net » : même moteur que la paie, sur un salarié fictif, pour expliquer ou anticiper un bulletin. */
export default async function Simulateur({ searchParams }: { searchParams: Promise<SP> }) {
  await exigerRole("RH_ADMIN");
  const sp = await searchParams;
  const db = await getDb();
  const p = await getParamReg(db);
  const ref = (await getDateReference(db)).date;
  const [annee, mois] = ref.split("-").map(Number);
  const brut = Math.min(Math.max(num(sp.brut, 2500), 0), 100000), temps = Math.min(Math.max(num(sp.temps, 100), 10), 100) / 100, pas = Math.min(Math.max(num(sp.pas, 0), 0), 60);
  const categorie = (["cadre", "non_cadre", "apprenti", "stagiaire"].includes(sp.categorie ?? "") ? sp.categorie : "non_cadre") as Categorie;
  const hs = Math.min(Math.max(num(sp.hs, 0), 0), 100);
  const debut = premierJour(annee, mois), fin = dernierJour(annee, mois);
  const r = calculerBulletinReg({
    annee, mois, debut, fin, recurrents: [], cumuls: CUMULS_VIDES,
    variables: { ...VARIABLES_REG_VIDES, maladie: { ...VARIABLES_REG_VIDES.maladie }, lignes: [], hs25: hs },
    salarie: {
      id: 0, categorie, typeContrat: categorie === "apprenti" ? "Alternance" : categorie === "stagiaire" ? "Stage" : "CDI", salaireBase: brut, tauxTemps: temps, dateEmbauche: `${annee - 1}-01-01`, dateFinContrat: null, dateSortie: null,
      mutuelle: sp.mutuelle === "0" ? "dispense" : "affilie", prevoyance: true, pas: pas > 0 ? { mode: "personnalise", taux: pas } : { mode: "aucun", taux: 0 }, abonnementTransport: 0, tickets: sp.tickets === "1", soldeCp: 0, soldeRtt: 0,
    },
  }, p);
  const t = r.totaux;
  return (
    <main>
      <p><Link href="/paie">← Paie</Link></p>
      <h1>Simulateur du brut au net</h1>
      <p className="sous-titre">Calcul avec les barèmes {p.millesime} et le moteur de la paie complète, sur un salarié fictif embauché depuis moins d'un an, sans prime d'ancienneté ({String(mois).padStart(2, "0")}/{annee}, mois complet). Outil pédagogique pour expliquer ou anticiper un bulletin.</p>
      <form method="get" className="carte formulaire">
        <div className="deux-colonnes">
          <label>Salaire brut mensuel à temps plein (€)<input name="brut" inputMode="decimal" defaultValue={sp.brut ?? "2500"} /></label>
          <label>Catégorie<select name="categorie" defaultValue={categorie}><option value="non_cadre">Non-cadre</option><option value="cadre">Cadre</option><option value="apprenti">Apprenti</option><option value="stagiaire">Stagiaire</option></select></label>
          <label>Temps de travail (%)<input name="temps" inputMode="decimal" defaultValue={sp.temps ?? "100"} /></label>
          <label>Heures supplémentaires à 25 %<input name="hs" inputMode="decimal" defaultValue={sp.hs ?? ""} /></label>
          <label>Taux de prélèvement à la source (%)<input name="pas" inputMode="decimal" defaultValue={sp.pas ?? "0"} /></label>
          <label>Mutuelle<select name="mutuelle" defaultValue={sp.mutuelle ?? "1"}><option value="1">Affilié</option><option value="0">Dispensé</option></select></label>
          <label>Titres-restaurant<select name="tickets" defaultValue={sp.tickets ?? "0"}><option value="0">Non</option><option value="1">Oui</option></select></label>
        </div>
        <button type="submit">Calculer</button>
      </form>
      <div className="cartes-kpi">
        <div className="carte"><p className="sous-titre">Brut</p><p><strong>{eur(t.brut)} €</strong></p></div>
        <div className="carte"><p className="sous-titre">Net avant impôt</p><p><strong>{eur(t.netAvantImpot)} €</strong></p></div>
        <div className="carte"><p className="sous-titre">Net à payer</p><p><strong>{eur(t.netAPayer)} €</strong></p></div>
        <div className="carte"><p className="sous-titre">Coût employeur</p><p><strong>{eur(t.coutEmployeur)} €</strong></p></div>
        <div className="carte"><p className="sous-titre">Net / brut</p><p><strong>{t.brut > 0 ? ((t.netAvantImpot / t.brut) * 100).toFixed(1).replace(".", ",") : "0"} %</strong></p></div>
      </div>
      <ApercuBulletin r={r} />
    </main>
  );
}
