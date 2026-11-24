"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Atualiza os dados do servidor periodicamente (ex.: bloco atual em "Hoje"). */
export function AutoRefresh({ intervalMs = 60_000 }: { intervalMs?: number }) {
  const router = useRouter();
  useEffect(() => {
    const id = setInterval(() => router.refresh(), intervalMs);
    return () => clearInterval(id);
  }, [router, intervalMs]);
  return null;
}
