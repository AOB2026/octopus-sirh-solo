import Link from "next/link";
import { getDb } from "@/db";
import { exigerSession } from "@/lib/session";
import { getEntreprise } from "@/lib/parametres";
import { getPdg } from "@/lib/reglement-interieur-db";
import { signatureCharte, suiviSignatures } from "@/lib/rgpd-db";
import { DPO } from "@/lib/rgpd";
import { FormulaireAction } from "@/components/formulaire-action";
import { EnteteCharte, LiensReglementation, Registre, TexteCharte } from "@/components/charte-texte";
import { exercerDroitAction, relancerAction, signerCharteAction } from "./actions";
import { SignatureManuscrite } from "@/components/signature-manuscrite";

export const dynamic = "force-dynamic";

/** RGPD (lot 56) : charte à signer, droits des personnes, registre des traitements, suivi RH. */
export default async function Rgpd() {
  const s = await exigerSession(), db = await getDb();
  const a = { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role };
  const [e, pdg] = await Promise.all([getEntreprise(db), getPdg(db)]);
  const sig = s.idCollaborateur !== null ? await signatureCharte(db, s.idCollaborateur) : null;
  const suivi = await suiviSignatures(db, a);
  return (
    <main>
      <h1>Protection des données personnelles (RGPD)</h1>
      <p className="sous-titre">Le SIRH applique le règlement général sur la protection des données (règlement UE 2016/679) et la loi Informatique et Libertés : données limitées au nécessaire, accès selon le profil, traçabilité, durées de conservation définies, droits des personnes.</p>
      <nav className="onglets" aria-label="Rubriques RGPD"><a href="#charte">Charte</a><a href="#droits">Mes droits</a><a href="#registre">Registre des traitements</a><a href="#reglementation">Réglementation</a>{suivi && <a href="#suivi">Suivi des signatures</a>}</nav>

      <section id="charte" aria-labelledby="t-charte">
        <h2 id="t-charte">Charte de protection des données personnelles</h2>
        <EnteteCharte e={e} pdg={pdg} />
        {sig ? (
          <p className="carte etat-signature" role="status">Vous avez signé cette charte le {sig.signeLe.toLocaleString("fr-FR", { timeZone: "Europe/Paris" })}. {sig.idDocument && <a href={`/api/documents/${sig.idDocument}`}>Télécharger mon exemplaire signé (PDF)</a>}</p>
        ) : s.idCollaborateur !== null && (
          <FormulaireAction action={signerCharteAction} bouton="Signer électroniquement la charte" className="carte formulaire">
            <p>Après lecture, signez la charte : un exemplaire PDF signé sera classé dans votre dossier (Documents) et dans votre coffre-fort numérique.</p>
            <SignatureManuscrite libelle="Votre signature (souris ou doigt)" />
            <label className="case"><input type="checkbox" name="lu" required /> Lu et approuvé</label>
          </FormulaireAction>
        )}
        <p className="boutons"><a className="bouton" href="/api/rgpd/charte" download>Télécharger la charte (PDF)</a></p>
        <details><summary>Lire la charte</summary><TexteCharte e={e} /></details>
      </section>

      <section id="droits" aria-labelledby="t-droits">
        <h2 id="t-droits">Mes droits sur mes données</h2>
        <p>Vous disposez d&apos;un droit d&apos;accès, de rectification, d&apos;effacement, de limitation, d&apos;opposition et de portabilité. Réponse sous un mois. Vous pouvez aussi saisir la CNIL.</p>
        <p className="boutons"><a className="bouton" href="/api/rgpd/mes-donnees" download>Télécharger mes données (JSON)</a> <Link href="/demandes/declarations">Corriger une donnée (déclaration)</Link></p>
        <FormulaireAction action={exercerDroitAction} bouton="Envoyer ma demande au DPO" vider className="carte formulaire">
          <label>Droit à exercer<select name="droit" defaultValue=""><option value="" disabled>Choisir…</option><option value="acces">Accès</option><option value="rectification">Rectification</option><option value="effacement">Effacement</option><option value="limitation">Limitation</option><option value="opposition">Opposition</option><option value="portabilite">Portabilité</option></select></label>
          <label>Précisions (facultatif)<textarea name="detail" rows={3} maxLength={1000} /></label>
          <p className="discret">Contact direct : <a href={`mailto:${DPO.email}`}>{DPO.email}</a>.</p>
        </FormulaireAction>
      </section>

      <section id="registre" aria-labelledby="t-registre">
        <h2 id="t-registre">Registre des traitements du SIRH</h2>
        <p className="sous-titre">Article 30 du RGPD. Durées issues du référentiel CNIL « gestion des ressources humaines » (2 avril 2026) et du Code du travail, à valider par le DPO.</p>
        <Registre />
      </section>

      <section id="reglementation" aria-labelledby="t-regl"><h2 id="t-regl">Réglementation</h2><LiensReglementation /></section>

      {suivi && (
        <section id="suivi" aria-labelledby="t-suivi">
          <h2 id="t-suivi">Suivi des signatures (RH)</h2>
          <p className="carte"><strong>{suivi.signes}</strong> signature(s) sur {suivi.total} salariés en poste ({suivi.total ? Math.round((suivi.signes / suivi.total) * 100) : 0} %).</p>
          {suivi.nonSignes.length > 0 && <FormulaireAction action={relancerAction} bouton={`Relancer les ${suivi.nonSignes.length} non-signataires`} secondaire className="formulaire"><p className="discret">Une notification les invite à signer.</p></FormulaireAction>}
        </section>
      )}
    </main>
  );
}
