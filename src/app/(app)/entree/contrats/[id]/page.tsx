import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { contratsEmbauche, postes } from "@/db/schema";
import { exigerRole } from "@/lib/session";
import { peutDecider } from "@/lib/entree-db";
import { CIRCUIT, STATUTS_CONTRAT, type StatutContrat } from "@/lib/entree";
import { FormulaireAction } from "@/components/formulaire-action";
import { creerProfilAction, deciderContratAction } from "../../actions";

export const dynamic = "force-dynamic";
const fr = (d: string | null) => (d ? d.split("-").reverse().join("/") : "—");

export default async function Contrat({ params }: { params: Promise<{ id: string }> }) {
  const s = await exigerRole("RH_ADMIN", "MANAGER"), db = await getDb();
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const [c] = await db.select().from(contratsEmbauche).where(eq(contratsEmbauche.id, id));
  if (!c) notFound();
  const [p] = await db.select().from(postes).where(eq(postes.id, c.idPoste));
  const a = { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role };
  if (s.role !== "RH_ADMIN" && p.idManagerPoste !== s.idCollaborateur) notFound();
  const peut = await peutDecider(db, a, c);
  const idx = CIRCUIT.indexOf(c.statut as StatutContrat);
  return (
    <main>
      <p><Link href="/entree?vue=contrats">← Contrats</Link></p>
      <h1>Contrat de {c.prenom} {c.nom}</h1>
      <p className="sous-titre">{p.code} · {p.intitule} · {p.etablissement} · <span className="badge">{STATUTS_CONTRAT[c.statut as StatutContrat]}</span></p>
      <ol className="circuit" aria-label="Circuit de validation">
        {CIRCUIT.map((e, i) => <li key={e} className={c.statut === "refuse" ? "" : i < idx ? "fait" : i === idx ? "courant" : ""} aria-current={i === idx ? "step" : undefined}>{STATUTS_CONTRAT[e]}</li>)}
      </ol>
      <dl className="carte fiche">
        <div className="champ"><dt>Contrat</dt><dd>{c.typeContrat} du {fr(c.dateDebut)}{c.dateFin ? ` au ${fr(c.dateFin)}` : ""}</dd></div>
        <div className="champ"><dt>Classification</dt><dd>{p.niveauClassification} ({p.csp})</dd></div>
        <div className="champ"><dt>Salaire brut</dt><dd>{Number(c.salaireBrut).toLocaleString("fr-FR", { minimumFractionDigits: 2 })} € · {Math.round(Number(c.tauxTemps) * 100)} %</dd></div>
        <div className="champ"><dt>E-mail personnel</dt><dd>{c.emailPerso}</dd></div>
        <div className="champ"><dt>Date de naissance</dt><dd>{fr(c.dateNaissance)}</dd></div>
      </dl>
      {peut && (
        <FormulaireAction action={deciderContratAction} afficherBouton={false} className="carte formulaire">
          <input type="hidden" name="id" value={c.id} />
          <p><strong>{STATUTS_CONTRAT[c.statut as StatutContrat]}</strong> : {c.statut === "attente_rrh" ? "en signant, vous envoyez le contrat au salarié pour signature électronique." : "validez ou refusez cette étape."}</p>
          <label>Motif (si refus)<input name="motif" maxLength={300} /></label>
          <div className="boutons"><button type="submit" name="decision" value="valider">{c.statut === "attente_rrh" ? "Signer (RRH) et envoyer au salarié" : "Valider"}</button><button type="submit" name="decision" value="refuser" className="secondaire">Refuser</button></div>
        </FormulaireAction>
      )}
      {c.statut === "attente_salarie" && c.jeton && s.role === "RH_ADMIN" && (
        <section className="carte courriel-simule" aria-labelledby="t-mail">
          <h2 id="t-mail">E-mail envoyé (simulation)</h2>
          <p><strong>À :</strong> {c.emailPerso}<br /><strong>Objet :</strong> Votre contrat de travail à signer</p>
          <p>Bonjour {c.prenom}, votre contrat de travail est prêt. Vous pouvez le lire et le signer électroniquement jusqu&apos;au {c.jetonExpire?.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })} :</p>
          <p><Link href={`/signature/${c.jeton}`} className="lien-signature">Ouvrir le lien de signature</Link></p>
          <p className="discret">Aucun e-mail réel n&apos;est envoyé dans ce projet pédagogique ; le lien est utilisable une seule fois.</p>
        </section>
      )}
      {c.statut === "signe" && s.role === "RH_ADMIN" && (
        <FormulaireAction action={creerProfilAction} bouton="Créer le profil salarié" className="carte formulaire">
          <input type="hidden" name="id" value={c.id} />
          <p>Contrat signé par {c.signatureSalarie?.nom} le {c.signatureSalarie ? new Date(c.signatureSalarie.le).toLocaleString("fr-FR", { timeZone: "Europe/Paris" }) : ""}. La création du profil ouvre le dossier, archive le contrat signé, rattache le manager et marque le poste comme pourvu.</p>
        </FormulaireAction>
      )}
      {c.idCollaborateurCree && <p className="succes">Profil créé : <Link href={`/collaborateurs/${c.idCollaborateurCree}?onglet=carriere`}>ouvrir le dossier</Link>{c.idDocument && <> · <a href={`/api/documents/${c.idDocument}`}>contrat signé (PDF)</a></>} · <Link href="/comptes">créer son compte de connexion</Link></p>}
      <h2>Historique</h2>
      <ol className="frise">{[...c.etapes].reverse().map((e, i) => <li key={i}><time dateTime={e.le}>{new Date(e.le).toLocaleString("fr-FR", { timeZone: "Europe/Paris" })}</time><strong>{e.decision}</strong><span>{e.nom}{e.motif ? ` : ${e.motif}` : ""}</span></li>)}</ol>
    </main>
  );
}
