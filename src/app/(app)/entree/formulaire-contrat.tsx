"use client";
import { useState } from "react";
import { FormulaireAction } from "@/components/formulaire-action";
import { TYPES_CONTRAT, periodeEssai } from "@/lib/entree";
import { creerContratAction, modifierContratAction } from "./actions";

type Poste = { id: number; code: string; intitule: string; typeContrat: string; salaire: number | null; csp: string; classification: string; service: string; etablissement: string; manager: string | null };
type Cand = { id: number; prenom: string; nom: string; email: string | null; offre: string };
type Existant = { id: number; prenom: string; nom: string; emailPerso: string; dateNaissance: string | null; typeContrat: string; dateDebut: string; dateFin: string | null; salaireBrut: string; tauxTemps: string };

/** Nouveau contrat (ou modification à l'étape « Création ») : les éléments du poste sont repris, la période d'essai est calculée, le salaire est annuel brut. */
export function FormulaireContrat({ postes, candidats = [], initial, existant }: { postes: Poste[]; candidats?: Cand[]; initial?: number; existant?: Existant }) {
  const [idPoste, setIdPoste] = useState(initial && postes.some((x) => x.id === initial) ? initial : postes[0]?.id ?? 0);
  const [cand, setCand] = useState<Cand | null>(null);
  const p = postes.find((x) => x.id === idPoste);
  const [type, setType] = useState(existant?.typeContrat ?? p?.typeContrat ?? "CDI");
  const [debut, setDebut] = useState(existant?.dateDebut ?? ""), [fin, setFin] = useState(existant?.dateFin ?? "");
  const essai = p && debut ? periodeEssai(type, p.csp, debut, type === "CDI" ? null : fin || null) : "calculée selon la CSP et le contrat";
  // Salaire laissé vide à la création : la RH le saisit (le salaire de référence de la position est rappelé en aide)
  const annuelDefaut = existant && Number(existant.salaireBrut) > 0 ? Math.round(Number(existant.salaireBrut) * 12) : "";
  const cdi = type === "CDI";
  return (
    <FormulaireAction action={existant ? modifierContratAction : creerContratAction} key={existant ? "m" : "n"} bouton={existant ? "Enregistrer les modifications" : "Créer le contrat (étape « Création du contrat »)"} className="carte formulaire pleine-largeur formulaire-contrat">
      {existant ? <input type="hidden" name="id" value={existant.id} /> : <>
        <label>Position à pourvoir<select name="idPoste" value={idPoste} onChange={(e) => { const id = Number(e.target.value); setIdPoste(id); setType(postes.find((x) => x.id === id)?.typeContrat ?? "CDI"); }} required>
          {postes.map((x) => <option key={x.id} value={x.id}>{x.code} · {x.intitule}</option>)}</select></label>
        <label>Candidat issu du recrutement (facultatif)<select name="idCandidat" defaultValue="" onChange={(e) => setCand(candidats.find((c) => c.id === Number(e.target.value)) ?? null)}>
          <option value="">Saisie libre</option>{candidats.map((c) => <option key={c.id} value={c.id}>{c.prenom} {c.nom} · {c.offre}</option>)}</select></label>
      </>}
      {p && <dl className="reprise-poste" aria-label="Éléments repris du poste">
        <div><dt>CSP</dt><dd>{p.csp}</dd></div><div><dt>Classification</dt><dd>{p.classification}</dd></div><div><dt>Service</dt><dd>{p.service}</dd></div>
        <div><dt>Localisation</dt><dd>{p.etablissement}</dd></div><div><dt>Manager</dt><dd>{p.manager ?? "—"}</dd></div><div><dt>Période d&apos;essai</dt><dd className="essai">{essai}</dd></div>
      </dl>}
      <div className="trois-colonnes" key={cand?.id ?? "libre"}>
        <label>Prénom<input name="prenom" required defaultValue={existant?.prenom ?? cand?.prenom} /></label>
        <label>Nom<input name="nom" required defaultValue={existant?.nom ?? cand?.nom} /></label>
        <label>E-mail personnel<input name="emailPerso" type="email" required defaultValue={existant?.emailPerso ?? cand?.email ?? ""} /></label>
      </div>
      <div className="trois-colonnes" key={`c-${idPoste}`}>
        <label>Type de contrat<select name="typeContrat" value={type} onChange={(e) => setType(e.target.value)}>{TYPES_CONTRAT.map((t) => <option key={t}>{t}</option>)}</select></label>
        <label>Date de début<input name="dateDebut" type="date" required value={debut} onChange={(e) => setDebut(e.target.value)} /></label>
        {/* Jamais de date de fin pour un CDI (champ absent, et masqué par CSS même avant le chargement du script) */}
        {!cdi && <label className="champ-date-fin">Date de fin<input name="dateFin" type="date" required value={fin} onChange={(e) => setFin(e.target.value)} /></label>}
        <label>Salaire (€, annuel brut)<input name="salaireAnnuel" inputMode="decimal" required defaultValue={annuelDefaut} placeholder={p?.salaire ? `Référence de la position : ${Math.round(p.salaire * 12).toLocaleString("fr-FR")} €` : "Annuel brut"} /></label>
        <label>Temps de travail (%)<input name="tauxTemps" type="number" min={1} max={100} defaultValue={existant ? Math.round(Number(existant.tauxTemps) * 100) : 100} /></label>
      </div>
    </FormulaireAction>
  );
}
