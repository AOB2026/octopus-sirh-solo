import type { Metadata, Viewport } from "next";
import "./globals.css";
import { EnregistrerSw } from "@/components/enregistrer-sw";
import { VisionneusePdf } from "@/components/visionneuse-pdf";
import { estRecette } from "@/lib/environnement";

export const metadata: Metadata = {
  title: process.env.ENVIRONNEMENT === "recette" ? "[RECETTE] Octopus · SIRH" : "Octopus · SIRH",
  description: "SIRH de Nereis : GTA, Administration du personnel et Paie",
  applicationName: "Octopus",
  appleWebApp: { capable: true, title: "Octopus", statusBarStyle: "default" },
  icons: { icon: "/icons/icon-192.png", apple: "/icons/apple-touch-icon.png" },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#1f4e8c" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: `try{var t=localStorage.getItem("octopus_theme");if(t==="dark"||t==="light")document.documentElement.dataset.theme=t;if(localStorage.getItem("octopus_lateral")==="replie")document.documentElement.dataset.lateral="replie"}catch(e){}` }} />
      </head>
      <body className={estRecette() ? "env-recette" : undefined}>
        {estRecette() && <div className="bandeau-recette" role="note">Environnement de RECETTE : données de test, séparées de la production et réinitialisées à chaque déploiement.</div>}
        {children}<EnregistrerSw /><VisionneusePdf />
      </body>
    </html>
  );
}
