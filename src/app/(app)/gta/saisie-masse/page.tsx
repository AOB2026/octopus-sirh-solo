import { exigerRole } from "@/lib/session";
import { getDb } from "@/db";
import { getDateReference } from "@/lib/parametres";
import { ajouterJours } from "@/lib/gta";
import { lundi, varGta, FAMILLES, VARIABLES_GTA } from "@/lib/gta-temps";
import { listerTraitements, matrice, MODES, MODES_EDITABLES, TRIS_MATRICE, type ModeAffichage, type ModeSaisie } from "@/lib/gta-masse-db";
import { ETABLISSEMENTS, SOCIETES } from "@/lib/organisation";
import { salariesGta } from "@/lib/gta-temps-db";
import { premierJ, dernierJ } from "@/lib/gta-periodes-db";
import { FormulaireAction } from "@/components/formulaire-action";
import { GtaNav } from "@/components/gta-nav";
import { MatriceGta } from "@/components/matrice-gta";
import { annulerTraitementAction } from "../../gta-masse-actions";

export const dynamic = "force-dynamic";
const AIDE: Record<ModeAffichage, string> = {
  horaires: "Cellule : 09:00-17:30/30 (pause en minutes) ou RE pour un repos. Crée un planning ponctuel qui remplace l'horaire du cycle.",
  badgeages: "Cellule : 08:58-12:30,13:00-17:31 (paires entrée-sortie). Les badgeages existants du jour sont remplacés ; les originaux restent dans l'historique.",
  absences: "Consultation : CP, RTT, MAL, ANR, AUT (« ? » = demande en attente). Les absences se saisissent par une demande, pour respecter le circuit de validation et les soldes.",
  variables: "Cellule : quantité de la variable choisie (0 annule les saisies du jour).",
  compteurs: "Consultation : temps validé par jour.", anomalies: "Consultation : anomalie la plus grave du jour (code).",
};

function periode(choix: string, ref: string, d?: string, f?: string): [string, string] {
  const hier = ajouterJours(ref, -1), [a, m] = [Number(ref.slice(0, 4)), Number(ref.slice(5, 7))];
  switch (choix) {
    case "aujourdhui": return [ref, ref];
    case "hier": return [hier, hier];
    case "semaine": return [lundi(ref), ajouterJours(lundi(ref), 6)];
    case "semaine_prec": return [ajouterJours(lundi(ref), -7), ajouterJours(lundi(ref), -1)];
    case "mois": return [premierJ(a, m), dernierJ(a, m)];
    case "mois_prec": { const pa = m === 1 ? a - 1 : a, pm = m === 1 ? 12 : m - 1; return [premierJ(pa, pm), dernierJ(pa, pm)]; }
    default: return [d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : ajouterJours(lundi(ref), -7), f && /^\d{4}-\d{2}-\d{2}$/.test(f) ? f : ajouterJours(lundi(ref), -1)];
  }
}

