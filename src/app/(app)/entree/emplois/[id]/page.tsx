import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/db";
import { collaborateurs } from "@/db/schema";
import { exigerRole } from "@/lib/session";
import { detailEmploi } from "@/lib/entree-db";
import { fourchette, niveauGrille, SECTIONS_FICHE } from "@/lib/entree";
import { ETABLISSEMENTS } from "@/lib/organisation";
import { FormulaireAction } from "@/components/formulaire-action";
import { ficheEmploiAction } from "../../actions";
import { AjoutPosition } from "../../ajout-position";
import { modifierEmploiAction } from "../../actions-lot80";
import { emplois } from "@/db/schema";
import { classifications } from "@/lib/entree-db";
import { GRILLE } from "@/lib/entree";

export const dynamic = "force-dynamic";
const STATUT: Record<string, string> = { ouvert: "À pourvoir", pourvu: "Pourvue", ferme: "Fermée" };
const COUL: Record<string, string> = { ouvert: "orange", pourvu: "vert", ferme: "gris" };

/** Détail d'un code emploi : caractéristiques, grille, emploi du manager, fiche (4 rubriques), positions. */
export default async function Emploi({ params }: { params: Promise<{ id: string }> }) {
  await exigerRole("RH_ADMIN");
  const id = Number((await params).id), db = await getDb();
  const d = Number.isInteger(id) ? await detailEmploi(db, id) : null;
  if (!d) notFound();
  const { e } = d, g = niveauGrille(e.codeGrille);
  const opt = (await db.select({ id: collaborateurs.idCollaborateur, prenom: collaborateurs.prenom, nom: collaborateurs.nom, statut: collaborateurs.statut }).from(collaborateurs))
    .filter((c) => c.statut !== "sorti").sort((x, y) => x.nom.localeCompare(y.nom)).map((m) => ({ valeur: String(m.id), libelle: `${m.nom} ${m.prenom} (${m.id})` }));
  const tous = await db.select({ id: emplois.id, code: emplois.code, intitule: emplois.intitule, service: emplois.codeService }).from(emplois);
  const services = [...new Set(tous.map((x) => x.service))].sort(), classes = await classifications(db);
  return (
    <main>
      <p><Link href="/entree">← Codes Emploi</Link></p>
      <h1>{e.code} · {e.intitule}</h1>
      <p className="sous-titre">{e.codeService} · {e.bu} · {e.niveauClassification} ({e.csp})</p>
      <dl className="carte fiche">
        <div className="champ"><dt>Code grille</dt><dd><Link href={`/entree?vue=grille#grille-${g.code}`}>{g.code} · {g.libelle}</Link> ({fourchette(g)})</dd></div>
        <div className="champ"><dt>Type de contrat</dt><dd>{`${e.typeContrat}${e.dateFinPrevue ? ` jusqu'au ${e.dateFinPrevue.split("-").reverse().join("/")}` : ""}`}</dd></div>
        <div className="champ"><dt>Emploi du manager</dt><dd>{d.manager ? <Link href={`/entree/emplois/${d.manager.id}`}>{d.manager.code} · {d.manager.intitule}</Link> : "—"}</dd></div>
        <div className="champ"><dt>Emplois encadrés</dt><dd>{d.subordonnes.length ? d.subordonnes.map((x, i) => <span key={x.id}>{i ? ", " : ""}<Link href={`/entree/emplois/${x.id}`}>{x.code}</Link></span>) : "—"}</dd></div>
      </dl>
      <details className="carte" id="modifier-emploi">
        <summary><strong>Modifier les éléments clés du code emploi</strong></summary>
        <p className="sous-titre">Le code {e.code} reste identique (il est repris par les positions) ; les positions existantes gardent leurs propres caractéristiques.</p>
        <FormulaireAction action={modifierEmploiAction} bouton="Enregistrer les modifications" className="formulaire">
          <input type="hidden" name="id" value={e.id} />
          <label>Intitulé<input name="intitule" defaultValue={e.intitule} required maxLength={100} /></label>
          <label>Service<select name="codeService" defaultValue={e.codeService}>{services.map((x) => <option key={x}>{x}</option>)}</select></label>
          <label>Classification<select name="niveauClassification" defaultValue={e.niveauClassification}>{[...new Set([e.niveauClassification, ...classes])].map((x) => <option key={x}>{x}</option>)}</select></label>
          <label>Code grille<select name="codeGrille" defaultValue={String(e.codeGrille)}>{GRILLE.map((x) => <option key={x.code} value={x.code}>{x.code} · {x.libelle} ({fourchette(x)})</option>)}</select></label>
          <label>Type de contrat<select name="typeContrat" defaultValue={e.typeContrat}>{["CDI", "CDD", "Alternance", "Stage", "Freelance"].map((x) => <option key={x}>{x}</option>)}</select></label>
          <label>Date de fin prévue (hors CDI)<input type="date" name="dateFinPrevue" defaultValue={e.dateFinPrevue ?? ""} /></label>
          <label>Emploi du manager<select name="idEmploiManager" defaultValue={e.idEmploiManager ? String(e.idEmploiManager) : ""}><option value="">Aucun</option>{tous.filter((x) => x.id !== e.id).sort((x, y) => x.code.localeCompare(y.code)).map((x) => <option key={x.id} value={x.id}>{x.code} · {x.intitule}</option>)}</select></label>
        </FormulaireAction>
      </details>
      <section aria-labelledby="t-pos">
        <h2 id="t-pos">Positions ({d.positions.length})</h2>
        <p className="ajout-position">Ajouter une position <AjoutPosition emploi={{ id: e.id, code: e.code, intitule: e.intitule, service: e.codeService, classification: e.niveauClassification, typeContrat: e.typeContrat, grille: `${g.code} · ${fourchette(g)}`, salaireDefaut: g.min }} etablissements={ETABLISSEMENTS} managers={opt} salaries={opt} /></p>
        {d.positions.length === 0 ? <p className="vide">Aucune position : ajoutez-en une avec le bouton +.</p> : (
          <ul className="liste-simple">{d.positions.map((x) => <li key={x.p.id}><div><Link href={`/entree/postes/${x.p.id}`}><strong>{x.p.code}</strong></Link> · {x.p.etablissement} · {x.titulaire ?? "sans titulaire"}{x.mPrenom ? <small>{` · Manager : ${x.mPrenom} ${x.mNom}`}</small> : null}</div>
            <span className={`badge ${COUL[x.p.statut]}`}>{STATUT[x.p.statut]}</span></li>)}</ul>)}
      </section>
      <section aria-labelledby="t-fiche">
        <h2 id="t-fiche">Fiche de l&apos;emploi</h2>
        <FormulaireAction action={ficheEmploiAction} bouton="Enregistrer la fiche" className="carte formulaire pleine-largeur">
          <input type="hidden" name="id" value={e.id} />
          {SECTIONS_FICHE.map(([k, t]) => <label key={k}>{t}<textarea name={k} rows={k === "mission" ? 2 : 5} maxLength={3000} defaultValue={d.fiche[k]} /></label>)}
        </FormulaireAction>
      </section>
    </main>
  );
}
