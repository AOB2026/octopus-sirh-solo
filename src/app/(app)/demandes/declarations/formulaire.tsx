"use client";
import { useState } from "react";
import { FormulaireAction } from "@/components/formulaire-action";
import { TYPES_DECL, type TypeDecl, type TypeDeclaration } from "@/lib/declarations";
import { declarerAction } from "../declarations-actions";

/** Formulaire de déclaration : les champs changent selon le type choisi. */
export function FormulaireDeclaration() {
  const [type, setType] = useState<TypeDeclaration>("adresse");
  const t: TypeDecl = TYPES_DECL[type];
  return (
    <FormulaireAction action={declarerAction} bouton="Envoyer ma déclaration" vider className="carte formulaire large">
      <label>Que souhaitez-vous déclarer ?
        <select name="type" value={type} onChange={(e) => setType(e.target.value as TypeDeclaration)}>
          {(Object.keys(TYPES_DECL) as TypeDeclaration[]).map((k) => <option key={k} value={k}>{TYPES_DECL[k].libelle}</option>)}
        </select>
      </label>
      <p className="sous-titre">{t.aide}</p>
      {t.champs.map((c) => (
        <label key={`${type}-${c.cle}`}>{c.libelle}{c.requis ? "" : " (facultatif)"}
          {c.type === "select" && c.options
            ? <select name={c.cle} required={c.requis} defaultValue=""><option value="" disabled>Choisir…</option>{Object.entries(c.options).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            : <input name={c.cle} type={c.type ?? "text"} required={c.requis} maxLength={c.max} placeholder={c.aide} autoComplete={c.cle === "iban" ? "off" : undefined} />}
        </label>
      ))}
      {t.justificatif !== "aucun" && (
        <label>{t.libelleJustificatif}{t.justificatif === "obligatoire" ? " (obligatoire)" : " (facultatif)"}
          <input type="file" name="justificatif" accept=".pdf,.png,.jpg,.jpeg,.docx" required={t.justificatif === "obligatoire"} />
        </label>
      )}
      {t.info && <p className="info">{t.info}</p>}
    </FormulaireAction>
  );
}
