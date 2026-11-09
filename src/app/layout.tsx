import type { Metadata, Viewport } from "next";
import "./globals.css";
import { EnregistrerSw } from "@/components/enregistrer-sw";

export const metadata: Metadata = {
  title: "Octopus · SIRH",
  description: "SIRH pédagogique : GTA, Administration du personnel et Paie",
  applicationName: "Octopus",
  appleWebApp: { capable: true, title: "Octopus", statusBarStyle: "default" },
  icons: { icon: "/icons/icon-192.png", apple: "/icons/apple-touch-icon.png" },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#1f4e8c" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: `try{var t=localStorage.getItem("octopus_theme");if(t==="dark"||t==="light")document.documentElement.dataset.theme=t}catch(e){}` }} />
      </head>
      <body>{children}<EnregistrerSw /></body>
    </html>
  );
}
