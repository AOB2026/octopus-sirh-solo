import QRCode from "qrcode";

/** QR code SVG généré côté serveur (bibliothèque qrcode, libre). */
export async function QrCode({ valeur, taille = 220, libelle }: { valeur: string; taille?: number; libelle: string }) {
  const svg = await QRCode.toString(valeur, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#0f2342", light: "#ffffff" } });
  return <div className="qr-code" role="img" aria-label={libelle} style={{ width: taille, height: taille }} dangerouslySetInnerHTML={{ __html: svg }} />;
}
