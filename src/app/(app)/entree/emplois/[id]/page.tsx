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
