import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { collaborateurs, utilisateurs } from "@/db/schema";
import { exigerRole } from "@/lib/session";
import { lireContrat, peutDecider, responsables } from "@/lib/entree-db";
import { articlesContrat, articlesGeneres, CHAMPS_INFOS, CIRCUIT, nirMasque, STATUTS_CONTRAT, type StatutContrat } from "@/lib/entree";
import { getEntreprise } from "@/lib/parametres";
import { FormulaireAction } from "@/components/formulaire-action";
import { FormulaireContrat } from "../../formulaire-contrat";
import { ApercuContrat } from "../../apercu-contrat";
import { creerProfilAction, deciderContratAction, envoyerValidationAction, inviterAction, lienInfosAction, redigerAction, resoudreAction, retablirAction } from "../../actions";
import { CopierLien } from "@/components/copier-lien";

export const dynamic = "force-dynamic";
const fr = (d: string | null) => (d ? d.split("-").reverse().join("/") : "—");
const h = (iso: string) => new Date(iso).toLocaleString("fr-FR", { timeZone: "Europe/Paris" });

const ONGLETS = [["infos", "Compléter les informations"], ["salarie", "Récupérer les informations du salarié"], ["rediger", "Rédiger le contrat"], ["apercu", "Prévisualiser le contrat"]] as const;

