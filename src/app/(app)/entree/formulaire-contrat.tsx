"use client";
import { useState } from "react";
import { FormulaireAction } from "@/components/formulaire-action";
import { TYPES_CONTRAT } from "@/lib/entree";
import { creerContratAction } from "./actions";

type Poste = { id: number; code: string; intitule: string; typeContrat: string; salaire: number | null };
type Cand = { id: number; prenom: string; nom: string; email: string | null; offre: string };

/** Nouveau contrat : poste ouvert, candidat (préremplissage) ou saisie libre. */
export function FormulaireContrat({ postes, candidats }: { postes: Poste[]; candidats: Cand[] }) {
  const [idPoste, setIdPoste] = useState(postes[0]?.id ?? 0);
  const [cand, setCand] = useState<Cand | null>(null);
  const p = postes.find((x) => x.id === idPoste);
  const [type, setType] = useState(p?.typeContrat ?? "CDI");
  return (
    <FormulaireAction action={creerContratAction} bouton="Créer le contrat et l'envoyer en validation RH" className="carte formulaire large">
      <label>Poste ouvert<select name="idPoste" value={idPoste} onChange={(e) => { const id = Number(e.target.value); setIdPoste(id); setType(postes.find((x) => x.id === id)?.typeContrat ?? "CDI"); }} required>
        {postes.map((x) => <option key={x.id} value={x.id}>{x.code} · {x.intitule}</option>)}</select></label>
      <label>Candidat issu du recrutement (facultatif)<select name="idCandidat" defaultValue="" onChange={(e) => setCand(candidats.find((c) => c.id === Number(e.target.value)) ?? null)}>
        <option value="">Saisie libre</option>{candidats.map((c) => <option key={c.id} value={c.id}>{c.prenom} {c.nom} · {c.offre}</option>)}</select></label>
      <div className="deux-colonnes" key={cand?.id ?? "libre"}>
        <label>Prénom<input name="prenom" required defaultValue={cand?.prenom} /></label>
        <label>Nom<input name="nom" required defaultValue={cand?.nom} /></label>
        <label>E-mail personnel (envoi du contrat)<input name="emailPerso" type="email" required defaultValue={cand?.email ?? ""} /></label>
        <label>Date de naissance<input name="dateNaissance" type="date" required /></label>
      </div>
      <div className="deux-colonnes" key={`c-${idPoste}`}>
        <label>Type de contrat<select name="typeContrat" value={type} onChange={(e) => setType(e.target.value)}>{TYPES_CONTRAT.map((t) => <option key={t}>{t}</option>)}</select></label>
        <label>Date de début<input name="dateDebut" type="date" required /></label>
        {type !== "CDI" && <label>Date de fin<input name="dateFin" type="date" required /></label>}
        <label>Salaire mensuel brut (€)<input name="salaireBrut" inputMode="decimal" required defaultValue={p?.salaire ?? ""} /></label>
        <label>Temps de travail (%)<input name="tauxTemps" type="number" min={1} max={100} defaultValue={100} /></label>
      </div>
    </FormulaireAction>
  );
}
