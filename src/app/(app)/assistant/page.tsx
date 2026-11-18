import { eq } from "drizzle-orm";
import { exigerSession } from "@/lib/session";
import { getDb } from "@/db";
import { collaborateurs } from "@/db/schema";
import { SUGGESTIONS } from "@/lib/assistant";
import { AssistantRh } from "@/components/assistant-rh";

export const dynamic = "force-dynamic";
export default async function Assistant() {
  const s = await exigerSession();
  const [c] = s.idCollaborateur ? await (await getDb()).select({ prenom: collaborateurs.prenom }).from(collaborateurs).where(eq(collaborateurs.idCollaborateur, s.idCollaborateur)) : [];
  return (
    <main>
      <h1>Octo, votre assistant RH</h1>
      <p className="sous-titre">Réponses immédiates sur votre situation personnelle et sur la convention collective. L&apos;assistant fonctionne dans le SIRH, sans service externe : aucune donnée n&apos;est transmise à un tiers. Pour une question complexe, il vous propose de la transmettre à la RH.</p>
      <AssistantRh prenom={c?.prenom ?? ""} suggestions={SUGGESTIONS} />
    </main>
  );
}
