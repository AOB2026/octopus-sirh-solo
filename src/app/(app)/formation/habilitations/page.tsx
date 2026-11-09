import Link from "next/link";
import { getDb } from "@/db";
import { exigerSession } from "@/lib/session";
import { getDateReference } from "@/lib/parametres";
import { listerHabilitations, tableauHabilitations, type Acteur } from "@/lib/formation-db";
import { LIBELLE_ETAT, type EtatHabilitation } from "@/lib/formation";
import { frDate } from "@/lib/gta";
import { collaborateurs } from "@/db/schema";
import { OngletsFormation } from "../onglets";
import { FormulaireHabilitation, BasculeHabilitation, Obtention } from "../formulaires";

export const dynamic = "force-dynamic";
const COULEUR: Record<EtatHabilitation, string> = { valide: "vert", a_renouveler: "orange", expiree: "rouge", manquante: "gris" };

export default async function Habilitations({ searchParams }: { searchParams: Promise<{ service?: string; habilitation?: string; etat?: string }> }) {
  const s = await exigerSession();
  const p = await searchParams;
  const db = await getDb(); const ref = (await getDateReference(db)).date;
  const a: Acteur = { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role };
  const rh = s.role === "RH_ADMIN";
  const toutes = await tableauHabilitations(db, a, ref);
  const lignes = toutes.filter((l) => (!p.service || l.service === p.service) && (!p.habilitation || String(l.idHabilitation) === p.habilitation) && (!p.etat || l.etat === p.etat));
  const habs = await listerHabilitations(db, true);
  const services = [...new Set(toutes.map((l) => l.service))].sort();
  const compte = (e: EtatHabilitation) => toutes.filter((l) => l.etat === e).length;
  const peutSaisir = s.role !== "COLLABORATEUR";
  void collaborateurs;
  return (
    <main>
      <div className="page-entete"><h1>Formation</h1></div>
      <OngletsFormation actif="habilitations" role={s.role} badges={{ habilitations: compte("expiree") + compte("a_renouveler") }} />
      <p className="sous-titre">{rh ? "Suivi des habilitations obligatoires de toute l'entreprise." : s.role === "MANAGER" ? "Habilitations obligatoires de votre équipe." : "Vos habilitations obligatoires."} Une habilitation est « à renouveler » dans les 90 jours qui précèdent son expiration.</p>
      <div className="grille" style={{ marginBottom: 12 }}>
        <div className="kpi erreur"><div className="kpi-valeur">{compte("expiree")}</div><div className="kpi-libelle">expirée{compte("expiree") > 1 ? "s" : ""}</div></div>
        <div className="kpi alerte"><div className="kpi-valeur">{compte("a_renouveler")}</div><div className="kpi-libelle">à renouveler dans 90 jours</div></div>
        <div className="kpi"><div className="kpi-valeur">{compte("manquante")}</div><div className="kpi-libelle">non obtenue{compte("manquante") > 1 ? "s" : ""}</div></div>
        <div className="kpi ok"><div className="kpi-valeur">{compte("valide")}</div><div className="kpi-libelle">valide{compte("valide") > 1 ? "s" : ""}</div></div>
      </div>
      <form className="filtres" method="get">
        <select name="habilitation" defaultValue={p.habilitation ?? ""} aria-label="Habilitation"><option value="">Toutes les habilitations</option>{habs.filter((h) => h.actif).map((h) => <option key={h.id} value={h.id}>{h.nom}</option>)}</select>
        {s.role !== "COLLABORATEUR" && <select name="service" defaultValue={p.service ?? ""} aria-label="Service"><option value="">Tous les services</option>{services.map((x) => <option key={x}>{x}</option>)}</select>}
        <select name="etat" defaultValue={p.etat ?? ""} aria-label="Statut"><option value="">Tous les statuts</option>{Object.entries(LIBELLE_ETAT).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        <button type="submit">Filtrer</button>
      </form>
      {lignes.length === 0 ? <div className="vide">{habs.length === 0 ? "Aucune habilitation n'est paramétrée." : "Aucune ligne ne correspond à ces critères."}</div> : (
        <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Tableau (défilement horizontal possible)"><table>
          <thead><tr><th>Personne</th><th>Habilitation</th><th>Obtenue le</th><th>Expire le</th><th>Statut</th>{peutSaisir && <th>Nouvelle obtention</th>}</tr></thead>
          <tbody>{lignes.slice(0, 200).map((l) => (
            <tr key={`${l.idHabilitation}-${l.idCollaborateur}`}>
              <td><Link href={`/collaborateurs/${l.idCollaborateur}`}>{l.nom} {l.prenom}</Link><br /><small style={{ color: "var(--discret)" }}>{l.service} · {l.poste}</small></td>
              <td>{l.habilitation}</td><td>{frDate(l.dateObtention)}</td><td>{frDate(l.dateExpiration)}</td>
              <td><span className={`badge ${COULEUR[l.etat]}`}>{LIBELLE_ETAT[l.etat]}</span>{l.jours !== null && l.etat !== "valide" && <><br /><small style={{ color: "var(--discret)" }}>{l.jours < 0 ? `depuis ${-l.jours} j` : `dans ${l.jours} j`}</small></>}</td>
              {peutSaisir && <td>{l.idCollaborateur === s.idCollaborateur && !rh ? "—" : <Obtention idHabilitation={l.idHabilitation} idCollaborateur={l.idCollaborateur} libelle={`${l.nom} ${l.prenom}`} />}</td>}
            </tr>))}</tbody>
        </table></div>
      )}
      {lignes.length > 200 && <p className="sous-titre">200 premières lignes affichées sur {lignes.length} : affinez avec les filtres.</p>}

      {rh && (
        <>
          <h2>Paramétrage des habilitations</h2>
          <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Tableau (défilement horizontal possible)"><table>
            <thead><tr><th>Habilitation</th><th>Validité</th><th>Population concernée</th><th>État</th><th></th></tr></thead>
            <tbody>{habs.map((h) => (
              <tr key={h.id}><td><strong>{h.nom}</strong></td><td>{h.dureeValiditeMois} mois</td>
                <td>{h.services || h.postes ? <>{h.services && <>services : {h.services}</>}{h.services && h.postes ? " · " : ""}{h.postes && <>postes : {h.postes}</>}</> : "Tout le personnel"}</td>
                <td><span className={`badge ${h.actif ? "vert" : "gris"}`}>{h.actif ? "Active" : "Désactivée"}</span></td><td><BasculeHabilitation id={h.id} actif={h.actif} /></td></tr>))}</tbody>
          </table></div>
          <h2>Nouvelle habilitation</h2>
          <FormulaireHabilitation />
        </>
      )}
    </main>
  );
}
