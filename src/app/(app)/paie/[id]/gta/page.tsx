import Link from "next/link";
import { notFound } from "next/navigation";
import { exigerRole } from "@/lib/session";
import { getDb } from "@/db";
import { apercuExportGta } from "@/lib/gta-export-paie";
import { varGta } from "@/lib/gta-temps";
import { libelleMois } from "@/lib/paie";
import { FormulaireAction } from "@/components/formulaire-action";
import { importerGtaPaieAction } from "../../../gta-temps-actions";

export const dynamic = "force-dynamic";
const eu = (x: number) => x.toLocaleString("fr-FR", { style: "currency", currency: "EUR" });

/** Import MANUEL des variables GTA dans une période de paie : prévisualisation, rapprochement, contrôle des doublons, confirmation. */
export default async function ImportGta({ params }: { params: Promise<{ id: string }> }) {
  const s = await exigerRole("RH_ADMIN");
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const r = await apercuExportGta(await getDb(), { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }, id);
  return (
    <main>
      <p><Link href={`/paie/${id}`}>← Période de paie</Link> · <Link href="/gta/periodes">GTA : clôture des périodes</Link></p>
      <h1>Import des variables GTA</h1>
      {!r.ok ? <p className="erreur" role="alert">{r.erreur}</p> : <>
        <p className="sous-titre">Période GTA de {libelleMois(r.apercu.periodePaie.annee, r.apercu.periodePaie.mois)} clôturée le {r.apercu.periodeGta.clotureLe?.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })}. Les heures supplémentaires et complémentaires de la paie sont remplacées par celles de la GTA ; les lignes d&apos;un import GTA précédent (marquées [GTA]) sont remplacées, sans doublon ; les autres saisies de paie sont conservées. Valorisation : taux horaire temps plein × majorations du référentiel des règles (valeurs fictives à valider).</p>
        {r.apercu.dejaExporte && <p className="avertissement" role="status">Un import a déjà été fait pour cette période : le refaire remplace l&apos;import précédent.</p>}
        <section className="grille">
          <div className="kpi"><div className="kpi-valeur">{r.apercu.attendus}</div><div className="kpi-libelle">Salariés de la période GTA</div></div>
          <div className="kpi ok"><div className="kpi-valeur">{r.apercu.prets}</div><div className="kpi-libelle">Prêts à importer</div></div>
          <div className={`kpi ${r.apercu.rejetes ? "erreur" : ""}`}><div className="kpi-valeur">{r.apercu.rejetes}</div><div className="kpi-libelle">Rejetés par la paie</div></div>
          <div className="kpi"><div className="kpi-valeur">{r.apercu.lignes.filter((l) => l.statut === "vide").length}</div><div className="kpi-libelle">Sans variable de paie</div></div>
        </section>
        <FormulaireAction action={importerGtaPaieAction} bouton="Confirmer l'import dans la paie">
          <input type="hidden" name="idPeriode" value={id} />
          <p className="sous-titre">L&apos;import est journalisé ; il peut être rejoué après une réouverture et une nouvelle clôture de la période GTA.</p>
        </FormulaireAction>
        <h2>Rapprochement GTA / paie</h2>
        <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Rapprochement (défilement horizontal possible)">
          <table><thead><tr><th>Salarié</th><th>Statut</th><th>Variables GTA</th><th>Effet sur la paie</th></tr></thead>
            <tbody>{r.apercu.lignes.filter((l) => l.statut !== "vide").map((l) => <tr key={l.id}>
              <td>{l.nom} ({l.id})</td>
              <td>{l.statut === "pret" ? <span className="badge vert">Prêt</span> : <span className="badge rouge">Rejeté</span>}{l.motif && <><br /><span className="sous-titre">{l.motif}</span></>}</td>
              <td>{l.gta.map((v) => `${varGta(v.code)?.libelle ?? v.code} : ${v.quantite.toLocaleString("fr-FR")} ${varGta(v.code)?.unite ?? ""}`).join(" · ")}</td>
              <td>{l.ecarts.join(" ; ")}{l.apres ? <>{l.ecarts.length ? <br /> : null}{l.apres.lignes.filter((x) => x.libelle.endsWith("[GTA]")).map((x) => `${x.libelle.replace(" [GTA]", "")} : ${eu(x.montant)}`).join(" · ")}</> : null}</td>
            </tr>)}</tbody></table>
        </div>
      </>}
    </main>
  );
}
