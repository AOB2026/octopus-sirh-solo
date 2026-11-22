"use client";
import { useActionState, useState } from "react";
import { SITUATIONS_FAMILIALES } from "@/lib/entree";
import { infosAction } from "./actions";

export function FormulaireInfos({ jeton, deja }: { jeton: string; deja: Record<string, string> }) {
  const [etat, action, enCours] = useActionState(infosAction, {});
  const [nat, setNat] = useState(deja.nationalite ?? "Française");
  const francais = /^fran[cç]ais/i.test(nat.trim());
  const t = (k: string) => deja[k] ?? "";
  const [corriger, setCorriger] = useState(false);
  if (etat.ok && !corriger) return (
    <section className="carte merci" role="status" aria-live="polite">
      <h2>Merci !</h2>
      <p className="merci-texte">{etat.ok}</p>
      <p><button type="button" className="secondaire" onClick={() => setCorriger(true)}>Corriger mes informations</button></p>
    </section>
  );
  return (
    <form action={(f) => { setCorriger(false); action(f); }} className="carte formulaire large">
      <input type="hidden" name="jeton" value={jeton} />
      <div className="deux-colonnes">
        <label>Nationalité<input name="nationalite" required value={nat} onChange={(e) => setNat(e.target.value)} list="nationalites" /></label>
        <datalist id="nationalites">{["Française", "Belge", "Espagnole", "Italienne", "Portugaise", "Marocaine", "Algérienne", "Tunisienne", "Sénégalaise", "Guinéenne", "Ivoirienne", "Malienne"].map((x) => <option key={x} value={x} />)}</datalist>
        {francais ? <label>Pièce d&apos;identité (facultatif : carte d&apos;identité ou passeport)<input type="file" name="identite" accept=".pdf,.png,.jpg,.jpeg" /></label>
          : <label>Passeport ou titre de séjour (obligatoire)<input type="file" name="titre_sejour" accept=".pdf,.png,.jpg,.jpeg" required /></label>}
        <label>Date de naissance<input type="date" name="dateNaissance" required defaultValue={t("dateNaissance")} /></label>
        <label>Lieu de naissance (ville, pays)<input name="lieuNaissance" required defaultValue={t("lieuNaissance")} /></label>
        <label>Numéro de sécurité sociale (15 caractères)<input name="nir" required inputMode="numeric" pattern="[0-9ABab ]{15,21}" defaultValue="" placeholder={t("nir") ? "déjà transmis : ressaisissez-le pour le modifier" : "1 85 05 78 006 084 36"} /></label>
        <label>Téléphone<input name="telephone" type="tel" required defaultValue={t("telephone")} /></label>
        <label>Adresse (résidence principale)<input name="adresse" required defaultValue={t("adresse")} /></label>
        <label>Code postal<input name="codePostal" required inputMode="numeric" pattern="[0-9]{5}" defaultValue={t("codePostal")} /></label>
        <label>Ville<input name="ville" required defaultValue={t("ville")} /></label>
        <label>Contact d&apos;urgence (nom, lien, téléphone)<input name="contactUrgence" required defaultValue={t("contactUrgence")} /></label>
        <label>Situation familiale<select name="situationFamiliale" required defaultValue={t("situationFamiliale")}><option value="" disabled>Choisir…</option>{SITUATIONS_FAMILIALES.map((x) => <option key={x}>{x}</option>)}</select></label>
        <label>Photo (facultatif : PNG ou JPEG, pour votre badge et votre profil)<input type="file" name="photo" accept="image/png,image/jpeg" /></label>
      </div>
      {etat.erreur && <p className="erreur" role="alert">{etat.erreur}</p>}
      <button type="submit" disabled={enCours}>{enCours ? "Envoi…" : "Transmettre mes informations"}</button>
    </form>
  );
}
