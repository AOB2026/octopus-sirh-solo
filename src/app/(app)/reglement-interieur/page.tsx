import { getDb } from "@/db";
import { exigerSession } from "@/lib/session";
import { getEntreprise } from "@/lib/parametres";
import { frDate } from "@/lib/gta";
import { ARTICLES, VERSION_RI } from "@/lib/reglement-interieur";
import { aPrisConnaissance, getPdg, signatureReglement, tauxPriseConnaissance } from "@/lib/reglement-interieur-db";
import { SignatureManuscrite } from "@/components/signature-manuscrite";
import { FormulaireAction } from "@/components/formulaire-action";
import { prendreConnaissanceAction, signerReglementAction } from "../reglement-interieur-actions";

export const dynamic = "force-dynamic";

/** Règlement intérieur (lot 47) : lecture en ligne, téléchargement PDF signé (simulation), accusé de prise de connaissance. */
export default async function ReglementInterieur() {
  const s = await exigerSession(), db = await getDb();
  const a = { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role };
  const [e, pdg, lu] = await Promise.all([getEntreprise(db), getPdg(db), aPrisConnaissance(db, a)]);
  const taux = s.role === "RH_ADMIN" ? await tauxPriseConnaissance(db) : null;
  const sig = s.idCollaborateur !== null ? await signatureReglement(db, s.idCollaborateur) : null;
  return (
    <main>
      <h1>Règlement intérieur</h1>
      <p className="sous-titre">{e.nom} · {e.adresse} · version {VERSION_RI.numero}, en vigueur depuis le {frDate(VERSION_RI.entreeEnVigueur)}</p>
      <p className="boutons"><a className="bouton" href="/api/reglement-interieur" download>Télécharger le PDF signé</a></p>
      <p className="discret">Signé électroniquement par {pdg.nom}, {pdg.fonction} (signature simulée, sans valeur juridique ; texte type d&apos;une entreprise fictive).</p>
      {sig ? <p className="carte etat-signature" role="status">Vous avez signé cette version le {sig.signeLe.toLocaleString("fr-FR", { timeZone: "Europe/Paris" })}. {sig.idDocument && <a href={`/api/documents/${sig.idDocument}`}>Télécharger mon exemplaire signé (PDF)</a>}</p>
        : s.idCollaborateur !== null ? (
          <FormulaireAction action={signerReglementAction} bouton="Signer le règlement intérieur" className="carte formulaire">
            <p>{lu ? `Vous avez pris connaissance de cette version le ${lu.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })}. ` : ""}Signez le règlement intérieur : votre signature est insérée dans l&apos;encart prévu et l&apos;exemplaire signé est classé dans votre dossier.</p>
            <SignatureManuscrite libelle="Votre signature (souris ou doigt)" />
            <label className="case"><input type="checkbox" name="lu" required /> Lu et pris connaissance</label>
          </FormulaireAction>)
        : lu ? <p className="succes" role="status">Vous avez pris connaissance de cette version le {lu.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })}.</p>
        : <form action={prendreConnaissanceAction}><button type="submit">J&apos;ai pris connaissance du règlement intérieur</button></form>}
      {taux && <p className="carte">Prise de connaissance : <strong>{taux.lus}</strong> compte(s) sur {taux.total} actifs.</p>}
      <div className="carte texte-ri">
        {ARTICLES.map((x) => <section key={x.titre}><h2>{x.titre}</h2>{x.texte.map((t) => <p key={t.slice(0, 40)}>{t}</p>)}</section>)}
      </div>
    </main>
  );
}
