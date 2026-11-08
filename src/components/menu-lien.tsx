"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

/** Lien de menu qui se met en évidence quand on est sur la page (ou une de ses sous-pages). */
export function MenuLien({ href, children }: { href: string; children: React.ReactNode }) {
  const chemin = usePathname();
  const actif = chemin === href || chemin.startsWith(href + "/");
  return <Link href={href} aria-current={actif ? "page" : undefined}>{children}</Link>;
}
