"use client";
import { useActionState } from "react";
import { deposer, generer } from "../../adp-actions";
import type { Etat } from "../../gta-actions";

export function FormulairesDocuments({ idCollaborateur, categories, types, peutGenerer }: { idCollaborateur: number; categories: string[]; types: [string, string][]; peutGenerer: boolean }) {
  const [e1, a1, p1] = useActionState<Etat, FormData>(deposer, {});
  const [e2, a2, p2] = useActionState<Etat, FormData>(generer, {});
  return (
    <div className="grille">
      <form action={a1} className="carte formulaire">
        <h3>Ajouter un document</h3>
        <input type="hidden" name="idCollaborateur" value={idCollaborateur} />
        <label>Catégorie
          <select name="categorie">{categories.map((c) => <option key={c}>{c}</option>)}</select>
        </label>
        <label>Date du document
          <input type="date" name="dateDocument" />
        </label>
        <label>Fichier (PDF, PNG, JPEG ou Word, 5 Mo max)
          <input type="file" name="fichier" required accept=".pdf,.png,.jpg,.jpeg,.docx" />
        </label>
        {e1.erreur && <p className="erreur" role="alert">{e1.erreur}</p>}
        {e1.ok && <p className="succes" role="status">{e1.ok}</p>}
        <button type="submit" disabled={p1}>Ajouter</button>
      </form>
      {peutGenerer && <form action={a2} className="carte formulaire">
        <h3>Générer un document PDF</h3>
        <input type="hidden" name="idCollaborateur" value={idCollaborateur} />
        <label>Modèle
          <select name="type">{types.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        </label>
        <p className="sous-titre">Le PDF est produit à partir de la fiche et archivé dans le dossier.</p>
        {e2.erreur && <p className="erreur" role="alert">{e2.erreur}</p>}
        {e2.ok && <p className="succes" role="status">{e2.ok}</p>}
        <button type="submit" disabled={p2}>Générer</button>
      </form>}
    </div>
  );
}
