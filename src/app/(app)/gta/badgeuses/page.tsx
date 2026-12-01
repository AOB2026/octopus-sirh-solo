import Link from "next/link";
import { exigerRole } from "@/lib/session";
import { getDb } from "@/db";
import { GtaNav } from "@/components/gta-nav";
import { FormulaireAction } from "@/components/formulaire-action";
import { listerBadgeuses } from "@/lib/badgeuses-db";
import { LIBELLE_STATUT_BADGEUSE, MESSAGE_SIEGE, MESSAGE_SIEGE_COURT, NB_MAX_BADGEUSES_PAR_SITE } from "@/lib/badgeuses";
import { creerBadgeuseAction } from "./actions";

export const dynamic = "force-dynamic";

/** Gestion des badgeuses (lot 83) : badgeuses rattachées à chaque établissement, réservé à l'administration RH. */
export default async function GestionBadgeuses({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await exigerRole("RH_ADMIN");
  const sp = await searchParams, db = await getDb();
  const d = (await listerBadgeuses(db, { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }, { etablissementId: Number(sp.etablissement) || undefined }))!;
  const k = d.indicateurs;
  const kpis: [string, number, string][] = [["Nombre total de badgeuses", k.total, ""], ["Badgeuses actives", k.actives, "ok"], ["Badgeuses inactives", k.inactives, k.inactives ? "alerte" : ""], ["Sites équipés", k.sitesEquipes, ""], ["Sites sans badgeuse", k.sitesSans, ""]];
  const siegeChoisi = d.site && !d.site.badgeage;
  return (
    <main>
      <GtaNav actif="/gta/badgeuses" role={s.role} />
      <h1>Gestion des badgeuses</h1>
      <p className="sous-titre">Chaque site opérationnel dispose de {NB_MAX_BADGEUSES_PAR_SITE} badgeuses. Le siège n&apos;en a aucune : sa population est exclusivement cadre et n&apos;est pas soumise au badgeage. Données de démonstration.</p>
      <section className="grille" aria-label="Indicateurs des badgeuses">{kpis.map(([l, v, c]) => <div key={l} className={`kpi ${c}`}><div className="kpi-valeur">{v}</div><div className="kpi-libelle">{l}</div></div>)}</section>
      <form className="filtres" method="get">
        <label>Établissement<select name="etablissement" defaultValue={d.site ? String(d.site.id) : ""}><option value="">Tous</option>{d.sites.map((e) => <option key={e.id} value={e.id}>{e.libelle}</option>)}</select></label>
        <button type="submit" className="secondaire">Filtrer</button>
      </form>
      {siegeChoisi ? (
        <div className="carte" role="status"><p><strong>{MESSAGE_SIEGE_COURT}</strong></p><p>{MESSAGE_SIEGE}</p></div>
      ) : (
        <>
          <p className="sous-titre" aria-live="polite">{d.lignes.length} badgeuse{d.lignes.length > 1 ? "s" : ""} affichée{d.lignes.length > 1 ? "s" : ""}{d.site ? ` · ${d.site.libelle}` : " · tous les établissements"}.</p>
          <div className="tableau-defilant">
            <table className="tableau-badgeuses">
              <caption className="sr-only">Badgeuses et établissement de rattachement</caption>
              <thead><tr><th scope="col">Nom de la badgeuse</th><th scope="col">Établissement de rattachement</th><th scope="col">Type de site</th><th scope="col">Statut</th><th scope="col">Actions</th></tr></thead>
              <tbody>{d.lignes.map((b) => (
                <tr key={b.id} data-etablissement={b.etablissementId}>
                  <td><strong>{b.nom}</strong></td><td>{b.etablissement}</td><td>{b.typeSite}</td>
                  <td><span className={`badge ${b.statut === "ACTIVE" ? "vert" : "gris"}`}>{LIBELLE_STATUT_BADGEUSE[b.statut]}</span></td>
                  <td><Link href={`/gta/badgeuses/${b.id}`} aria-label={`Voir les détails de ${b.nom}`}>Voir</Link></td>
                </tr>))}
                {!d.lignes.length && <tr><td colSpan={5}>Aucune badgeuse pour cet établissement.</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}
      <details className="carte">
        <summary>Ajouter une badgeuse</summary>
        <FormulaireAction action={creerBadgeuseAction} bouton="Ajouter la badgeuse" className="formulaire" vider>
          <p className="sous-titre">Contrôles : nom obligatoire et unique, établissement obligatoire, aucune badgeuse au siège, {NB_MAX_BADGEUSES_PAR_SITE} badgeuses au plus par site.</p>
          <label>Nom de la badgeuse<input name="nom" required maxLength={30} placeholder="ex. GON-BAD-03" /></label>
          <label>Établissement de rattachement<select name="etablissementId" required defaultValue=""><option value="" disabled>Choisir…</option>{d.sites.map((e) => <option key={e.id} value={e.id}>{e.libelle}</option>)}</select></label>
        </FormulaireAction>
      </details>
    </main>
  );
}
