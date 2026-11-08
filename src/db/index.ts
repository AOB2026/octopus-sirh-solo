import "server-only";
import { creerConnexion, type Db } from "./connect";
import * as schema from "./schema";

const globalPourDev = globalThis as unknown as { __db?: Promise<Db> };

export function getDb(): Promise<Db> {
  globalPourDev.__db ??= creerConnexion();
  return globalPourDev.__db;
}

export { schema };
export type { Db };
