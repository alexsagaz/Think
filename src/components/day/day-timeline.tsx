"use client";

import { AlertCircle, ChevronRight } from "lucide-react";
import { useState } from "react";
import { blockClasses, KIND_ICON } from "@/components/calendar/block-style";
import { formatShortDate, ITEM_STATUS_LABEL, KIND_LABEL, THEME_LABEL } from "@/lib/labels";
import { formatHHMM } from "@/lib/scheduler/time";
import { cn } from "@/lib/utils";
import { BlockDayDialog } from "./block-day-dialog";
import { OutcomeControl } from "./outcome-control";
import type { BlockPlanView, DayPlanView, ItemView } from "./types";
import { UnplacedList } from "./unplaced-list";

function range(a: number, b: number) {
  return `${formatHHMM(a)}–${formatHHMM(b)}`;
}

function PlanSummary({ p }: { p: BlockPlanView }) {
  const done = p.checklist.filter((s) => s.done).length;
  return (
    <span className="block min-w-0 text-xs text-muted-foreground">
      {p.focus && <span className="block truncate text-foreground">{p.focus}</span>}
      {p.children.map((c) => (
        <span key={c.id} className="block truncate">
          • {c.title}
          {c.status !== "planejado" ? ` (${ITEM_STATUS_LABEL[c.status].toLowerCase()})` : ""}
        </span>
      ))}
      {p.checklist.length > 0 && (
        <span className="block">
          {done}/{p.checklist.length} passos
        </span>
      )}
    </span>
  );
}

export function DayTimeline({
  plan,
  nowMinutes,
  isToday,
  pendingPast,
}: {
  plan: DayPlanView;
  nowMinutes: number;
  isToday: boolean;
  pendingPast: ItemView[];
}) {
  const [openKey, setOpenKey] = useState<string | null>(null);
  const open = plan.blocks.find((b) => b.block.id === openKey) ?? null;
  const vagos = plan.blocks.filter((b) => b.specStatus === "vago" && (!isToday || b.block.end > nowMinutes));

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      {pendingPast.length > 0 && (
        <section className="rounded-lg border border-sky-200 bg-sky-50/60 p-3 text-sm" aria-labelledby="pendentes">
          <h2 id="pendentes" className="font-medium">
            Ficaram {pendingPast.length} {pendingPast.length === 1 ? "item" : "itens"} de dias anteriores sem registro
          </h2>
          <p className="text-xs text-muted-foreground">Marque como foi, se lembrar. Tarefas não feitas já voltaram para a fila.</p>
          <ul className="mt-2 grid grid-cols-[minmax(0,1fr)] gap-1">
            {pendingPast.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-2">
                <span className="w-14 shrink-0 text-xs text-muted-foreground">{formatShortDate(i.date)}</span>
                <span className="min-w-0 flex-1 truncate">{i.title}</span>
                <OutcomeControl target={{ kind: "item", itemId: i.id }} status={i.status} compact />
              </li>
            ))}
          </ul>
        </section>
      )}

      {vagos.length > 0 && (
        <p className="flex items-center gap-2 rounded-md border border-dashed border-amber-300 bg-amber-50/60 px-3 py-2 text-sm text-amber-950">
          <AlertCircle className="size-4 shrink-0" aria-hidden />
          {vagos.length === 1 ? "1 bloco ainda está vago." : `${vagos.length} blocos ainda estão vagos.`} Defina o que vai fazer antes de começar.
        </p>
      )}

      <ol className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
        {plan.blocks.map((p) => {
          const b = p.block;
          const Icon = KIND_ICON[b.kind];
          const past = isToday && b.end <= nowMinutes;
          const current = isToday && b.start <= nowMinutes && nowMinutes < b.end && b.kind !== "referencia_visual";
          const clickable = b.acceptsTasks || b.isHabit;
          return (
            <li
              key={b.id}
              className={cn(
                "rounded-md px-3 py-2 text-sm",
                blockClasses(b.kind, b.theme),
                past && p.instanceStatus === null && "opacity-60",
                current && "ring-2 ring-amber-400",
              )}
            >
              <div className="flex items-center gap-3">
                <span className="w-24 shrink-0 tabular-nums">{range(b.start, b.end)}</span>
                <Icon className="size-4 shrink-0 opacity-70" aria-label={KIND_LABEL[b.kind]} />
                {clickable ? (
                  <button type="button" className="flex min-w-0 flex-1 items-center gap-1 text-left" onClick={() => setOpenKey(b.id)}>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{b.title}</span>
                      {p.specStatus === "vago" ? (
                        <span className="block text-xs text-amber-800">vago — toque para definir</span>
                      ) : (
                        <PlanSummary p={p} />
                      )}
                    </span>
                    <ChevronRight className="size-4 shrink-0 opacity-50" aria-hidden />
                  </button>
                ) : (
                  <span className="min-w-0 flex-1 truncate font-medium">{b.title}</span>
                )}
                {b.theme && !clickable && <span className="hidden text-xs text-muted-foreground sm:inline">{THEME_LABEL[b.theme]}</span>}
              </div>
              {b.isHabit && !b.acceptsTasks && (
                <div className="mt-1 pl-[6.75rem]">
                  <OutcomeControl target={{ kind: "block", blockId: b.id, date: plan.date }} status={p.instanceStatus} compact />
                </div>
              )}
            </li>
          );
        })}
      </ol>

      {plan.loose.length > 0 && (
        <section aria-labelledby="avulsos" className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
          <h2 id="avulsos" className="font-medium">Encaixados fora dos blocos</h2>
          <ul className="grid grid-cols-[minmax(0,1fr)] gap-1">
            {plan.loose.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-2 rounded-md border bg-card px-3 py-2 text-sm">
                <span className="w-24 shrink-0 tabular-nums text-xs text-muted-foreground">{range(i.start, i.end)}</span>
                <span className="min-w-0 flex-1 truncate">{i.title}</span>
                <OutcomeControl target={{ kind: "item", itemId: i.id }} status={i.status} compact />
              </li>
            ))}
          </ul>
        </section>
      )}

      <UnplacedList items={plan.unplaced} defaultDate={plan.date} />

      <BlockDayDialog open={open !== null} onOpenChange={(o) => !o && setOpenKey(null)} plan={open} />
    </div>
  );
}
