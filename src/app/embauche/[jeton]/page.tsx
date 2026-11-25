import { BandeauRgpd } from "@/components/bandeau-rgpd";
import { getDb } from "@/db";
import { contratParJetonInfos } from "@/lib/entree-db";
import { getEntreprise } from "@/lib/parametres";
import { FormulaireInfos } from "./formulaire";

export const dynamic = "force-dynamic";
const fr = (d: string | null) => (d ? d.split("-").reverse().join("/") : "");

/** Lot 63 : page publique où le futur salarié complète ses informations personnelles (lien reçu par e-mail, 30 jours). */
export default async function Embauche({ params }: { params: Promise<{ jeton: string }> }) {
  const { jeton } = await params;
  const db = await getDb();
  const x = await contratParJetonInfos(db, jeton);
  const e = await getEntreprise(db);
  const deja: Record<string, string> = { ...(x?.c.infosSalarie ?? {}) }; if (deja.nir) deja.nirDeja = "1"; delete deja.nir; delete deja.nirAVerifier;
  return (
    <>
      <main className="signature-page page-publique">
        <h1>Votre arrivée chez {e.nom}</h1>
        {!x ? <p className="erreur" role="alert">Ce lien n&apos;est plus valide (expiré, ou contrat déjà en validation). Contactez le service RH.</p> : <>
          <div className="signature-resume">
            <div><span>Bienvenue</span><strong>{x.c.prenom} {x.c.nom}</strong></div>
            <div><span>Poste</span><strong>{x.p.intitule}</strong></div>
            <div><span>Arrivée le</span><strong>{fr(x.c.dateDebut)}</strong></div>
            <div><span>Lieu</span><strong>{x.p.etablissement}</strong></div>
          </div>
          <p className="info">Ces informations servent à établir votre contrat de travail, votre déclaration préalable à l&apos;embauche et votre dossier du personnel. Elles sont lues par le service RH uniquement.{x.c.infosSoumisesLe ? " Vous les avez déjà transmises : vous pouvez les corriger." : ""}</p>
          <FormulaireInfos jeton={jeton} deja={deja} />
          <p className="discret">Projet pédagogique, entreprise fictive : n&apos;indiquez pas de vraies données personnelles.</p>
        </>}
      </main>
      <BandeauRgpd connecte={false} />
    </>
  );
}
