"use client";
import { useEffect } from "react";
/** Mémorise la période de paie active : en changeant d'écran, on reste sur le même mois (lot 81). */
export function MemoPeriode({ id }: { id: number }) {
  useEffect(() => { document.cookie = `paie_periode=${id}; path=/; max-age=2592000; samesite=lax`; }, [id]);
  return null;
}
