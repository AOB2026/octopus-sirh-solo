import { redirect } from "next/navigation";
import { exigerSession } from "@/lib/session";

/** « Mon dossier » : ouvre directement le dossier de la personne connectée, quel que soit son profil. */
export default async function MonDossier() {
  const s = await exigerSession();
  if (s.idCollaborateur !== null) redirect(`/collaborateurs/${s.idCollaborateur}`);
  return <main><h1>Mon dossier</h1><p>Aucun dossier collaborateur n&apos;est rattaché à ce compte.</p></main>;
}
