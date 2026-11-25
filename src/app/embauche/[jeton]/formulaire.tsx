"use client";
import { useActionState, useRef, useState, startTransition } from "react";
import { LIENS_URGENCE, SITUATIONS_FAMILIALES } from "@/lib/entree";
import { infosAction } from "./actions";

/** Image du téléphone (souvent lourde, parfois en HEIC) convertie en JPEG de 1 800 px au plus : l'envoi passe même avec une photo de 8 Mo. */
async function alleger(f: File): Promise<File> {
  if (!f.type.startsWith("image/") || (f.size < 1_500_000 && /jpe?g|png/.test(f.type))) return f;
  try {
    const img = await createImageBitmap(f), k = Math.min(1, 1800 / Math.max(img.width, img.height));
    const c = document.createElement("canvas"); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    const b = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.85));
    return b ? new File([b], f.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }) : f;
  } catch { return f; }
}

/** Dépôt d'une pièce : zone cliquable, aperçu de l'image (ou icône PDF), nom et taille du fichier. */
function Piece({ nom, titre, aide, accept, requis, rond }: { nom: string; titre: string; aide: string; accept: string; requis?: boolean; rond?: boolean }) {
  const [f, setF] = useState<File | null>(null), [url, setUrl] = useState(""), ref = useRef<HTMLInputElement>(null);
  return (
    <label className={`depot-piece${f ? " rempli" : ""}`}>
      <input ref={ref} type="file" name={nom} accept={accept} required={requis} className="sr-only" onChange={(e) => { const x = e.target.files?.[0] ?? null; setF(x); setUrl(x && x.type.startsWith("image/") ? URL.createObjectURL(x) : ""); }} />
      <span className={`depot-apercu${rond ? " rond" : ""}`} aria-hidden="true">
        {url ? <img src={url} alt="" /> : f ? <span className="depot-pdf">PDF</span> : <svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M12 16V4m0 0-4 4m4-4 4 4M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" /></svg>}
      </span>
      <span className="depot-texte"><strong>{titre}{requis ? " *" : ""}</strong><small>{f ? `${f.name} · ${(f.size / 1024 / 1024).toFixed(1)} Mo` : aide}</small><span className="depot-action">{f ? "Changer de fichier" : "Choisir un fichier ou prendre une photo"}</span></span>
    </label>
  );
}

export function FormulaireInfos({ jeton, deja }: { jeton: string; deja: Record<string, string> }) {
  const [etat, action, enCours] = useActionState(infosAction, {});
  const [nat, setNat] = useState(deja.nationalite ?? "Française");
  const [prep, setPrep] = useState(false);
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
  // Envoi sans réinitialiser le formulaire : en cas d'erreur, rien n'est perdu (saisies et fichiers)
  const envoyer = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault(); setPrep(true);
    const fd = new FormData(e.currentTarget);
    for (const k of ["identite", "titre_sejour", "photo"]) { const v = fd.get(k); if (v instanceof File && v.size) fd.set(k, await alleger(v)); }
    setPrep(false); setCorriger(false);
    startTransition(() => action(fd));
  };
  const occupe = enCours || prep;
  return (
    <form onSubmit={envoyer} className="formulaire-embauche" noValidate={false}>
      <input type="hidden" name="jeton" value={jeton} />
      {etat.erreur && <p className="erreur" role="alert">{etat.erreur}</p>}
      <fieldset className="carte bloc-embauche"><legend><span className="pastille-etape">1</span>Identité</legend>
        <div className="deux-colonnes">
          <label>Nationalité<input name="nationalite" required value={nat} onChange={(e) => setNat(e.target.value)} list="nationalites" /></label>
          <datalist id="nationalites">{["Française", "Belge", "Espagnole", "Italienne", "Portugaise", "Marocaine", "Algérienne", "Tunisienne", "Sénégalaise", "Guinéenne", "Ivoirienne", "Malienne"].map((x) => <option key={x} value={x} />)}</datalist>
          <label>Situation familiale<select name="situationFamiliale" required defaultValue={t("situationFamiliale")}><option value="" disabled>Choisir…</option>{SITUATIONS_FAMILIALES.map((x) => <option key={x}>{x}</option>)}</select></label>
          <label>Date de naissance<input type="date" name="dateNaissance" required defaultValue={t("dateNaissance")} /></label>
          <label>Lieu de naissance (ville, pays)<input name="lieuNaissance" required defaultValue={t("lieuNaissance")} /></label>
          <label className="pleine">Numéro de sécurité sociale <span className="facultatif">(si vous l'avez ; 15 caractères, clé comprise)</span><input name="nir" inputMode="numeric" placeholder={t("nirDeja") ? "déjà transmis : laissez vide pour le conserver" : "1 85 05 78 006 084 36"} /></label>
        </div>
      </fieldset>
      <fieldset className="carte bloc-embauche"><legend><span className="pastille-etape">2</span>Coordonnées</legend>
        <div className="deux-colonnes">
          <label>Téléphone<input name="telephone" type="tel" required autoComplete="tel" defaultValue={t("telephone")} /></label>
          <label>Adresse (résidence principale)<input name="adresse" required autoComplete="street-address" defaultValue={t("adresse")} /></label>
          <label>Code postal<input name="codePostal" required inputMode="numeric" pattern="[0-9]{5}" autoComplete="postal-code" defaultValue={t("codePostal")} /></label>
          <label>Ville<input name="ville" required autoComplete="address-level2" defaultValue={t("ville")} /></label>
        </div>
      </fieldset>
      <fieldset className="carte bloc-embauche"><legend><span className="pastille-etape">3</span>Contact d&apos;urgence</legend>
        <div className="deux-colonnes">
          <label>Nom<input name="urgenceNom" required defaultValue={t("urgenceNom")} placeholder="Prénom et nom" /></label>
          <label>Lien<select name="urgenceLien" required defaultValue={t("urgenceLien")}><option value="" disabled>Choisir…</option>{LIENS_URGENCE.map((x) => <option key={x}>{x}</option>)}</select></label>
          <label>Numéro de téléphone<input name="urgenceTelephone" type="tel" required defaultValue={t("urgenceTelephone")} /></label>
          <label>E-mail (facultatif)<input name="urgenceEmail" type="email" defaultValue={t("urgenceEmail")} /></label>
        </div>
      </fieldset>
      <fieldset className="carte bloc-embauche"><legend><span className="pastille-etape">4</span>Pièces justificatives</legend>
        <div className="depots">
          {francais ? <Piece nom="identite" titre="Pièce d'identité" aide="Carte d'identité ou passeport, recto verso (PDF, JPEG ou PNG) · facultatif" accept=".pdf,image/*" />
            : <Piece nom="titre_sejour" titre="Passeport ou titre de séjour" aide="Obligatoire pour une nationalité autre que française (PDF, JPEG ou PNG)" accept=".pdf,image/*" requis />}
          <Piece nom="photo" titre="Photo d'identité" aide="Pour votre badge et votre profil (JPEG ou PNG) · facultatif" accept="image/*" rond />
        </div>
        <p className="discret">Les photos prises avec le téléphone sont automatiquement allégées avant l&apos;envoi.</p>
      </fieldset>
      {etat.erreur && <p className="erreur" role="alert">{etat.erreur}</p>}
      <button type="submit" className="bouton-transmettre" disabled={occupe}>{occupe ? "Envoi en cours…" : "Transmettre mes informations"}</button>
    </form>
  );
}