export default async function Contrat({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ onglet?: string }> }) {
  const s = await exigerRole("RH_ADMIN", "MANAGER"), db = await getDb();
  const id = Number((await params).id), sp = await searchParams;
  if (!Number.isInteger(id)) notFound();
  const a = { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role };
  const l = await lireContrat(db, a, id);
  if (!l) notFound();
  const { c, p } = l;
  const rh = s.role === "RH_ADMIN";
  const peut = await peutDecider(db, a, c);
  const idx = CIRCUIT.indexOf(c.statut as StatutContrat);
  const entreprise = await getEntreprise(db);
  const texte = articlesContrat(c, p, entreprise), genere = articlesGeneres(c, p, entreprise);
  // Une seule personne nommée par étape (circuit lisible par tous les intervenants)
  const noms = new Map<string, string>();
  for (const e of CIRCUIT) noms.set(e, (await responsables(db, { statut: e, idPoste: c.idPoste, idRhEnCharge: c.idRhEnCharge, prenom: c.prenom, nom: c.nom })).noms);
  const faitPar = (e: string) => [...c.etapes].reverse().find((x) => x.etape === e && x.decision !== "créé" && !x.decision.startsWith("rejeté"));
  const invitables = rh && c.statut === "creation" ? (await db.select({ id: utilisateurs.id, role: utilisateurs.role, p: collaborateurs.prenom, n: collaborateurs.nom }).from(utilisateurs).leftJoin(collaborateurs, eq(collaborateurs.idCollaborateur, utilisateurs.idCollaborateur))
    .where(and(eq(utilisateurs.actif, true)))).filter((u) => u.role === "RH_ADMIN" && u.id !== s.idUtilisateur && !c.redacteurs.includes(u.id)) : [];
  const managerUser = rh && c.statut === "creation" && p.idManagerPoste ? (await db.select({ id: utilisateurs.id }).from(utilisateurs).where(eq(utilisateurs.idCollaborateur, p.idManagerPoste)))[0] : undefined;
  const i = c.infosSalarie ?? {};
  const onglet = ONGLETS.some(([k]) => k === sp.onglet) ? sp.onglet! : "infos";
  const valeur = (k: string) => k === "nir" ? nirMasque(i.nir ?? "") : k === "dateNaissance" ? fr(i[k] ?? null) : (i[k] || (k === "urgenceNom" ? i.contactUrgence : "") || "—");
  const messageDefaut = `Bonjour ${c.prenom},\n\nNous sommes ravis de vous accueillir prochainement au poste de ${p.intitule}. Pour préparer votre contrat de travail et votre dossier, merci de compléter vos informations personnelles et de joindre les pièces demandées via votre lien personnel (valable 30 jours) :\n\n{lien}\n\nÀ très bientôt,\n${noms.get("creation") ?? "Le service RH"}`;
  return (
    <main className="page-large">
      <p><Link href="/entree?vue=contrats">← Contrats</Link></p>
      <h1>Contrat de {c.prenom} {c.nom}</h1>
      <p className="sous-titre"><Link href={`/entree/postes/${p.id}`}>{p.code}</Link> · {p.intitule} · {p.etablissement} · <span className="badge">{STATUTS_CONTRAT[c.statut as StatutContrat]}</span></p>
      <ol className="circuit circuit-noms" aria-label="Circuit de validation">
        {CIRCUIT.map((e, k) => { const f = faitPar(e); return (
          <li key={e} className={c.statut === "refuse" ? "" : k < idx ? "fait" : k === idx ? "courant" : ""} aria-current={k === idx ? "step" : undefined}>
            {STATUTS_CONTRAT[e]}<small>{f ? `${f.nom}, ${h(f.le)}` : noms.get(e) ?? ""}</small>
          </li>); })}
      </ol>
      {c.etapes.at(-1)?.decision.startsWith("rejeté") && c.statut === "creation" && <p className="erreur" role="status">Rejeté par {c.etapes.at(-1)!.nom} : {c.etapes.at(-1)!.motif}. Corrigez le contrat puis renvoyez-le en validation.</p>}

      <dl className="carte fiche">
        <div className="champ"><dt>Contrat</dt><dd>{c.typeContrat} du {fr(c.dateDebut)}{c.dateFin && c.typeContrat !== "CDI" ? ` au ${fr(c.dateFin)}` : ""}</dd></div>
        <div className="champ"><dt>Classification</dt><dd>{p.niveauClassification} ({p.csp})</dd></div>
        <div className="champ"><dt>Service · localisation</dt><dd>{p.codeService} · {p.etablissement}</dd></div>
        <div className="champ"><dt>Manager</dt><dd>{p.managerNom ?? "—"}</dd></div>
        <div className="champ"><dt>Salaire</dt><dd>{Number(c.salaireBrut) > 0 ? `${(Number(c.salaireBrut) * 12).toLocaleString("fr-FR", { maximumFractionDigits: 0 })} € annuel brut` : "à compléter"} · {Math.round(Number(c.tauxTemps) * 100)} %</dd></div>
        <div className="champ"><dt>Période d&apos;essai</dt><dd>{c.periodeEssai ?? "—"}</dd></div>
        <div className="champ"><dt>E-mail personnel</dt><dd>{c.emailPerso}</dd></div>
        <div className="champ"><dt>Date de naissance</dt><dd>{fr(c.dateNaissance)}</dd></div>
      </dl>

      {c.statut === "creation" && l.peutModifier && (
        <section aria-labelledby="t-creation" className="creation-contrat">
          <h2 id="t-creation">1. Création du contrat</h2>
          <nav className="onglets onglets-etape" aria-label="Création du contrat">
            {ONGLETS.map(([k, t], n) => <Link key={k} href={`/entree/contrats/${c.id}?onglet=${k}`} aria-current={onglet === k ? "page" : undefined}><span className="pastille-etape">{n + 1}</span>{t}{k === "salarie" && c.infosSoumisesLe ? " ✓" : ""}</Link>)}
          </nav>
          {onglet === "infos" && <>
            <p className="info">Complétez les informations du contrat. La date de naissance et l&apos;identité complète sont transmises par le futur salarié (onglet suivant). Une fois envoyé en validation, le contrat n&apos;est plus modifiable (sauf rejet).</p>
            <FormulaireContrat postes={[{ id: p.id, code: p.code, intitule: p.intitule, typeContrat: p.typeContrat, salaire: p.salaireReference ? Number(p.salaireReference) : null, csp: p.csp, classification: p.niveauClassification, service: p.codeService, etablissement: p.etablissement, manager: p.managerNom ?? null }]}
              initial={p.id} existant={{ id: c.id, prenom: c.prenom, nom: c.nom, emailPerso: c.emailPerso, dateNaissance: c.dateNaissance, typeContrat: c.typeContrat, dateDebut: c.dateDebut, dateFin: c.typeContrat === "CDI" ? null : c.dateFin, salaireBrut: c.salaireBrut, tauxTemps: c.tauxTemps }} />
          </>}
          {onglet === "salarie" && (rh ? (
            <FormulaireAction action={lienInfosAction} afficherBouton={false} className="carte formulaire pleine-largeur">
              <input type="hidden" name="id" value={c.id} />
              <h3>Informations du futur salarié</h3>
              <p className="discret">Lien personnel (30 jours) : nationalité et pièce d&apos;identité ou titre de séjour, date et lieu de naissance, numéro de sécurité sociale, photo, téléphone, adresse, contact d&apos;urgence, situation familiale. Dès qu&apos;il clique sur « Transmettre », ses informations s&apos;affichent ici et le contrat est mis à jour.</p>
              {c.jetonInfos && <><CopierLien chemin={`/embauche/${c.jetonInfos}`} /><p className="discret">Ouvrir : <Link href={`/embauche/${c.jetonInfos}`} className="lien-infos" target="_blank">/embauche/{c.jetonInfos.slice(0, 10)}…</Link></p></>}
              <label>{"Message du courriel (modifiable ; {lien} est remplacé par le lien personnel)"}<textarea name="message" rows={8} defaultValue={messageDefaut} maxLength={3000} /></label>
              <p className="boutons"><button type="submit" name="envoyer" value="1">Envoyer le lien par e-mail</button> <button type="submit" name="envoyer" value="0" className="secondaire">Générer le lien seulement</button></p>
              {c.infosSoumisesLe ? <div className="infos-recues">
                <p><span className="badge vert">Informations reçues</span> <small>{`Le ${h(c.infosSoumisesLe.toISOString())} : le contrat a été mis à jour.`}</small></p>
                <dl className="fiche">{CHAMPS_INFOS.map((f) => <div key={f.cle} className="champ"><dt>{f.libelle}</dt><dd>{valeur(f.cle)}</dd></div>)}</dl>
                {rh && l.pieces.length > 0 && <div className="pieces-recues">{l.pieces.map((x) => <a key={x.id} href={`/api/entree/pieces/${x.id}`} className="piece-recue" target="_blank" rel="noopener noreferrer">
                  {x.typeMime.startsWith("image/") ? <img src={`/api/entree/pieces/${x.id}`} alt="" /> : <span className="depot-pdf">PDF</span>}
                  <span>{x.nature === "photo" ? "Photo" : x.nature === "titre_sejour" ? "Titre de séjour" : "Pièce d'identité"}</span></a>)}</div>}
              </div> : c.jetonInfos ? <p className="discret">En attente des informations du futur salarié.</p> : null}
            </FormulaireAction>
          ) : c.infosSoumisesLe ? <section className="carte"><div className="infos-recues">
                <p><span className="badge vert">Informations reçues</span> <small>{`Le ${h(c.infosSoumisesLe.toISOString())} : le contrat a été mis à jour.`}</small></p>
                <dl className="fiche">{CHAMPS_INFOS.map((f) => <div key={f.cle} className="champ"><dt>{f.libelle}</dt><dd>{valeur(f.cle)}</dd></div>)}</dl>
                {rh && l.pieces.length > 0 && <div className="pieces-recues">{l.pieces.map((x) => <a key={x.id} href={`/api/entree/pieces/${x.id}`} className="piece-recue" target="_blank" rel="noopener noreferrer">
                  {x.typeMime.startsWith("image/") ? <img src={`/api/entree/pieces/${x.id}`} alt="" /> : <span className="depot-pdf">PDF</span>}
                  <span>{x.nature === "photo" ? "Photo" : x.nature === "titre_sejour" ? "Titre de séjour" : "Pièce d'identité"}</span></a>)}</div>}
              </div></section> : <p className="discret">Le service RH envoie le lien au futur salarié ; ses informations s&apos;afficheront ici.</p>)}
          {onglet === "rediger" && <>
            <FormulaireAction action={redigerAction} bouton="Enregistrer le texte du contrat" className="carte formulaire pleine-largeur redaction-contrat">
              <input type="hidden" name="id" value={c.id} />
              <h3>Rédiger le contrat</h3>
              <p className="discret">Modifiez directement le texte du contrat. Les passages modifiés à la main ne suivent plus les changements des informations ; le préambule est régénéré quand le futur salarié transmet ses informations.</p>
              <label>Préambule{texte.preambuleModifie && <span className="badge-modifie">rédigé à la main</span>}<textarea name="preambule" rows={4} maxLength={4000} defaultValue={texte.preambule} /></label>
              {genere.articles.map((a) => { const t = texte.articles.find((x) => x.titre === a.titre); return (
                <label key={a.titre}><span className="titre-article">{a.titre}</span>{t?.modifie && <span className="badge-modifie">rédigé à la main</span>}<textarea name={`article:${a.titre}`} rows={3} maxLength={4000} defaultValue={t?.texte ?? a.texte} /></label>); })}
              <label><span className="titre-article">Clauses particulières (facultatif)</span><textarea name="clauses" rows={3} maxLength={4000} defaultValue={c.texteModifie?.clauses ?? ""} placeholder="Ex. : clause de mobilité, véhicule de fonction, télétravail…" /></label>
            </FormulaireAction>
            {c.texteModifie && <form action={retablirAction} className="en-ligne"><input type="hidden" name="id" value={c.id} /><button type="submit" className="bouton-lien">Rétablir le texte automatique</button></form>}
            {rh && <FormulaireAction action={inviterAction} bouton="Inviter à la rédaction" className="carte formulaire">
              <input type="hidden" name="id" value={c.id} />
              <h3>Co-rédaction</h3>
              <p className="discret">Rédacteurs : {c.redacteurs.length ? `${c.redacteurs.length} invité(s)` : "aucun"}. Ils reçoivent une alerte et un courriel, et peuvent modifier et commenter le contrat (commentaires dans l&apos;onglet « Prévisualiser le contrat »).</p>
              <div className="liste-cases">
                {managerUser && !c.redacteurs.includes(managerUser.id) && <label className="case"><input type="checkbox" name="redacteurs" value={managerUser.id} /> {p.managerNom} (manager de la position)</label>}
                {invitables.map((u) => <label key={u.id} className="case"><input type="checkbox" name="redacteurs" value={u.id} /> {u.n ? `${u.p} ${u.n}` : "Administrateur RH"} (RH)</label>)}
              </div>
            </FormulaireAction>}
          </>}
        </section>
      )}

      {c.infosSoumisesLe && (rh || l.redacteur) && !(c.statut === "creation" && l.peutModifier) && (
        <section className="carte" aria-labelledby="t-infos">
          <h2 id="t-infos">Informations transmises par le futur salarié</h2>
          <p className="discret">Reçues le {h(c.infosSoumisesLe.toISOString())}.</p>
          <dl className="fiche">{CHAMPS_INFOS.map((f) => <div key={f.cle} className="champ"><dt>{f.libelle}</dt><dd>{valeur(f.cle)}</dd></div>)}</dl>
          {rh && l.pieces.length > 0 && <p>Pièces : {l.pieces.map((x) => <a key={x.id} href={`/api/entree/pieces/${x.id}`} className="lien-pj">{x.nature === "photo" ? "Photo" : x.nature === "titre_sejour" ? "Titre de séjour" : "Pièce d'identité"}</a>)}</p>}
        </section>
      )}

      {(c.statut !== "creation" || !l.peutModifier || onglet === "apercu") && <section aria-labelledby="t-apercu">
        <h2 id="t-apercu">{c.statut === "creation" ? "Prévisualisation du contrat" : "Contrat (lecture seule)"}</h2>
        <p className="boutons"><a className="bouton secondaire" href={`/api/entree/contrats/${c.id}/pdf`} target="_blank" rel="noopener noreferrer">Télécharger en PDF</a></p>
        <ApercuContrat id={c.id} texte={texte} commentaires={c.commentaires} peutCommenter={l.peutCommenter} />
        {c.commentaires.length > 0 && <ol className="liste-commentaires">{c.commentaires.map((x) => (
          <li key={x.id} className={x.resolu ? "resolu" : undefined}><strong>{x.nom}</strong> <small>{h(x.le)} · étape « {STATUTS_CONTRAT[x.etape as StatutContrat] ?? x.etape} »{x.resolu ? " · résolu" : ""}</small><br />
            {x.extrait && <q>{x.extrait}</q>} {x.texte}
            {!x.resolu && (x.par === s.idUtilisateur || rh) && <form action={resoudreAction} className="en-ligne"><input type="hidden" name="id" value={c.id} /><input type="hidden" name="idCom" value={x.id} /><button type="submit" className="bouton-lien">Marquer résolu</button></form>}
          </li>))}</ol>}
      </section>}

      {c.statut === "creation" && rh && (
        <FormulaireAction action={envoyerValidationAction} bouton="Envoyer en validation RH" className="carte formulaire">
          <input type="hidden" name="id" value={c.id} />
          <p>Le contrat devient lisible par chaque intervenant du circuit, qui reçoit une alerte et un courriel à son étape. Il ne peut plus être modifié, sauf s&apos;il est rejeté.</p>
        </FormulaireAction>
      )}
      {peut && c.statut !== "creation" && (
        <FormulaireAction action={deciderContratAction} afficherBouton={false} className="carte formulaire">
          <input type="hidden" name="id" value={c.id} />
          <p><strong>{STATUTS_CONTRAT[c.statut as StatutContrat]}</strong> : {c.statut === "attente_rrh" ? "en signant, vous envoyez le contrat au salarié pour signature électronique." : "validez, ou rejetez pour renvoyer le contrat en création."}</p>
          <label>Motif (si rejet)<input name="motif" maxLength={300} /></label>
          <div className="boutons"><button type="submit" name="decision" value="valider">{c.statut === "attente_rrh" ? "Signer (RRH) et envoyer au salarié" : "Valider"}</button><button type="submit" name="decision" value="refuser" className="secondaire">Rejeter</button></div>
        </FormulaireAction>
      )}
      {c.statut === "attente_salarie" && c.jeton && rh && (
        <section className="carte courriel-simule" aria-labelledby="t-mail">
          <h2 id="t-mail">E-mail envoyé (simulation)</h2>
          <p><strong>À :</strong> {c.emailPerso}<br /><strong>Objet :</strong> Votre contrat de travail à signer</p>
          <p>Bonjour {c.prenom}, votre contrat de travail est prêt. Vous pouvez le lire et le signer électroniquement jusqu&apos;au {c.jetonExpire?.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })} :</p>
          <p><Link href={`/signature/${c.jeton}`} className="lien-signature">Ouvrir le lien de signature</Link></p>
          <p className="discret">Aucun e-mail réel n&apos;est envoyé dans ce projet pédagogique ; le lien est utilisable une seule fois.</p>
        </section>
      )}
      {c.statut === "signe" && rh && (
        <FormulaireAction action={creerProfilAction} bouton="Créer le profil salarié" className="carte formulaire">
          <input type="hidden" name="id" value={c.id} />
          <p>Contrat signé par {c.signatureSalarie?.nom} le {c.signatureSalarie ? h(c.signatureSalarie.le) : ""}. La création du profil ouvre le dossier (informations personnelles et pièces comprises), archive le contrat signé, rattache le manager et marque le poste comme pourvu.</p>
        </FormulaireAction>
      )}
      {c.idCollaborateurCree && <p className="succes">Profil créé : <Link href={`/collaborateurs/${c.idCollaborateurCree}?onglet=carriere`}>ouvrir le dossier</Link>{c.idDocument && <> · <a href={`/api/documents/${c.idDocument}`}>contrat signé (PDF)</a></>} · <Link href="/comptes">créer son compte de connexion</Link></p>}

      {c.courriels.length > 0 && (rh || l.redacteur) && (
        <details className="carte courriel-simule"><summary>Courriels envoyés ({c.courriels.length}, simulation)</summary>
          <ol>{[...c.courriels].reverse().map((m, k) => <li key={k}><strong>{m.objet}</strong> <small>à {m.a} · {h(m.le)} · par {m.par}</small><pre>{m.corps}</pre></li>)}</ol>
        </details>
      )}
      <h2>Historique</h2>
      <ol className="frise">{[...c.etapes].reverse().map((e, k) => <li key={k}><time dateTime={e.le}>{h(e.le)}</time><strong>{e.decision}</strong><span>{e.nom}{e.motif ? ` : ${e.motif}` : ""}</span></li>)}</ol>
    </main>
  );
}
