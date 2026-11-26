import Link from "next/link";
import { getDb } from "@/db";
import { exigerRole } from "@/lib/session";
import { estRecette } from "@/lib/environnement";
import { CAHIERS, nbEtapes } from "@/lib/cahiers-recette";
import { listerCampagnesRecette } from "@/lib/recette-db";
import { FormulaireAction } from "@/components/formulaire-action";
import { creerCampagneAction } from "./actions";

export const dynamic = "force-dynamic";

/** Cahiers de recette (lot 79) : campagnes de recette utilisateur, chaque étape notée OK ou KO. */
export default async function CahiersRecette() {
  await exigerRole("RH_ADMIN");
  const campagnes = await listerCampagnesRecette(await getDb());
  const modules = [...new Set(CAHIERS.map((c) => c.module))];
  return (
    <main>
      <h1>Cahiers de recette</h1>
      <p className="sous-titre">{`${CAHIERS.length} cas de test, ${nbEtapes()} étapes, sur ${modules.length} modules. La MOA joue chaque étape et la note OK ou KO (un KO exige la description de l'anomalie). Chaque cas renvoie à son parcours automatisé équivalent.`}</p>
      {!estRecette() && <p className="alerte-texte">Vous êtes en production : jouez de préférence la recette sur l&apos;environnement de recette (menu rouge), pour ne pas modifier les données réelles.</p>}
      <FormulaireAction action={creerCampagneAction} bouton="Démarrer une campagne de recette" className="carte formulaire compact">
        <label>Nom de la campagne<input name="nom" required minLength={3} maxLength={120} placeholder="ex. Recette des lots 73 à 79" /></label>
      </FormulaireAction>
      <h2>Campagnes</h2>
      {campagnes.length === 0 ? <p className="vide">Aucune campagne pour l&apos;instant.</p> : (
        <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Campagnes de recette (défilement horizontal possible)">
          <table><thead><tr><th>Campagne</th><th>Environnement</th><th>Statut</th><th>Avancement</th><th>OK</th><th>KO</th><th>Non testé</th></tr></thead>
            <tbody>{campagnes.map((c) => <tr key={c.id}><td><Link href={`/cahiers-recette/${c.id}`}>{c.nom}</Link></td><td>{c.environnement}</td><td>{c.statut === "close" ? "Close" : "En cours"}</td><td>{`${c.synthese.avancement} %`}</td><td>{c.synthese.ok}</td><td>{c.synthese.ko}</td><td>{c.synthese.nt}</td></tr>)}</tbody></table>
        </div>
      )}
      <h2>Catalogue des cas de test</h2>
      <ul className="liste-simple">{CAHIERS.map((c) => <li key={c.code}><strong>{c.code}</strong> {`· ${c.module} · ${c.titre} (${c.profil}, ${c.etapes.length} étapes)`}</li>)}</ul>
    </main>
  );
}
