import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { actualites } from "@/db/schema";
import { exigerSession } from "@/lib/session";
import { frDate } from "@/lib/gta";
import { ABONNEMENTS, type Abonnement } from "@/lib/preferences";

export const dynamic = "force-dynamic";

export default async function Actualite({ params }: { params: Promise<{ id: string }> }) {
  await exigerSession();
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const db = await getDb();
  const [a] = await db.select().from(actualites).where(eq(actualites.id, id));
  if (!a) notFound();
  return (
    <main>
      <p><Link href="/actualites">← Toutes les actualités</Link></p>
      <span className="etiquette">{ABONNEMENTS[a.theme as Abonnement] ?? a.theme}</span>
      <h1>{a.titre}</h1>
      <p className="sous-titre">Publié le {frDate(a.publieLe)}{a.dateEvenement ? ` · événement le ${frDate(a.dateEvenement)}` : ""}</p>
      <div className="carte"><p><strong>{a.resume}</strong></p>{a.contenu.split("\n").filter(Boolean).map((p, i) => <p key={i}>{p}</p>)}</div>
    </main>
  );
}
