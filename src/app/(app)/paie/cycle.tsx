import Link from "next/link";
import { cookies } from "next/headers";
import type { Db } from "@/db/connect";
import { etatCycle, periodeActive } from "@/lib/paie-cycle-db";
import { getDateReference } from "@/lib/parametres";
import { libelleMois } from "@/lib/paie";
import { ICONE_STATUT, LIBELLE_STATUT, type CleEtape } from "@/lib/paie-cycle";
import { MemoPeriode } from "./memo-periode";

/** Période active commune au module Paie (lot 81) : ?periode=, sinon mémorisée (cookie), sinon mois de référence. */
export async function periodePaie(db: Db, demandee?: string) {
  const memo = (await cookies()).get("paie_periode")?.value;
  return periodeActive(db, demandee, memo, (await getDateReference(db)).date);
}

/** Sélecteur de période commun : reste sur l'écran courant en changeant de mois. */
export function SelecteurPeriode({ periodes, active, chemin }: { periodes: { id: number; annee: number; mois: number; moteur: string; statut: string }[]; active: number; chemin: string }) {
  return (
    <form method="get" action={chemin} className="selecteur-periode">
      <label>Période<select name="periode" defaultValue={String(active)}>
        {periodes.map((p) => <option key={p.id} value={p.id}>{libelleMois(p.annee, p.mois)}{p.moteur !== "complet" ? " (simplifiée)" : ""}{p.statut === "validee" ? " · clôturée" : ""}</option>)}
      </select></label>
      <button type="submit" className="secondaire petit">Afficher</button>
    </form>
  );
}

/** Bandeau d'avancement du cycle : où l'on est, ce qui est fait, bloqué (et pourquoi), et la prochaine action. */
export async function BandeauCycle({ db, idPeriode, courante, chemin, periodes }: { db: Db; idPeriode: number; courante?: CleEtape; chemin: string; periodes: Parameters<typeof SelecteurPeriode>[0]["periodes"] }) {
  const e = await etatCycle(db, idPeriode);
  const p = periodes.find((x) => x.id === idPeriode);
  if (!e) return (
    <section className="bandeau-cycle" aria-label="Cycle de paie">
      <div className="bandeau-cycle-tete"><strong>Paie • {p ? libelleMois(p.annee, p.mois) : ""}</strong><SelecteurPeriode periodes={periodes} active={idPeriode} chemin={chemin} /></div>
      <p className="sous-titre">Période en paie simplifiée : le cycle détaillé (calcul, contrôles, DSN, comptabilisation) concerne la paie complète.</p>
      <MemoPeriode id={idPeriode} />
    </section>
  );
  return (
    <section className="bandeau-cycle" aria-label={`Cycle de paie ${e.libelle}`}>
      <div className="bandeau-cycle-tete">
        <strong>Paie • {e.libelle}{e.cloturee ? " · période clôturée" : ""}</strong>
        <span className="progression-cycle">Progression : {e.terminees} / 5 étapes terminées</span>
        <SelecteurPeriode periodes={periodes} active={idPeriode} chemin={chemin} />
      </div>
      <ol className="etapes-cycle">
        {e.etapes.map((x) => (
          <li key={x.cle} className={`etape-cycle ${x.statut}`} aria-current={x.cle === courante ? "step" : undefined}>
            <Link href={x.href} title={x.detail}>
              <span className="etape-numero">{"①②③④⑤"[x.numero - 1]} {x.titre}</span>
              <span className="etape-statut"><span aria-hidden="true">{ICONE_STATUT[x.statut]}</span> {LIBELLE_STATUT[x.statut]}</span>
            </Link>
          </li>
        ))}
      </ol>
      {e.prochaine && (
        <p className={`prochaine-action ${e.etapes.some((x) => x.statut === "a_actualiser") ? "alerte" : ""}`}>
          <strong>Prochaine action :</strong> {e.prochaine.texte} <Link className="btn petit" href={e.prochaine.lien}>{e.prochaine.libelleLien}</Link>
        </p>
      )}
      {!e.prochaine && <p className="prochaine-action ok"><strong>Cycle terminé :</strong> {e.cloturee ? "période clôturée, bulletins figés." : "toutes les étapes sont terminées. Vous pouvez clôturer la période."}</p>}
      <MemoPeriode id={idPeriode} />
    </section>
  );
}
