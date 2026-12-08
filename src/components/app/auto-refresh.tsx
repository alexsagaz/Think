"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { DEFAULT_TIMEZONE, nowInTimezone } from "@/lib/scheduler/time";

const STALE_AFTER_MS = 5 * 60_000;

/**
 * Busca dados novos do servidor só quando faz sentido (decisão 53):
 * - ao voltar para a aba depois de mais de 5 minutos fora;
 * - quando o dia muda (meia-noite em São Paulo).
 * O relógio do "agora" roda no navegador (`useNowMinutes`), sem rede.
 */
export function AutoRefresh({ date, timezone = DEFAULT_TIMEZONE }: { date: string; timezone?: string }) {
  const router = useRouter();
  const hiddenAt = useRef<number | null>(null);

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        hiddenAt.current = Date.now();
        return;
      }
      const away = hiddenAt.current === null ? 0 : Date.now() - hiddenAt.current;
      hiddenAt.current = null;
      if (away > STALE_AFTER_MS || nowInTimezone(timezone).date !== date) router.refresh();
    };
    const dayCheck = setInterval(() => {
      if (document.visibilityState === "visible" && nowInTimezone(timezone).date !== date) router.refresh();
    }, 60_000);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      clearInterval(dayCheck);
    };
  }, [router, date, timezone]);

  return null;
}
