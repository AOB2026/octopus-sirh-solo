import { COLONNES, POPULATIONS, besoinPeriode, type Definition, type Parametres } from "@/lib/reporting";
import type { executer, destinataires, valeursFiltres } from "@/lib/reporting-db";
import { ListeFiltrable } from "@/components/liste-filtrable";
import { SelectRecherche } from "@/components/select-recherche";
import { ChoixPersonnes } from "./choix-personnes";
import { frDate } from "@/lib/gta";
import { enregistrerAction, modifierAction, supprimerAction } from "./actions";

type Rapport = { id: number; titre: string; description: string; partageUtilisateurs: number[]; partageServices: string[] };
const LIBELLES_FILTRES: Record<string, string> = { service: "Service", societe: "Entreprise", etablissement: "Localisation", csp: "CSP", manager: "Manager", type_contrat: "Type de contrat" };
const affiche = (v: string | number | null, format: string) => v === null || v === "" ? "—" : format === "date" && typeof v === "string" ? frDate(v) : format === "euro" ? `${Number(v).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €` : typeof v === "number" ? v.toLocaleString("fr-FR") : v;

/** Formulaire commun « Créer un nouveau rapport » et « régénérer / modifier un rapport ». */
export function Constructeur({ chemin, def, p, saisis = {}, rapport, proprietaire, titre, apercu, vals, dest, rh, erreur, ok }: {
  chemin: string; def: Definition; p: Parametres; saisis?: Partial<Parametres>; rapport?: Rapport; proprietaire: boolean; titre: string; apercu: Awaited<ReturnType<typeof executer>> | null;
  vals: Awaited<ReturnType<typeof valeursFiltres>>; dest: Awaited<ReturnType<typeof destinataires>>; rh: boolean; erreur?: string; ok?: string;
}) {
  const periode = besoinPeriode(def);
  const services = [...new Set(dest.map((d) => d.service))].sort();
  return (
    <form action={chemin} method="get" className="constructeur-rapport">
      {rapport && <input type="hidden" name="id" value={rapport.id} />}
      {erreur && <p className="erreur" role="alert">{erreur}</p>}
      {ok && <p className="succes" role="status">{ok === "modifie" ? "Rapport modifié." : "Rapport enregistré dans « Mes rapports »."}</p>}

      <section className="carte" aria-labelledby="t-col">
        <h2 id="t-col">1. Colonnes du rapport</h2>
        <ListeFiltrable nom="c" legende="Informations à afficher" placeholder="Rechercher une information (ex. ancienneté, formation)…" cochees={def.colonnes} ouvert={false}
          options={COLONNES.map((c) => ({ valeur: c.cle, libelle: c.libelle, groupe: c.groupe, detail: c.periode ? "sur la période" : c.rh && !rh ? "réservée aux RH" : undefined }))} />
      </section>

      <section className="carte" aria-labelledby="t-pop">
        <h2 id="t-pop">2. Population et filtres</h2>
        <div className="grille-filtres">
          <label>Population<select name="population" defaultValue={def.population}>{Object.entries(POPULATIONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          {(["service", "societe", "etablissement", "csp", "type_contrat"] as const).map((k) => (
            <label key={k}>{LIBELLES_FILTRES[k]}<select name={`f_${k}`} defaultValue={def.filtres[k] ?? ""}><option value="">Tous</option>{vals[k].map((v) => <option key={v} value={v}>{v}</option>)}</select></label>
          ))}
          <SelectRecherche nom="f_manager" libelle="Manager" vide="Tous" defaut={def.filtres.manager ?? ""} options={vals.manager.map((m) => ({ valeur: m.id, libelle: m.nom }))} />
          <ChoixPersonnes personnes={vals.personnes} choisies={def.filtres.personnes ? def.filtres.personnes.split(",") : []} texte={def.filtres.recherche ?? ""} />
        </div>
      </section>

      <section className="carte" aria-labelledby="t-date">
        <h2 id="t-date">3. Date ou période des données</h2>
        <p className="info">{periode ? "Ce rapport porte sur une période (colonnes « sur la période » ou entrées/sorties)." : "Ce rapport donne une photo à une date."} Champs vides : données à la date du jour et période du 1er janvier à aujourd&apos;hui.</p>
        <div className="grille-filtres">
          <label>Données au<input type="date" name="date" defaultValue={saisis.date ?? ""} /></label>
          <label>Période du<input type="date" name="debut" defaultValue={saisis.debut ?? ""} /></label>
          <label>au<input type="date" name="fin" defaultValue={saisis.fin ?? ""} /></label>
        </div>
      </section>

      <p className="boutons barre-actions-rapport">
        <button type="submit" name="apercu" value="1">Prévisualiser</button>
        <button type="submit" formAction="/api/reporting/export" className="secondaire">Exporter en Excel</button>
      </p>

      {apercu && (
        <section aria-labelledby="t-apercu">
          <h2 id="t-apercu">Aperçu</h2>
          {!def.colonnes.length ? <p className="info">Choisissez au moins une colonne.</p> : <>
            <p>{apercu.total} ligne{apercu.total > 1 ? "s" : ""} au total{periode ? ` · période du ${frDate(p.debut)} au ${frDate(p.fin)}` : ` · données au ${frDate(p.date)}`}. Aperçu des 10 premières.</p>
            {apercu.colonnes.some((c) => c.masquee) && <p className="info">Colonnes réservées aux RH, non affichées pour vous : {apercu.colonnes.filter((c) => c.masquee).map((c) => c.libelle).join(", ")}.</p>}
            <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Aperçu du rapport"><table className="apercu-rapport">
              <thead><tr>{apercu.colonnes.filter((c) => !c.masquee).map((c) => <th key={c.cle} scope="col">{c.libelle}</th>)}</tr></thead>
              <tbody>{apercu.lignes.slice(0, 10).map((l, i) => <tr key={i}>{apercu.colonnes.filter((c) => !c.masquee).map((c) => <td key={c.cle}>{affiche(l[c.cle], c.format)}</td>)}</tr>)}</tbody>
            </table></div>
          </>}
        </section>
      )}

      <section className="carte" aria-labelledby="t-enr">
        <h2 id="t-enr">{rapport ? "Enregistrer" : "4. Enregistrer le rapport"}</h2>
        <label>Titre du rapport<input name="titre" maxLength={120} defaultValue={titre} /></label>
        <label>Description (facultatif)<input name="description" maxLength={500} defaultValue={rapport?.description ?? ""} /></label>
        <details className="partage"><summary>Partager avec des personnes ou des services ({(rapport?.partageUtilisateurs.length ?? 0) + (rapport?.partageServices.length ?? 0)})</summary>
          <p className="info">Partage possible avec les RH et les managers. Chacun génère le rapport avec ses propres droits : un manager ne voit que son équipe et jamais les colonnes réservées aux RH.</p>
          <ListeFiltrable nom="partage_s" legende="Services" placeholder="Rechercher un service…" cochees={rapport?.partageServices ?? []}
            options={services.flatMap((s) => [{ valeur: s, libelle: s, groupe: "Tout le service (RH et managers)" }, { valeur: `${s}:managers`, libelle: s, groupe: "Seulement les managers du service" }])} />
          <ListeFiltrable nom="partage_u" legende="Personnes" placeholder="Rechercher une personne…" cochees={(rapport?.partageUtilisateurs ?? []).map(String)}
            options={dest.map((d) => ({ valeur: String(d.id), libelle: `${d.nom} ${d.prenom}`, detail: `${d.role === "RH_ADMIN" ? "RH" : "Manager"} · ${d.service}` }))} />
        </details>
        <p className="boutons">
          {rapport && proprietaire && <button type="submit" formAction={modifierAction}>Enregistrer les modifications</button>}
          <button type="submit" formAction={enregistrerAction} className={rapport && proprietaire ? "secondaire" : undefined}>{rapport ? "Enregistrer comme nouveau rapport" : "Enregistrer le rapport"}</button>
          {rapport && proprietaire && <button type="submit" formAction={supprimerAction} formNoValidate className="secondaire danger">Supprimer le rapport</button>}
        </p>
      </section>
    </form>
  );
}
