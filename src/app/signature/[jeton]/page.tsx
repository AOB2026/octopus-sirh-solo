import { BandeauRgpd } from "@/components/bandeau-rgpd";
import { getDb } from "@/db";
import { contratParJeton } from "@/lib/entree-db";
import { articlesContrat } from "@/lib/entree";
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
    <main className="signature-page page-publique">
      <h1>Signature de votre contrat</h1>
      {!valide ? <p className="erreur" role="alert">Ce lien n&apos;est plus valide (contrat déjà signé ou lien expiré). Contactez le service RH de {e.nom}.</p> : <>
        <p className="sous-titre">{e.nom} · {e.adresse}</p>
        <div className="signature-resume">
          <div><span>Salarié</span><strong>{x.c.prenom} {x.c.nom}</strong></div>
          <div><span>Contrat</span><strong>{x.c.typeContrat}{x.c.typeContrat !== "CDI" && x.c.dateFin ? ` jusqu'au ${fr(x.c.dateFin)}` : ""}</strong></div>
          <div><span>Début</span><strong>{fr(x.c.dateDebut)}</strong></div>
          <div><span>Poste</span><strong>{x.p.intitule}</strong></div>
          <div><span>Salaire annuel brut</span><strong>{(Number(x.c.salaireBrut) * 12).toLocaleString("fr-FR", { maximumFractionDigits: 0 })} €</strong></div>
        </div>
        <section className="carte apercu-pdf" aria-labelledby="t-pdf">
          <div className="apercu-pdf-entete"><h2 id="t-pdf">Votre contrat</h2><a className="btn secondaire" href={`/api/signature/${jeton}/pdf`} target="_blank" rel="noopener noreferrer">Ouvrir le PDF</a></div>
          <iframe src={`/api/signature/${jeton}/pdf#view=FitH`} title="Contrat de travail (PDF)" className="cadre-pdf" />
          <div className="document-contrat contrat-mobile">{(() => { const t = articlesContrat(x.c, x.p, e); return <><h3>{t.titre}</h3><p>{t.preambule}</p>{t.articles.map((a) => <section key={a.titre}><h4>{a.titre}</h4><p>{a.texte}</p></section>)}</>; })()}</div>
          <p className="discret">Lien valable jusqu&apos;au {x.c.jetonExpire!.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })}. Le contrat est déjà signé pour l&apos;employeur par le responsable des ressources humaines.</p>
        </section>
        <FormulaireSignature jeton={jeton} nom={`${x.c.prenom} ${x.c.nom}`} />
        <p className="discret">Signature électronique simulée, sans valeur juridique (projet pédagogique, entreprise fictive).</p>
      </>}
    </main>
      <BandeauRgpd connecte={false} />
    </>
  );
}
