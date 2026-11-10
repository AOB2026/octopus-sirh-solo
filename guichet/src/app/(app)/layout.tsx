import Link from "next/link";
import { exigerSession } from "@/lib/session";
import { urlSirh } from "@/lib/sirh";
import { deconnexion } from "../actions";

export const dynamic = "force-dynamic";

export default async function MiseEnPage({ children }: { children: React.ReactNode }) {
  const u = await exigerSession();
  const sirh = urlSirh();
  return (
    <>
      <header className="entete">
        <nav className="dedans" aria-label="Navigation principale">
          <Link href="/" className="marque">Guichet RH</Link>
          <Link href="/">{u.role === "RH_ADMIN" ? "File des demandes" : "Mes demandes"}</Link>
          <Link href="/nouvelle">Nouvelle demande</Link>
          {u.role === "RH_ADMIN" && <Link href="/robot">Robot</Link>}
          {sirh && <a href={sirh} target="_blank" rel="noopener noreferrer">SIRH ↗</a>}
          <span>{u.prenom} {u.nom}</span>
          <form action={deconnexion}><button type="submit">Quitter</button></form>
        </nav>
      </header>
      {children}
    </>
  );
}
