import "server-only";
import { creerConnexion, type Db } from "./connect";

const g = globalThis as unknown as { __guichetDb?: Promise<Db> };
export function getDb(): Promise<Db> {
  g.__guichetDb ??= creerConnexion().then((c) => c.db);
  return g.__guichetDb;
}
export type { Db };
