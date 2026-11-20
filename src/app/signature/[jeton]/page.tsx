import { BandeauRgpd } from "@/components/bandeau-rgpd";
import { getDb } from "@/db";
import { contratParJeton } from "@/lib/entree-db";
import { getEntreprise } from "@/lib/parametres";
import { FormulaireSignature } from "./formulaire";

export const dynamic = "force-dynamic";
const fr = (d: string | null) => (d ? d.split("-").reverse().join("/") : "");

/** Signature électronique du contrat par le futur salarié (lot 51) : page publique accessible par le lien unique reçu par e-mail. */
export default async function Signature({ params }: { params: Promise<{ jeton: string }> }) {
  const { jeton } = await params;
  const db = await getDb();
  const x = await contratParJeton(db, jeton);
  const e = await getEntreprise(db);
  const valide = x && x.c.statut === "attente_salarie" && x.c.jetonExpire && x.c.jetonExpire > new Date();
  return (
    <>
    <main className="etroit signature-page">
      <h1>Signature de votre contrat</h1>
      {!valide ? <p className="erreur" role="alert">Ce lien n&apos;est plus valide (contrat déjà signé ou lien expiré). Contactez le service RH de {e.nom}.</p> : <>
        <p className="sous-titre">{e.nom} · {e.adresse}</p>
        <div className="carte">
          <p><strong>{x.c.prenom} {x.c.nom}</strong></p>
          <p>{x.c.typeContrat} à compter du {fr(x.c.dateDebut)}{x.c.dateFin ? ` jusqu'au ${fr(x.c.dateFin)}` : ""}</p>
          <p>Poste : {x.p.intitule} ({x.p.code}), {x.p.etablissement}</p>
          <p>Classification : {x.p.niveauClassification} · convention collective IDCC 2216</p>
          <p>Salaire annuel brut : {(Number(x.c.salaireBrut) * 12).toLocaleString("fr-FR", { minimumFractionDigits: 2 })} €, soit {Number(x.c.salaireBrut).toLocaleString("fr-FR", { minimumFractionDigits: 2 })} € par mois · temps de travail {Math.round(Number(x.c.tauxTemps) * 100)} %</p>
          {x.c.periodeEssai && <p>Période d&apos;essai : {x.c.periodeEssai}</p>}
          <p className="discret">Signé pour l&apos;employeur par le responsable des ressources humaines. Lien valable jusqu&apos;au {x.c.jetonExpire!.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })}.</p>
        </div>
        <FormulaireSignature jeton={jeton} />
        <p className="discret">Signature électronique simulée, sans valeur juridique (projet pédagogique, entreprise fictive).</p>
      </>}
    </main>
      <BandeauRgpd connecte={false} />
    </>
  );
}
