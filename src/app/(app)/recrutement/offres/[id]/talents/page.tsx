import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/db";
import { exigerRole } from "@/lib/session";
import { talentsPourOffre } from "@/lib/ia-talents-db";
import { SEUIL_RESSOURCE, SITES, chargeUtile, type Site } from "@/lib/ia-talents";
import { criteresDepuis, paramsDepuis } from "@/lib/ia-talents-params";
import { FormulaireAction } from "@/components/formulaire-action";
import { diffuserAction } from "./actions";

export const dynamic = "force-dynamic";
const eur = (n: number) => n.toLocaleString("fr-FR", { maximumFractionDigits: 0 });

/** IA Talents (lot 78) : profils internes pour une offre, à partir de la fiche de poste ; formations si aucune ressource ; diffusion externe. */
export default async function Talents({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await exigerRole("RH_ADMIN");
  const id = Number((await params).id), sp = await searchParams;
  const u = new URLSearchParams(Object.entries(sp).filter(([, v]) => v !== undefined) as [string, string][]);
  const c = criteresDepuis(u), db = await getDb();
  const t = Number.isInteger(id) ? await talentsPourOffre(db, { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }, id, c) : null;
  if (!t) notFound();
  const o = t.offre, qs = paramsDepuis(c);
  const services = [...new Set(t.resultats.map((x) => x.profil.service).concat(c.service ? [c.service] : []))].sort();
  return (
    <main className="page-large">
      <p><Link href={`/recrutement/offres/${o.id}`}>← {o.intitule}</Link></p>
      <h1>IA Talents · {o.intitule}</h1>
      <p className="sous-titre">Le moteur compare la fiche de poste aux profils internes : compétences détenues (50 points), dernière note d&apos;entretien (20), potentiel (10), souhaits d&apos;évolution (10), proximité métier (10). Chaque score est expliqué : l&apos;outil propose, la RH décide (aucune décision automatisée).</p>

      <section className="carte" aria-labelledby="t-besoin">
        <h2 id="t-besoin">Fiche de poste analysée</h2>
        <p>{t.position ? <>Position <Link href={`/entree/postes/${t.position.id}`}>{t.position.code}</Link> · {t.position.etablissement}</> : "Offre sans position : seules ses compétences sont utilisées."}{t.emploi ? ` · emploi ${t.emploi.code}` : ""}</p>
        <p><strong>Compétences recherchées :</strong> {t.besoin.competences.length ? t.besoin.competences.map((x) => <span key={x} className="badge bleu" style={{ marginRight: 6 }}>{x}</span>) : "aucune : complétez l'offre ou la fiche de poste."}</p>
        {t.fiche && <details><summary>Voir la fiche de poste</summary><pre className="fiche-texte">{t.fiche}</pre></details>}
      </section>

      <h2>Rechercher des profils internes</h2>
      <form method="get" className="carte formulaire filtres-tableur">
        <label>Rechercher<input name="q" defaultValue={c.q ?? ""} placeholder="Nom, poste, compétence" /></label>
        <label>Service<select name="service" defaultValue={c.service ?? ""}><option value="">Tous</option>{services.map((x) => <option key={x} value={x}>{x}</option>)}</select></label>
        <label>Contrat<select name="contrat" defaultValue={c.contrat ?? ""}><option value="">Tous</option>{["CDI", "CDD", "Alternance", "Stage"].map((x) => <option key={x}>{x}</option>)}</select></label>
        <label>Score minimum<input name="min" inputMode="numeric" defaultValue={c.scoreMin ?? ""} placeholder="ex. 40" /></label>
        <label className="case"><input type="checkbox" name="positif" value="1" defaultChecked={c.entretienPositif} /> Entretien positif (3 ou 4 sur 4)</label>
        <button type="submit">Rechercher</button>
      </form>
      <p className="sous-titre" role="status">{`${t.resultats.length} profil(s) · meilleur score ${t.meilleurScore}/100 · `}<a href={`/api/recrutement/offres/${o.id}/talents?format=pdf&${qs}`}>Exporter en PDF</a> · <a href={`/api/recrutement/offres/${o.id}/talents?format=xlsx&${qs}`}>Exporter en Excel</a></p>
      <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Profils internes (défilement horizontal possible)">
        <table className="tableur">
          <thead><tr><th>#</th><th>Salarié</th><th>Poste actuel</th><th className="nombre">Score</th><th>Compétences détenues</th><th>À acquérir</th><th>Pourquoi</th></tr></thead>
          <tbody>{t.resultats.slice(0, 50).map((x, i) => (
            <tr key={x.profil.id} className={x.score >= SEUIL_RESSOURCE ? "talent-fort" : undefined}>
              <td>{i + 1}</td><td><Link href={`/collaborateurs/${x.profil.id}`}>{`${x.profil.prenom} ${x.profil.nom}`}</Link></td><td>{`${x.profil.poste} · ${x.profil.service}`}</td>
              <td className="nombre"><span className="jauge" style={{ ["--v" as string]: `${x.score}%` }} aria-hidden="true" /> <strong>{x.score}</strong></td>
              <td className="texte">{x.communes.join(", ")}</td><td className="texte">{x.manquantes.join(", ")}</td><td className="texte"><ul className="causes">{x.raisons.map((r, k) => <li key={k}>{r}</li>)}</ul></td>
            </tr>))}</tbody>
        </table>
      </div>

      {!t.ressource && (
        <section className="carte alerte-bloc" aria-labelledby="t-formations">
          <h2 id="t-formations">Pas de ressource interne suffisante : formations proposées</h2>
          <p className="sous-titre">{`Aucun salarié n'atteint ${SEUIL_RESSOURCE}/100. Pour les profils les plus proches, l'IA propose les formations du catalogue qui comblent les compétences manquantes.`}</p>
          <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Formations proposées (défilement horizontal possible)">
            <table><thead><tr><th>Compétence à acquérir</th><th>Formations du catalogue</th><th>Pour</th></tr></thead>
              <tbody>{t.propositions.map((p) => (
                <tr key={p.competence}><td><strong>{p.competence}</strong></td>
                  <td>{p.formations.length ? p.formations.map((f) => <div key={f.id}><Link href={`/formation`}>{f.intitule}</Link>{` · ${f.organisme} · ${f.dureeHeures} h · ${eur(f.coutUnitaire)} €`}</div>) : <span className="discret">Aucune formation au catalogue : à créer ou à acheter.</span>}</td>
                  <td>{p.pour.map((x) => `${x.nom} (${x.score})`).join(", ")}</td></tr>))}</tbody></table>
          </div>
        </section>
      )}

      <h2>Diffuser l&apos;offre sur les sites d&apos;emploi</h2>
      <p className="sous-titre">Connexion aux API d&apos;Indeed et de LinkedIn <strong>simulée</strong> : l&apos;annonce est mise au format attendu par chaque site et tracée au journal, sans envoi réel (aucune clé d&apos;API dans ce projet pédagogique). L&apos;offre doit d&apos;abord être publiée dans le SIRH.</p>
      <div className="grille">
        {(Object.keys(SITES) as Site[]).map((site) => {
          const d = t.diffusions.find((x) => x.site === site);
          return (
            <section key={site} className="carte">
              <h3>{SITES[site]}</h3>
              {d ? <p className="succes">{`Diffusée le ${d.le.toLocaleString("fr-FR", { timeZone: "Europe/Paris", dateStyle: "short", timeStyle: "short" })} · ${d.reference}`}</p> : <p className="discret">Pas encore diffusée.</p>}
              <FormulaireAction action={diffuserAction} bouton={d ? `Rediffuser sur ${SITES[site]}` : `Publier sur ${SITES[site]}`} className="formulaire compact">
                <input type="hidden" name="id" value={o.id} /><input type="hidden" name="site" value={site} />
              </FormulaireAction>
              <details><summary>Aperçu de l&apos;annonce envoyée (format de l&apos;API)</summary><pre className="fiche-texte">{JSON.stringify(chargeUtile(site, { id: o.id, intitule: o.intitule, description: o.description ?? o.intitule, lieu: t.position?.etablissement ?? "Paris", typeContrat: o.typeContrat, salaireAnnuel: t.position?.salaireReference ? Number(t.position.salaireReference) * 12 : null, entreprise: "Nereis", competences: t.besoin.competences }), null, 2)}</pre></details>
            </section>
          );
        })}
      </div>
    </main>
  );
}
