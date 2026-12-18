"use client";

import { useRouter } from "next/navigation";
import { isValidIsoDate } from "@/lib/scheduler/time";

/** "Ir para data" (decisão 80): troca a data do Calendário mantendo a visão. */
export function GoToDate({ mode, date }: { mode: string; date: string }) {
  const router = useRouter();
  return (
    <input
      type="date"
      aria-label="Ir para data"
      title="Ir para data"
      defaultValue={date}
      key={date}
      className="h-8 rounded-md border bg-card px-2 text-sm"
      onChange={(e) => {
        const v = e.target.value;
        if (v && v >= "2000-01-01" && isValidIsoDate(v)) router.push(`/calendario?modo=${mode}&data=${v}`);
      }}
    />
  );
}
