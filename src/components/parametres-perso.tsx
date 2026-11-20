"use client";
import { useActionState, useState } from "react";
import { parametresAction } from "@/app/(app)/preferences-actions";
import { ABONNEMENTS, type Preferences } from "@/lib/preferences-const";

/** Paramètres personnels (lot 43) : langue, photo (redimensionnée dans le navigateur avant envoi), abonnements aux alertes. */
export function ParametresPerso({ prefs }: { prefs: Preferences }) {
  const [etat, action, enCours] = useActionState(parametresAction, {});
  const [photo, setPhoto] = useState(""), [apercu, setApercu] = useState(prefs.photo ?? ""), [err, setErr] = useState("");
  const charger = (f: File | undefined) => {
    setErr("");
    if (!f) return;
    if (!/^image\/(png|jpeg|webp)$/.test(f.type)) { setErr("Image PNG, JPEG ou WebP attendue."); return; }
    const img = new Image(), url = URL.createObjectURL(f);
    img.onload = () => {
      const c = document.createElement("canvas"), cote = 256, k = Math.min(1, cote / Math.max(img.width, img.height));
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
      const d = c.toDataURL("image/jpeg", 0.85); setPhoto(d); setApercu(d); URL.revokeObjectURL(url);
    };
    img.onerror = () => setErr("Image illisible.");
    img.src = url;
  };
  return (
    <form action={action} className="carte formulaire">
      <label>Langue de l&apos;interface<select name="langue" defaultValue={prefs.langue}><option value="fr">Français</option><option value="en">English</option></select></label>
      <p className="sous-titre">L&apos;anglais (britannique) s&apos;applique au menu et à tous les écrans ; les données saisies (noms, intitulés) restent telles quelles.</p>
      <fieldset><legend>Photo de profil</legend>
        {apercu && <img src={apercu} alt="Aperçu de la photo" width={72} height={72} className="photo-apercu" />}
        <label>Choisir une image<input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => charger(e.target.files?.[0])} /></label>
        <input type="hidden" name="photo" value={photo} />
        {prefs.photo && <label className="case"><input type="checkbox" name="retirerPhoto" /> Retirer ma photo</label>}
        {err && <p className="erreur" role="alert">{err}</p>}
      </fieldset>
      <fieldset><legend>Alertes du volet « Actualités »</legend>
        {Object.entries(ABONNEMENTS).map(([k, l]) => <label key={k} className="case"><input type="checkbox" name="abonnements" value={k} defaultChecked={prefs.abonnements.includes(k as never)} /> {l}</label>)}
      </fieldset>
      {etat.erreur && <p className="erreur" role="alert">{etat.erreur}</p>}
      {etat.ok && <p className="succes" role="status">{etat.ok}</p>}
      <button type="submit" disabled={enCours}>Enregistrer mes paramètres</button>
    </form>
  );
}
