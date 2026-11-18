import { exigerSession } from "@/lib/session";
import { QrCode } from "@/components/qr-code";
import { BoutonInstaller } from "@/components/bouton-installer";
import { urlPublique } from "@/lib/url-publique";

export const dynamic = "force-dynamic";

/** Application mobile (lot 53) : installation de l'application web (PWA) en scannant un QR code. */
export default async function Application() {
  await exigerSession();
  const base = await urlPublique();
  return (
    <main>
      <h1>Application mobile</h1>
      <p className="sous-titre">Octopus s&apos;installe sur votre téléphone comme une application : icône sur l&apos;écran d&apos;accueil, plein écran, raccourcis « Poser une absence » et « Calendrier ». Aucun magasin d&apos;applications n&apos;est nécessaire.</p>
      <div className="grille-application">
        <section className="carte qr-carte" aria-labelledby="t-qr">
          <h2 id="t-qr">1. Scannez avec votre téléphone</h2>
          <QrCode valeur={`${base}/login?source=qr`} libelle={`QR code vers ${base}/login`} />
          <p className="discret">{base}/login</p>
        </section>
        <section className="carte" aria-labelledby="t-installer">
          <h2 id="t-installer">2. Installez</h2>
          <h3>iPhone (Safari)</h3>
          <ol><li>Ouvrez le lien du QR code dans Safari.</li><li>Touchez le bouton Partager.</li><li>Choisissez « Sur l&apos;écran d&apos;accueil », puis « Ajouter ».</li></ol>
          <h3>Android (Chrome)</h3>
          <ol><li>Ouvrez le lien du QR code dans Chrome.</li><li>Touchez « Installer l&apos;application » (ou menu ⋮ → « Ajouter à l&apos;écran d&apos;accueil »).</li></ol>
          <h3>Cet appareil</h3>
          <BoutonInstaller />
        </section>
        <section className="carte qr-carte" aria-labelledby="t-coffre">
          <h2 id="t-coffre">Votre coffre-fort sur mobile</h2>
          <QrCode valeur={`${base}/coffre`} taille={150} libelle={`QR code vers ${base}/coffre`} />
          <p className="discret">Accès avec vos identifiants personnels, y compris après votre départ.</p>
        </section>
      </div>
    </main>
  );
}
