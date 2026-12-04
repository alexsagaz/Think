"use client";

import { useEffect, useState } from "react";
import { DEFAULT_TIMEZONE, nowInTimezone } from "@/lib/scheduler/time";

/**
 * Minutos do dia "agora", recalculados no navegador a cada 30 s (decisão 53).
 * Substitui o recarregamento do servidor a cada minuto que existia no Hoje.
 */
export function useNowMinutes(initial: number, timezone: string = DEFAULT_TIMEZONE): number {
  const [minutes, setMinutes] = useState(initial);
  useEffect(() => {
    const tick = () => setMinutes(nowInTimezone(timezone).minutes);
    tick();
    const id = setInterval(tick, 30_000);
    return () => clearInterval(id);
  }, [timezone]);
  return minutes;
}
