import Link from "next/link";
import { exigerSession } from "@/lib/session";
import { referentiel } from "@/lib/sirh";
import { TYPES, estType, type TypeTicket } from "@/lib/tickets";
import { Formulaire } from "@/components/formulaire";
import { ChampsCycle } from "@/components/champs-cycle";
import { creer } from "../../actions";

export default async function Nouvelle({ searchParams }: { searchParams: Promise<{ type?: string }> }) {
  const u = await exigerSession();
  const type = (await searchParams).type ?? "";
  const permis = (Object.keys(TYPES) as TypeTicket[]).filter((t) => TYPES[t].roles.includes(u.role));
  if (!estType(type) || !permis.includes(type)) {
    return (
      <main>
        <h1>Nouvelle demande</h1>
        <p className="sous-titre">Choisissez le type de demande.</p>
        <div className="grille">
          {permis.map((t) => (
            <Link key={t} href={`/nouvelle?type=${t}`} className="carte choix">
              <strong>{TYPES[t].libelle}</strong>{TYPES[t].automatisable && <> <span className="badge robot">Traité par le robot</span></>}
              <p className="sous-titre">{TYPES[t].aide}</p>
            </Link>
          ))}
        </div>
      </main>
    );
  }
  const t = TYPES[type];
  const refSirh = type === "cycle_horaire" ? await referentiel(u.idSirh) : null;
  return (
    <main>
      <p><Link href="/nouvelle">← Autre type de demande</Link></p>
      <h1>{t.libelle}</h1>
      <p className="sous-titre">{t.aide} Délai visé : {t.delaiJours} jours ouvrés.</p>
      {type === "cycle_horaire" ? (
        !refSirh ? <p className="erreur" role="alert">Le SIRH est injoignable pour le moment : la liste des collaborateurs et des cycles ne peut pas être chargée. Rechargez la page dans une minute.</p>
          : refSirh.collaborateurs.length === 0 ? <p className="erreur" role="alert">Aucun collaborateur dans votre périmètre.</p> : (
            <Formulaire action={creer} bouton="Envoyer la demande" className="carte formulaire">
              <input type="hidden" name="type" value={type} />
              <ChampsCycle refSirh={refSirh} />
              <p className="info">Dès l'envoi, le robot vérifie la demande dans le SIRH (durée du contrat, dates, règles légales). En cas d'anomalie, elle vous revient avec l'explication. Sinon, elle est validée par un gestionnaire RH puis appliquée automatiquement.</p>
            </Formulaire>
          )
      ) : (
        <Formulaire action={creer} bouton="Envoyer la demande" className="carte formulaire">
          <input type="hidden" name="type" value={type} />
          <label>Objet<input name="titre" maxLength={120} required /></label>
          <label>Votre demande<textarea name="description" maxLength={2000} required /></label>
        </Formulaire>
      )}
    </main>
  );
}
