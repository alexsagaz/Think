"use client";

import { CalendarPlus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { AreaDot } from "@/components/areas/area-ui";
import type { TaskView } from "@/components/day/types";
import { AllocateDialog } from "@/components/tasks/allocate-dialog";
import { Button } from "@/components/ui/button";
import { formatMinutes, formatShortDate, WEEKDAY_SHORT } from "@/lib/labels";
import { isoWeekday } from "@/lib/scheduler/time";
import { cn } from "@/lib/utils";
import { LoadBar } from "./load-bar";

export function WeekDistribute({
  days,
  tasks,
  focusProjectIds,
  focusAreaIds,
  today,
  defaultDate,
}: {
  days: { date: string; planned: number; capacity: number }[];
  tasks: TaskView[];
  focusProjectIds: string[];
  focusAreaIds: string[];
  today: string;
  defaultDate: string;
}) {
  const [allocating, setAllocating] = useState<TaskView | null>(null);
  const inFocus = (t: TaskView) => (t.projectId && focusProjectIds.includes(t.projectId)) || (t.areaId && focusAreaIds.includes(t.areaId));
  const sorted = [...tasks].sort((a, b) => Number(Boolean(inFocus(b))) - Number(Boolean(inFocus(a))));
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
      <section aria-label="Carga dos dias" className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
        {days.map((d) => (
          <Link
            key={d.date}
            href={`/calendario?modo=dia&data=${d.date}`}
            className={cn("grid gap-1.5 rounded-lg border bg-card p-2.5", d.date < today && "opacity-50")}
          >
            <span className="font-serif text-base">
              {WEEKDAY_SHORT[isoWeekday(d.date)]} <span className="text-sm text-muted-foreground">{formatShortDate(d.date)}</span>
            </span>
            <LoadBar planned={d.planned} capacity={d.capacity} compact />
            <span className={cn("text-xs tabular-nums", d.planned > d.capacity ? "text-area-terracota" : "text-muted-foreground")}>
              {formatMinutes(d.planned)} / {formatMinutes(d.capacity)}
            </span>
          </Link>
        ))}
      </section>
      <section aria-labelledby="fila" className="grid grid-cols-[minmax(0,1fr)] gap-2">
        <h3 id="fila" className="text-lg">Tarefas para distribuir</h3>
        {sorted.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhuma tarefa na fila.</p>
        ) : (
          <ul className="grid grid-cols-[minmax(0,1fr)] rounded-lg border bg-card px-3 sm:px-4">
            {sorted.map((t) => (
              <li key={t.id} className="flex items-center gap-3 py-2 text-sm rule-dotted last:border-b-0">
                <AreaDot area={t.area} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{t.title}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {[inFocus(t) ? "em foco" : null, t.projectName, t.estimatedMin ? formatMinutes(t.estimatedMin) : null].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <Button size="sm" variant="outline" onClick={() => setAllocating(t)}>
                  <CalendarPlus /> Encaixar
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>
      <AllocateDialog task={allocating} today={defaultDate} onClose={() => setAllocating(null)} />
    </div>
  );
}
