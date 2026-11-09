"use client";
import { useActionState, useState } from "react";
import { importer, type EtatImport } from "../../actions";

export function FormulaireImport() {
  const [etat, action, enCours] = useActionState<EtatImport, FormData>(importer, {});
  const [seulementErreurs, setSeulementErreurs] = useState(false);
  const r = etat.resume;

  function telecharger() {
    if (!r) return;
    const esc = (v: string | number) => `"${String(v).replaceAll('"', '""')}"`;
    const lignes = [["ligne", "id", "nom", "colonne", "gravite", "message"].join(";"),
      ...r.anomalies.map((a) => [a.ligne, a.idCollaborateur, a.nom, a.colonne, a.severite, a.message].map(esc).join(";"))];
    const blob = new Blob(["﻿" + lignes.join("\r\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "rapport-import.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  }

  const anomalies = r ? r.anomalies.filter((a) => !seulementErreurs || a.severite === "erreur") : [];
  return (
    <>
      <form action={action} className="carte formulaire">
        <label>Fichier CSV
          <input type="file" name="fichier" accept=".csv,text/csv" required />
        </label>
        <button type="submit" disabled={enCours}>{enCours ? "Import en cours…" : "Lancer l'import"}</button>
      </form>
      {etat.erreur && <p className="erreur" role="alert">{etat.erreur}</p>}
      {r?.erreurFatale && <p className="erreur" role="alert">{r.erreurFatale}</p>}
      {r && !r.erreurFatale && (
        <section aria-live="polite">
          <h2>Résultat</h2>
          <div className="grille">
            <div className="carte"><h2>{r.lignesLues}</h2><p>lignes lues</p></div>
            <div className="carte"><h2>{r.lignesImportees}</h2><p>importées ({r.crees} créées, {r.modifies} modifiées, {r.inchanges} inchangées)</p></div>
            <div className="carte"><h2>{r.lignesRejetees}</h2><p>rejetées</p></div>
            <div className="carte"><h2>{r.comptesCrees}</h2><p>comptes de connexion créés</p></div>
          </div>
          <p className="sous-titre">Fichier lu en {r.encodage}, séparateur « {r.separateur} ».</p>
          <h2>Anomalies ({r.anomalies.length})</h2>
          {r.anomalies.length > 0 && (
            <>
              <div className="filtres">
                <label><input type="checkbox" checked={seulementErreurs} onChange={(e) => setSeulementErreurs(e.target.checked)} /> Afficher seulement les erreurs</label>
                <button type="button" onClick={telecharger}>Télécharger le rapport</button>
              </div>
              <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Tableau (défilement horizontal possible)">
                <table>
                  <thead><tr><th>Ligne</th><th>Collaborateur</th><th>Colonne</th><th>Gravité</th><th>Message</th></tr></thead>
                  <tbody>
                    {anomalies.map((a, i) => (
                      <tr key={i}>
                        <td>{a.ligne}</td><td>{a.nom}</td><td>{a.colonne}</td>
                        <td><span className={a.severite === "erreur" ? "badge rouge" : "badge orange"}>{a.severite === "erreur" ? "Erreur" : "Avertissement"}</span></td>
                        <td>{a.message}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      )}
    </>
  );
}
