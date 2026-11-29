import Link from "next/link";
import { exigerRole } from "@/lib/session";
import { getDb } from "@/db";
import { getDateReference } from "@/lib/parametres";
import { alertesPour, type AlerteSuivie } from "@/lib/adp-db";
import { LIBELLE_TYPE } from "@/lib/alertes";
import { frDate } from "@/lib/gta";
import { suivreAlerte } from "../adp-actions";

export default async function Alertes({ searchParams }: { searchParams: Promise<{ vue?: string; type?: string; urgence?: string }> }) {
  const s = await exigerRole("RH_ADMIN", "MANAGER");
  const { vue, type, urgence } = await searchParams;
  const db = await getDb();
  const ref = await getDateReference(db);
  const toutes = await alertesPour(db, { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }, ref.date, { avecTraitees: true });
  const aTraiter = toutes.filter((a) => !a.suivi);
  const suivies = toutes.filter((a) => a.suivi);
  const typeOk = type && type in LIBELLE_TYPE ? type : "";
  const urgenceOk = ["rouge", "orange", "vert"].includes(urgence ?? "") ? urgence! : "";
  const base: AlerteSuivie[] = vue === "suivies" ? suivies : aTraiter;
  const liste = base.filter((a) => (!typeOk || a.type === typeOk) && (!urgenceOk || a.urgence === urgenceOk));
  const filtre = (v?: string) => { const p = new URLSearchParams(); if (v) p.set("vue", v); if (typeOk) p.set("type", typeOk); if (urgenceOk) p.set("urgence", urgenceOk); const q = p.toString(); return q ? `/alertes?${q}` : "/alertes"; };
  const jours = (n: number) => (n < 0 ? `échu depuis ${-n} j` : n === 0 ? "aujourd'hui" : `dans ${n} j`);

  return (
    <main>
      <h1>Alertes</h1>
      <p className="sous-titre">Échéances calculées au {frDate(ref.date)}{ref.simulee ? " (date simulée)" : ""} : fins de contrat, périodes d'essai, anciennetés, visites médicales, habilitations, congés à planifier et entretiens professionnels.</p>
      <p className="boutons">
        <Link href={filtre()} aria-current={vue !== "suivies" ? "page" : undefined}>À traiter ({aTraiter.length})</Link>
        <Link href={filtre("suivies")} aria-current={vue === "suivies" ? "page" : undefined}>Traitées ou ignorées ({suivies.length})</Link>
      </p>
      <form method="get" action="/alertes" className="boutons" aria-label="Filtrer les alertes">
        {vue === "suivies" && <input type="hidden" name="vue" value="suivies" />}
        <label>Type <select name="type" defaultValue={typeOk}><option value="">Tous</option>{Object.entries(LIBELLE_TYPE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label>Urgence <select name="urgence" defaultValue={urgenceOk}><option value="">Toutes</option><option value="rouge">Urgent</option><option value="orange">Bientôt</option><option value="vert">À prévoir</option></select></label>
        <button type="submit" className="secondaire">Filtrer</button>
        {(typeOk || urgenceOk) && <Link href={filtre(vue === "suivies" ? "suivies" : undefined).split("?")[0] + (vue === "suivies" ? "?vue=suivies" : "")}>Réinitialiser</Link>}
      </form>
      {liste.length === 0 ? (
        <p className="sous-titre">{vue === "suivies" ? "Aucune alerte traitée pour le moment." : "Aucune échéance à traiter à cette date."}{s.role === "RH_ADMIN" && !vue ? " Les dates du fichier de test sont anciennes : ajustez la date de référence dans les Réglages pour voir des alertes." : ""}</p>
      ) : (
        <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Tableau (défilement horizontal possible)">
          <table>
            <thead><tr><th>Urgence</th><th>Type</th><th>Collaborateur</th><th>Échéance</th><th>Détail</th><th></th></tr></thead>
            <tbody>
              {liste.map((a) => (
                <tr key={a.cle}>
                  <td><span className={`badge ${a.urgence}`}>{a.urgence === "rouge" ? "Urgent" : a.urgence === "orange" ? "Bientôt" : "À prévoir"}</span></td>
                  <td>{LIBELLE_TYPE[a.type]}</td>
                  <td><Link href={a.lien ?? `/collaborateurs/${a.idCollaborateur}`}>{a.personne}</Link><br /><span className="sous-titre">{a.service}</span></td>
                  <td>{frDate(a.echeance)}<br /><span className="sous-titre">{jours(a.joursRestants)}</span></td>
                  <td>{a.detail}</td>
                  <td>
                    <form action={suivreAlerte} className="boutons">
                      <input type="hidden" name="cle" value={a.cle} />
                      {a.suivi ? (
                        <><span className="badge gris">{a.suivi === "traitee" ? "Traitée" : "Ignorée"}</span><button type="submit" name="statut" value="rouverte" className="secondaire">Rouvrir</button></>
                      ) : (
                        <><button type="submit" name="statut" value="traitee">Traitée</button><button type="submit" name="statut" value="ignoree" className="secondaire">Ignorer</button></>
                      )}
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
