import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { FormulaireConnexion } from "./formulaire";
import { RaccourcisDemo } from "./raccourcis";
import { raccourcisActifs } from "../actions";
import { QrCode } from "@/components/qr-code";
import { BandeauRgpd } from "@/components/bandeau-rgpd";
import { urlPublique } from "@/lib/url-publique";

export const dynamic = "force-dynamic";

export default async function Login() {
  if (await getSession()) redirect("/accueil");
  return (
    <div className="page-connexion">
      <section className="connexion-visuel" aria-label="Présentation">
        <span className="logo" style={{ width: 44, height: 44, fontSize: "1.3rem" }} aria-hidden="true">O</span>
        <h1>Octopus</h1>
        <p>Le SIRH qui réunit le temps et les activités, l'administration du personnel, la paie, la formation, le recrutement et les entretiens.</p>
        <ul>
          <li>Absences, congés et calendrier d'équipe</li>
          <li>Dossier salarié, alertes d'échéances et documents</li>
          <li>Paie simulée, bulletins PDF et masse salariale</li>
          <li>Formation, recrutement et performance</li>
        </ul>
      </section>
      <main className="connexion-formulaire">
        <div>
          <h1 style={{ fontSize: "1.5rem" }}>Connexion</h1>
          <p className="sous-titre">Utilisez votre adresse e-mail professionnelle.</p>
          <FormulaireConnexion />
          {(await raccourcisActifs()) && <RaccourcisDemo />}
          <details className="qr-login"><summary>Installer l&apos;application sur mon téléphone</summary>
            <QrCode valeur={`${await urlPublique()}/login?source=qr`} taille={170} libelle="QR code pour ouvrir Octopus sur votre téléphone" />
            <p className="discret">Scannez, puis « Ajouter à l&apos;écran d&apos;accueil ».</p>
          </details>
          <p className="sous-titre" style={{ marginTop: 18, fontSize: ".84rem" }}>Mot de passe oublié ? Demandez sa réinitialisation à votre service RH : un mot de passe provisoire vous sera remis.</p>
        </div>
      </main>
      <BandeauRgpd connecte={false} />
    </div>
  );
}
