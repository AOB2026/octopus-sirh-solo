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
        <h1 className="sr-only">Octopus</h1>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/octopus-connexion.jpg" alt="Octopus" className="connexion-image" width={1738} height={905} />
        <div className="connexion-texte">
          <p className="connexion-accroche">Le SIRH qui réunit le temps et les activités, l&apos;administration du personnel, la paie, la formation, le recrutement et les entretiens.</p>
          <ul>
            <li>Absences, congés et calendrier d&apos;équipe</li>
            <li>Dossier salarié, alertes d&apos;échéances et documents</li>
            <li>Paie simulée, bulletins PDF et masse salariale</li>
            <li>Formation, recrutement et performance</li>
          </ul>
        </div>
      </section>
      <main className="connexion-formulaire">
        <div>
          <img src="/octopus-logo.png" alt="" width={56} height={56} className="connexion-logo" />
          <h1 style={{ fontSize: "1.5rem" }}>Connexion</h1>
          <img src="/nereis-logo.png" alt="Nereis" className="logo-entreprise" width={180} height={94} />
          <p className="sous-titre">Espace RH des salariés de Nereis : utilisez votre adresse e-mail professionnelle.</p>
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
