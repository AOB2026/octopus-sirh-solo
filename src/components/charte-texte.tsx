import { articlesCharte, ENGAGEMENT, VERSION_CHARTE, REGISTRE, LIENS_RGPD, DPO } from "@/lib/rgpd";
import type { Entreprise } from "@/lib/parametres";
import { frDate } from "@/lib/gta";

export function EnteteCharte({ e, pdg }: { e: Entreprise; pdg: { nom: string; fonction: string } }) {
  return <p className="sous-titre">{e.nom} · {e.adresse} · version {VERSION_CHARTE.numero}, applicable depuis le {frDate(VERSION_CHARTE.dateApplication)} · signée pour la Société par {pdg.nom}, {pdg.fonction} · annexe au règlement intérieur · DPO : <a href={`mailto:${DPO.email}`}>{DPO.email}</a></p>;
}
export function TexteCharte({ e }: { e: Entreprise }) {
  return (
    <div className="carte texte-charte">
      {articlesCharte(e.nom).map((a) => (
        <section key={a.titre}><h2>{a.titre}</h2>
          {a.paragraphes.map((p) => <p key={p.slice(0, 50)}>{p}</p>)}
          {a.puces && <ul>{a.puces.map((p) => <li key={p}>{p}</li>)}</ul>}
          {a.suite?.map((p) => <p key={p.slice(0, 50)}>{p}</p>)}
        </section>
      ))}
      <section><h2>Article 17 – Engagement du collaborateur</h2>{ENGAGEMENT.map((p) => <p key={p.slice(0, 40)}>{p}</p>)}</section>
    </div>
  );
}
export function Registre() {
  return (
    <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Registre des traitements (défilement horizontal possible)"><table>
      <thead><tr><th>Traitement</th><th>Finalité</th><th>Base légale</th><th>Données</th><th>Durée de conservation</th></tr></thead>
      <tbody>{REGISTRE.map((r) => <tr key={r.traitement}><td><strong>{r.traitement}</strong></td><td>{r.finalite}</td><td>{r.base}</td><td>{r.donnees}</td><td>{r.duree}</td></tr>)}</tbody>
    </table></div>
  );
}
export function LiensReglementation() {
  return <ul>{LIENS_RGPD.map((l) => <li key={l.url}><a href={l.url} target="_blank" rel="noopener noreferrer">{l.libelle} ↗</a></li>)}</ul>;
}
