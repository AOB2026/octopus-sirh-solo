import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = { title: "Guichet RH", description: "Demandes RH et changements de cycle horaire, traités avec l'aide d'un robot relié au SIRH Octopus de Nereis." };
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function Racine({ children }: { children: React.ReactNode }) {
  return <html lang="fr"><body>{children}</body></html>;
}
