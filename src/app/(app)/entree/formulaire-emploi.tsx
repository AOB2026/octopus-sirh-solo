"use client";
import { useState } from "react";
import { FormulaireAction } from "@/components/formulaire-action";
import { SelectRecherche } from "@/components/select-recherche";
import { fourchette, GRILLE, SECTIONS_FICHE, TYPES_CONTRAT, type FicheEmploi } from "@/lib/entree";
import { creerEmploiAction } from "./actions";

export type ModeleEmploi = { id: number; code: string; intitule: string; service: string; classification: string; typeContrat: string; grille: number; idManager: number | null; fiche: FicheEmploi };
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** « Créer un Emploi » : à partir de rien ou en dupliquant un emploi existant (liste déroulante avec recherche). Pas de date de fin pour un CDI. */
export function FormulaireEmploi({ emplois, services, classes }: { emplois: ModeleEmploi[]; services: string[]; classes: string[] }) {
  const [q, setQ] = useState(""), [idModele, setIdModele] = useState("");
  const m = emplois.find((e) => String(e.id) === idModele);
  const [type, setType] = useState("CDI");
  const vis = emplois.filter((e) => !q || norm(`${e.code} ${e.intitule}`).includes(norm(q)));
  const choisir = (v: string) => { setIdModele(v); setType(emplois.find((e) => String(e.id) === v)?.typeContrat ?? "CDI"); };
  return (
    <div className="creation-emploi">
      <section className="bloc-emploi modele-emploi">
        <h3><span className="pastille-etape">1</span>Partir d&apos;un emploi existant <small>(facultatif)</small></h3>
        <p className="discret">Ses informations et sa fiche sont recopiées ; vous les ajustez avant de créer.</p>
        <div className="deux-colonnes">
          <label>Rechercher un emploi<input type="search" value={q} placeholder="Code ou intitulé…" onChange={(e) => { setQ(e.target.value); const v = emplois.filter((x) => norm(`${x.code} ${x.intitule}`).includes(norm(e.target.value))); if (e.target.value && v.length) choisir(String(v[0].id)); }} /></label>
          <label>Emploi à dupliquer<select value={idModele} onChange={(e) => choisir(e.target.value)}><option value="">Aucun : nouvel emploi</option>{vis.map((e) => <option key={e.id} value={e.id}>{e.code} · {e.intitule}</option>)}</select></label>
        </div>
      </section>
      <FormulaireAction key={idModele || "vide"} action={creerEmploiAction} bouton="Créer l'emploi" vider className="formulaire pleine-largeur">
        {m && <input type="hidden" name="idOrigine" value={m.id} />}
        <section className="bloc-emploi">
          <h3><span className="pastille-etape">2</span>Identification</h3>
          <div className="trois-colonnes">
            <label>Intitulé de l&apos;emploi *<input name="intitule" required defaultValue={m?.intitule} /></label>
            <label>Service *<select name="codeService" required defaultValue={m?.service}>{services.map((x) => <option key={x}>{x}</option>)}</select></label>
            <label>Code emploi (vide = automatique)<input name="code" placeholder="ex. EMP-RH-014" /></label>
            <label>Classification *<select name="niveauClassification" required defaultValue={m?.classification ?? ""}><option value="" disabled>Choisir…</option>{classes.map((c) => <option key={c}>{c}</option>)}</select></label>
            <SelectRecherche nom="idEmploiManager" libelle="Emploi du manager" options={emplois.map((e) => ({ valeur: String(e.id), libelle: `${e.code} · ${e.intitule}` }))} defaut={m?.idManager ? String(m.idManager) : ""} />
          </div>
        </section>
        <section className="bloc-emploi">
          <h3><span className="pastille-etape">3</span>Rémunération et contrat</h3>
          <div className="trois-colonnes">
            <label>Code grille de rémunération *<select name="codeGrille" required defaultValue={m?.grille ?? ""}><option value="" disabled>Choisir…</option>{GRILLE.map((g) => <option key={g.code} value={g.code}>{g.code} · {g.libelle} ({fourchette(g)})</option>)}</select></label>
            <label>Type de contrat<select name="typeContrat" value={type} onChange={(e) => setType(e.target.value)}>{TYPES_CONTRAT.map((t) => <option key={t}>{t}</option>)}</select></label>
            {type !== "CDI" && <label>Date de fin prévue<input name="dateFinPrevue" type="date" /></label>}
          </div>
        </section>
        <section className="bloc-emploi">
          <h3><span className="pastille-etape">4</span>Fiche de l&apos;emploi</h3>
          <div className="fiche-emploi">
            {SECTIONS_FICHE.map(([k, t]) => <label key={k}>{t}<textarea name={k} rows={k === "mission" ? 2 : 4} maxLength={3000} defaultValue={m?.fiche[k]} /></label>)}
          </div>
        </section>
      </FormulaireAction>
    </div>
  );
}