export default async function SaisieMasse({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const s = await exigerRole("RH_ADMIN", "MANAGER");
  const a = { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role };
  const sp = await searchParams, un = (k: string) => (Array.isArray(sp[k]) ? (sp[k] as string[])[0] : (sp[k] as string | undefined));
  const db = await getDb(), ref = (await getDateReference(db)).date;
  const mode = ((un("mode") ?? "horaires") in MODES ? un("mode") ?? "horaires" : "horaires") as ModeAffichage;
  const code = varGta(un("code") ?? "") ? un("code")! : "DIMANCHE";
  const choix = un("periode") ?? "semaine_prec";
  let [debut, fin] = periode(choix, ref, un("debut"), un("fin"));
  if (fin < debut) [debut, fin] = [fin, debut];
  const jours = ([] as string[]).concat(sp.j ?? []).map(Number).filter((x) => x >= 1 && x <= 7);
  const ids = ([] as string[]).concat(sp.ids ?? []).map(Number).filter(Number.isInteger);
  const visibles = await salariesGta(db, a), services = [...new Set(visibles.map((c) => c.codeService))].sort();
  const m = await matrice(db, a, { mode, code, debut, fin, service: un("service") || undefined, manager: Number(un("manager")) || undefined, ids: ids.length ? ids : undefined, jours, travaillesSeulement: un("travailles") === "1",
    etablissement: un("etablissement") || undefined, societe: un("societe") || undefined, q: un("q") || undefined, tri: ((un("tri") ?? "nom") in TRIS_MATRICE ? un("tri") ?? "nom" : "nom") as keyof typeof TRIS_MATRICE }, ref);
  const editable = (MODES_EDITABLES as string[]).includes(mode);
  const traitements = await listerTraitements(db, a, 15);
  const q = new URLSearchParams({ mode, code, debut, fin, ...(un("service") ? { service: un("service")! } : {}), ...(un("manager") ? { manager: un("manager")! } : {}) });
  return (
    <main className="page-large">
      <GtaNav actif="/gta/saisie-masse" role={s.role} />
      <h1>Saisie en masse</h1>
      <form method="get" className="carte formulaire pleine-largeur">
        <div className="panneau-requete">
          <label>Mode<select name="mode" defaultValue={mode}>{Object.entries(MODES).map(([k, l]) => <option key={k} value={k}>{l}{(MODES_EDITABLES as string[]).includes(k) ? "" : " (consultation)"}</option>)}</select></label>
          <label>Variable (mode variables)<select name="code" defaultValue={code}>{Object.entries(FAMILLES).map(([f, l]) => <optgroup key={f} label={l}>{VARIABLES_GTA.filter((v) => v.famille === f).map((v) => <option key={v.code} value={v.code}>{v.libelle} ({v.unite})</option>)}</optgroup>)}</select></label>
          <label>Période<select name="periode" defaultValue={choix}><option value="aujourdhui">Aujourd&apos;hui</option><option value="hier">Hier</option><option value="semaine">Cette semaine</option><option value="semaine_prec">Semaine précédente</option><option value="mois">Ce mois</option><option value="mois_prec">Mois précédent</option><option value="perso">Période personnalisée</option></select></label>
          <label>Du (personnalisée)<input type="date" name="debut" defaultValue={debut} /></label><label>Au<input type="date" name="fin" defaultValue={fin} /></label>
          {s.role === "RH_ADMIN" && <label>Service (rayon)<select name="service" defaultValue={un("service") ?? ""}><option value="">Tous</option>{services.map((x) => <option key={x}>{x}</option>)}</select></label>}
          {s.role === "RH_ADMIN" && <label>Manager (équipe)<select name="manager" defaultValue={un("manager") ?? ""}><option value="">Tous</option>{[...new Set(visibles.map((c) => c.idManager).filter((x): x is number => !!x))].map((id) => { const c = visibles.find((x) => x.idCollaborateur === id); return <option key={id} value={id}>{c ? `${c.prenom} ${c.nom}` : id}</option>; })}</select></label>}
          {s.role === "RH_ADMIN" && <label>Établissement<select name="etablissement" defaultValue={un("etablissement") ?? ""}><option value="">Tous</option>{ETABLISSEMENTS.map((x) => <option key={x}>{x}</option>)}</select></label>}
          {s.role === "RH_ADMIN" && <label>Entreprise<select name="societe" defaultValue={un("societe") ?? ""}><option value="">Toutes</option>{SOCIETES.map((x) => <option key={x}>{x}</option>)}</select></label>}
          <label>Salarié (nom ou matricule)<input type="search" name="q" defaultValue={un("q") ?? ""} /></label>
          <label>Trier par<select name="tri" defaultValue={un("tri") ?? "nom"}>{Object.entries(TRIS_MATRICE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label>Salariés (facultatif)<select name="ids" multiple size={4} defaultValue={ids.map(String)}>{visibles.map((c) => <option key={c.idCollaborateur} value={c.idCollaborateur}>{c.nom} {c.prenom}</option>)}</select></label>
        </div>
        <fieldset><legend>Jours affichés</legend>{["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"].map((n, i) => <label key={n} className="case"><input type="checkbox" name="j" value={i + 1} defaultChecked={jours.includes(i + 1)} /> {n}</label>)}
          <label className="case"><input type="checkbox" name="travailles" value="1" defaultChecked={un("travailles") === "1"} /> Verrouiller les jours non planifiés</label></fieldset>
        <button type="submit">Afficher la matrice</button>
      </form>
      <p className="sous-titre">{m.lignes.length} salarié(s) × {m.dates.length} jour(s) du {debut.split("-").reverse().join("/")} au {fin.split("-").reverse().join("/")}{m.tronque ? " (150 salariés au plus : affinez le périmètre)" : ""}. <a href={`/api/gta/masse?${q.toString()}`}>Exporter en Excel</a></p>
      <MatriceGta key={`${mode}-${code}-${debut}-${fin}-${m.lignes.length}`} mode={mode} code={code} editable={editable} dates={m.dates} lignes={m.lignes} aide={AIDE[mode]} unite={varGta(code)?.unite ?? ""} variables={VARIABLES_GTA.map((v) => ({ code: v.code, libelle: v.libelle, unite: v.unite, famille: v.famille }))} familles={FAMILLES} />
      {traitements.length > 0 && <>
        <h2>Derniers traitements</h2>
        <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Traitements de saisie en masse (défilement horizontal possible)">
          <table><thead><tr><th>Identifiant</th><th>Date</th><th>Auteur</th><th>Saisie</th><th>Cellules</th><th>Statut</th><th>Annulation</th></tr></thead>
            <tbody>{traitements.map(({ t, email }) => <tr key={t.id}><td><code>{t.id.slice(0, 8)}</code></td><td>{t.creeLe.toLocaleString("fr-FR", { timeZone: "Europe/Paris", dateStyle: "short", timeStyle: "short" })}</td><td>{email}</td><td>{t.description}<br /><span className="sous-titre">{(t.perimetre as { commentaire?: string }).commentaire}</span></td><td>{t.nbLignes}</td>
              <td>{t.statut === "annule" ? <span className="badge gris">Annulé {t.annuleLe?.toLocaleDateString("fr-FR")}</span> : <span className="badge vert">Appliqué</span>}</td>
              <td>{t.statut !== "annule" && (s.role === "RH_ADMIN" || t.idAuteur === s.idUtilisateur) && <FormulaireAction action={annulerTraitementAction} bouton="Annuler le traitement" secondaire className="formulaire compact"><input type="hidden" name="id" value={t.id} /><label>Motif<input name="motif" required minLength={3} /></label></FormulaireAction>}</td></tr>)}</tbody></table>
        </div>
      </>}
      <p className="sous-titre">Saisie réservée aux managers (leur équipe) et à la RH. {editable ? `Mode modifiable : ${MODES[mode as ModeSaisie]}.` : ""}</p>
    </main>
  );
}
