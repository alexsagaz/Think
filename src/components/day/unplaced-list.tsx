"use client";

import { useState } from "react";
import { formatMinutes, formatShortDate, WEEKDAY_SHORT } from "@/lib/labels";
import { isoWeekday } from "@/lib/scheduler/time";
import { PlaceDialog } from "./place-dialog";
import type { UnplacedView } from "./types";

/** Tarefas de casa sem horário, com encaixe manual. */
export function UnplacedList({ items, defaultDate, title = "Tarefas de casa sem horário" }: { items: UnplacedView[]; defaultDate: string; title?: string }) {
  const [placing, setPlacing] = useState<UnplacedView | null>(null);
  if (items.length === 0) return null;
  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-1.5" aria-label={title}>
      <h2 className="font-medium">{title}</h2>
      <p className="text-xs text-muted-foreground">Faltou tempo nos blocos Casa. Encaixe num horário livre quando fizer sentido.</p>
      <ul className="grid grid-cols-[minmax(0,1fr)] gap-1">
        {items.map((u) => (
          <li key={u.occurrenceId} className="flex flex-wrap items-center gap-2 rounded-md border border-dashed bg-card px-3 py-2 text-sm">
            <span className="min-w-0 flex-1 truncate">
              {u.title}{" "}
              <span className="text-xs text-muted-foreground">
                · {formatMinutes(u.durationMin)} · {WEEKDAY_SHORT[isoWeekday(u.plannedDate)]} {formatShortDate(u.plannedDate)}
                {u.status === "adiada" ? " · adiada" : ""}
              </span>
            </span>
            <button type="button" className="text-xs underline underline-offset-2" onClick={() => setPlacing(u)}>
              Encaixar
            </button>
          </li>
        ))}
      </ul>
      <PlaceDialog item={placing} defaultDate={placing && placing.plannedDate > defaultDate ? placing.plannedDate : defaultDate} onClose={() => setPlacing(null)} />
    </section>
  );
}
