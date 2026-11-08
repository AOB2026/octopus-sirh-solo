"use client";
import { useActionState } from "react";
import { reinitialiser, debloquer, activer, modifierRole, type EtatCompteAdmin } from "./actions";

export function ActionsCompte({ id, actif, verrouille, role, estMoi, email }: { id: number; actif: boolean; verrouille: boolean; role: string; estMoi: boolean; email: string }) {
  const [er, reinit, enCoursR] = useActionState<EtatCompteAdmin, FormData>(reinitialiser, {});
  const [ed, debloque] = useActionState<EtatCompteAdmin, FormData>(debloquer, {});
  const [ea, active] = useActionState<EtatCompteAdmin, FormData>(activer, {});
  const [eo, roleAction] = useActionState<EtatCompteAdmin, FormData>(modifierRole, {});
  const msg = [er, ed, ea, eo].find((e) => e.erreur || e.ok);
  return (
    <div style={{ display: "grid", gap: 6, minWidth: 230 }}>
      <div className="boutons">
        {!estMoi && (
          <form action={reinit}>
            <input type="hidden" name="id" value={id} />
            <button type="submit" className="secondaire petit" disabled={enCoursR} aria-label={`Réinitialiser le mot de passe de ${email}`}>Réinitialiser le mot de passe</button>
          </form>
        )}
        {verrouille && (
          <form action={debloque}><input type="hidden" name="id" value={id} /><button type="submit" className="secondaire petit">Débloquer</button></form>
        )}
        {!estMoi && (
          <form action={active}>
            <input type="hidden" name="id" value={id} /><input type="hidden" name="actif" value={actif ? "0" : "1"} />
            <button type="submit" className={actif ? "secondaire petit" : "petit"}>{actif ? "Désactiver" : "Réactiver"}</button>
          </form>
        )}
      </div>
      {!estMoi && (
        <form action={roleAction} className="boutons">
          <input type="hidden" name="id" value={id} />
          <select name="role" defaultValue={role} aria-label={`Rôle de ${email}`} style={{ minHeight: 32, padding: "3px 8px" }}>
            <option value="COLLABORATEUR">Collaborateur</option><option value="MANAGER">Manager</option><option value="RH_ADMIN">Administrateur RH</option>
          </select>
          <button type="submit" className="secondaire petit">Changer le rôle</button>
        </form>
      )}
      {msg?.erreur && <p className="erreur" role="alert" style={{ margin: 0 }}>{msg.erreur}</p>}
      {msg?.ok && <p className="succes" role="status">{msg.ok}</p>}
      {er.motDePasse && <output style={{ fontFamily: "ui-monospace, Menlo, monospace", fontSize: "1.05rem", fontWeight: 700, background: "var(--alerte-doux)", color: "var(--alerte)", padding: "6px 10px", borderRadius: 8, userSelect: "all" }}>{er.motDePasse}</output>}
    </div>
  );
}
