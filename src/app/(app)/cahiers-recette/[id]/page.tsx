import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/db";
import { exigerRole } from "@/lib/session";
import { CAHIERS, STATUTS_RECETTE } from "@/lib/cahiers-recette";
import { campagneRecette } from "@/lib/recette-db";
import { FormulaireAction } from "@/components/formulaire-action";
import { cloreCampagneAction, noterCasAction } from "../actions";

export const dynamic = "force-dynamic";

export default async function CampagneRecette({ params }: { params: Promise<{ id: string }> }) {
  await exigerRole("RH_ADMIN");
  const id = Number((await params).id);
  const d = Number.isInteger(id) ? await campagneRecette(await getDb(), id) : null;
  if (!d) notFound();
  const { campagne: c, synthese: y } = d, close = c.statut === "close";
  const res = new Map(d.resultats.map((r) => [`${r.cas}#${r.etape}`, r]));
  return (
    <main className="page-large">
      <p><Link href="/cahiers-recette">← Cahiers de recette</Link></p>
      <h1>{c.nom}</h1>
      <p className="sous-titre">{`Environnement : ${c.environnement} · ${close ? "close" : "en cours"} · avancement ${y.avancement} % · réussite ${y.reussite} %`} · <a href={`/api/cahiers-recette/${c.id}?format=pdf`}>Procès-verbal PDF</a> · <a href={`/api/cahiers-recette/${c.id}?format=xlsx`}>Excel</a></p>
      <div className="grille">
        <div className="kpi ok"><div className="kpi-valeur">{y.ok}</div><div className="kpi-libelle">Étapes OK</div></div>
        <div className={`kpi${y.ko ? " erreur" : ""}`}><div className="kpi-valeur">{y.ko}</div><div className="kpi-libelle">Étapes KO</div></div>
        <div className="kpi alerte"><div className="kpi-valeur">{y.nt}</div><div className="kpi-libelle">Étapes non testées</div></div>
      </div>
      <h2>Synthèse par cas</h2>
      <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Synthèse par cas (défilement horizontal possible)">
        <table><thead><tr><th>Cas</th><th>Module</th><th>Titre</th><th>OK</th><th>KO</th><th>Non testé</th><th>Verdict</th></tr></thead>
          <tbody>{y.parCas.map((x) => <tr key={x.code}><td><a href={`#${x.code}`}>{x.code}</a></td><td>{x.module}</td><td>{x.titre}</td><td>{x.ok}</td><td>{x.ko}</td><td>{x.nt}</td><td><span className={`badge ${x.verdict === "OK" ? "ok" : x.verdict === "KO" ? "ko" : "gris"}`}>{x.verdict}</span></td></tr>)}</tbody></table>
      </div>
      {CAHIERS.map((cas) => (
        <section key={cas.code} id={cas.code} className="carte cas-recette" aria-labelledby={`t-${cas.code}`}>
          <h2 id={`t-${cas.code}`}>{`${cas.code} · ${cas.titre}`}</h2>
          <p className="sous-titre">{`${cas.module} · profil ${cas.profil} · prérequis : ${cas.prerequis} · parcours automatisé : ${cas.e2e}`}</p>
          <FormulaireAction action={noterCasAction} bouton={`Enregistrer ${cas.code}`} afficherBouton={!close} className="formulaire-recette">
            <input type="hidden" name="campagne" value={c.id} /><input type="hidden" name="cas" value={cas.code} />
            {cas.etapes.map((e, i) => {
              const r = res.get(`${cas.code}#${i + 1}`);
              return (
                <div key={i} className="etape-recette">
                  <span className="etape-num">{i + 1}</span>
                  <div><strong>Action</strong><br />{e.action}</div>
                  <div><strong>Résultat attendu</strong><br />{e.attendu}</div>
                  <div>
                    <div className="choix-statut" role="radiogroup" aria-label={`Étape ${i + 1}`}>
                      {(Object.keys(STATUTS_RECETTE) as (keyof typeof STATUTS_RECETTE)[]).map((k) => <label key={k}><input type="radio" name={`s${i + 1}`} value={k} defaultChecked={(r?.statut ?? "NT") === k} disabled={close} /> {STATUTS_RECETTE[k]}</label>)}
                    </div>
                    <input name={`c${i + 1}`} defaultValue={r?.commentaire ?? ""} placeholder="Commentaire (obligatoire si KO)" aria-label={`Commentaire étape ${i + 1}`} disabled={close} />
                    {r?.testeur && <span className="discret">{`${r.testeur} · ${r.majLe.toLocaleDateString("fr-FR")}`}</span>}
                  </div>
                </div>);
            })}
          </FormulaireAction>
        </section>
      ))}
      {!close && <FormulaireAction action={cloreCampagneAction} bouton="Clore la campagne (procès-verbal figé)" secondaire className="carte formulaire compact"><input type="hidden" name="campagne" value={c.id} /></FormulaireAction>}
    </main>
  );
}
