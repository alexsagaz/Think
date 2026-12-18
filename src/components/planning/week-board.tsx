"use client";

import { Plus, X } from "lucide-react";
import { startTransition, useOptimistic, useState } from "react";
import { toast } from "sonner";
import { planTaskAction, setDayCapacityAction } from "@/app/(app)/today-actions";
import type { PlanTaskView } from "@/components/today/day-plan";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { formatMinutes, formatShortDate, WEEKDAY_SHORT } from "@/lib/labels";
import { CAPACITY_LABEL, CAPACITY_LEVELS, planLoad, type CapacityLevel, type CapacitySettings } from "@/lib/scheduler/flex";
import { isoWeekday } from "@/lib/scheduler/time";
import { cn } from "@/lib/utils";

export interface WeekDayView {
  date: string;
  level: CapacityLevel;
  /** Âncoras do dia (trabalho e compromissos), já formatadas. */
  anchors: string[];
  houseMin: number;
  tasks: PlanTaskView[];
}

interface State {
  days: WeekDayView[];
  queue: PlanTaskView[];
}

type Patch = { type: "level"; date: string; level: CapacityLevel } | { type: "move"; id: string; to: string | null };

function reduce(s: State, p: Patch): State {
  if (p.type === "level") return { ...s, days: s.days.map((d) => (d.date === p.date ? { ...d, level: p.level } : d)) };
  const task = [...s.queue, ...s.days.flatMap((d) => d.tasks)].find((t) => t.id === p.id);
  if (!task) return s;
  const moved = { ...task, plannedFor: p.to, plannedTime: null };
  return {
    queue: p.to === null ? [moved, ...s.queue.filter((t) => t.id !== p.id)] : s.queue.filter((t) => t.id !== p.id),
    days: s.days.map((d) => ({
      ...d,
      tasks: d.date === p.to ? [...d.tasks.filter((t) => t.id !== p.id), moved] : d.tasks.filter((t) => t.id !== p.id),
    })),
  };
}

export const LEVEL_BG: Record<CapacityLevel, string> = { folga: "bg-algodao", leve: "bg-broto", normal: "bg-amarelo", cheio: "bg-laranja" };

/** Semana por capacidade (decisão 70): cada dia com o seu nível e as tarefas que cabem nele. */
export function WeekBoard({ days, queue, settings, today }: { days: WeekDayView[]; queue: PlanTaskView[]; settings: CapacitySettings; today: string }) {
  const [state, apply] = useOptimistic<State, Patch>({ days, queue }, reduce);
  const [pickFor, setPickFor] = useState<string | null>(null);
  const [filter, setFilter] = useState("");

  const run = (patch: Patch, action: () => Promise<{ ok: boolean; error?: string }>) =>
    startTransition(async () => {
      apply(patch);
      const r = await action();
      if (!r.ok) toast.error(r.error ?? "Não foi possível salvar. A tela voltou ao estado anterior.");
    });

  const move = (id: string, to: string | null) => run({ type: "move", id, to }, () => planTaskAction({ taskId: id, date: to }));
  const pickDay = state.days.find((d) => d.date === pickFor) ?? null;
  const f = filter.trim().toLocaleLowerCase("pt-BR");
  const shownQueue = state.queue.filter((t) => !f || t.title.toLocaleLowerCase("pt-BR").includes(f));
  const totals = state.days.reduce(
    (acc, d) => {
      const l = planLoad(d.tasks, d.level, settings);
      return { planned: acc.planned + l.plannedMin, capacity: acc.capacity + l.capacityMin };
    },
    { planned: 0, capacity: 0 },
  );

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <p className="text-sm">
        Semana: <strong>{formatMinutes(totals.planned)}</strong> planejado de <strong>{formatMinutes(totals.capacity)}</strong> de capacidade.{" "}
        {totals.planned > totals.capacity ? "Passou: vale aliviar algum dia." : "Sobra espaço para imprevistos, e isso é bom."}
      </p>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {state.days.map((d) => {
          const load = planLoad(d.tasks, d.level, settings);
          const past = d.date < today;
          const pct = load.capacityMin > 0 ? Math.min(load.plannedMin / load.capacityMin, 1) : load.plannedMin > 0 ? 1 : 0;
          return (
            <section key={d.date} aria-label={`${WEEKDAY_SHORT[isoWeekday(d.date)]} ${formatShortDate(d.date)}`} className={cn("grid content-start gap-2 rounded-3xl bg-card p-3 ring-1 ring-rule", d.date === today && "ring-2 ring-oliva-profundo", past && "opacity-70")}>
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-lg font-extrabold">
                  {WEEKDAY_SHORT[isoWeekday(d.date)]} <span className="text-sm font-semibold text-muted-foreground">{formatShortDate(d.date)}</span>
                </h3>
                {d.date === today && <span className="rounded-full bg-amarelo px-2 text-xs font-bold">hoje</span>}
              </div>
              <div className="text-xs text-muted-foreground">
                {d.anchors.length ? d.anchors.join(" · ") : "sem âncoras"}
                {d.houseMin > 0 && ` · casa ${formatMinutes(d.houseMin)}`}
              </div>
              <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="Capacidade do dia">
                {CAPACITY_LEVELS.map((l) => (
                  <button
                    key={l}
                    type="button"
                    role="radio"
                    aria-checked={d.level === l}
                    disabled={past}
                    onClick={() => d.level !== l && run({ type: "level", date: d.date, level: l }, () => setDayCapacityAction({ date: d.date, level: l }))}
                    className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", d.level === l ? LEVEL_BG[l] : "bg-soft text-muted-foreground")}
                  >
                    {CAPACITY_LABEL[l]}
                  </button>
                ))}
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-soft" aria-hidden>
                <div className={cn("h-full rounded-full", load.over ? "bg-framboesa" : LEVEL_BG[d.level])} style={{ width: `${pct * 100}%` }} />
              </div>
              <div className="text-xs font-semibold tabular-nums">
                {formatMinutes(load.plannedMin)} / {formatMinutes(load.capacityMin)}
                {load.over && " · passou"}
              </div>
              <ul className="grid gap-1">
                {d.tasks.map((t) => (
                  <li key={t.id} className={cn("flex items-center gap-1 rounded-xl bg-soft px-2 py-1 text-sm", t.done && "line-through opacity-60")}>
                    <span className="min-w-0 flex-1 truncate">{t.title}</span>
                    {t.estimatedMin != null && <span className="shrink-0 text-xs text-muted-foreground">{formatMinutes(t.estimatedMin)}</span>}
                    {!t.done && (
                      <button type="button" className="shrink-0 rounded-full p-0.5 hover:bg-card" aria-label={`Tirar ${t.title} do dia`} onClick={() => move(t.id, null)}>
                        <X className="size-3.5" aria-hidden />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
              {!past && (
                <Button size="sm" variant="ghost" className="justify-self-start" onClick={() => setPickFor(d.date)}>
                  <Plus /> Tarefa
                </Button>
              )}
            </section>
          );
        })}
      </div>

      <Dialog open={pickDay !== null} onOpenChange={(v) => !v && setPickFor(null)}>
        <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{pickDay ? `Para ${WEEKDAY_SHORT[isoWeekday(pickDay.date)]} ${formatShortDate(pickDay.date)}` : "Escolher tarefa"}</DialogTitle>
            <DialogDescription>
              {pickDay && (() => {
                const l = planLoad(pickDay.tasks, pickDay.level, settings);
                return l.capacityMin === 0 ? "Dia de folga." : l.over ? "Esse dia já passou da capacidade." : `Cabe mais ${formatMinutes(l.remainingMin)}.`;
              })()}
            </DialogDescription>
          </DialogHeader>
          <Input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filtrar…" aria-label="Filtrar a fila" />
          {shownQueue.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">{state.queue.length === 0 ? "A fila está vazia." : "Nada com esse filtro."}</p>
          ) : (
            <ul className="grid gap-1">
              {shownQueue.map((t) => (
                <li key={t.id}>
                  <button
                    type="button"
                    className="flex w-full items-center gap-3 rounded-2xl px-3 py-2 text-left hover:bg-soft"
                    onClick={() => pickDay && move(t.id, pickDay.date)}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{t.title}</span>
                      <span className="flex flex-wrap gap-x-2 text-xs text-muted-foreground">
                        <span>{t.estimatedMin != null ? formatMinutes(Math.max(t.estimatedMin - t.doneMin, 0)) : "sem estimativa"}</span>
                        {t.projectName && <span>{t.projectName}</span>}
                        {t.deadline && <span>prazo {formatShortDate(t.deadline)}</span>}
                      </span>
                    </span>
                    <Plus className="size-4 shrink-0" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </DialogContent>
      </Dialog>

      <section aria-labelledby="fila-semana" className="grid grid-cols-[minmax(0,1fr)] gap-2 rounded-3xl bg-soft p-4">
        <h3 id="fila-semana" className="text-lg font-extrabold">
          Fila sem dia ({state.queue.length})
        </h3>
        {state.queue.length === 0 ? (
          <p className="text-sm text-muted-foreground">Tudo que está na fila já tem dia.</p>
        ) : (
          <ul className="grid gap-1 sm:grid-cols-2">
            {state.queue.slice(0, 40).map((t) => (
              <li key={t.id} className="flex items-center gap-2 rounded-xl bg-card px-3 py-1.5 text-sm">
                <span className="min-w-0 flex-1 truncate">{t.title}</span>
                <select
                  aria-label={`Dia para ${t.title}`}
                  className="shrink-0 rounded-full border bg-card px-2 py-0.5 text-xs"
                  value=""
                  onChange={(e) => e.target.value && move(t.id, e.target.value)}
                >
                  <option value="">dia…</option>
                  {state.days
                    .filter((d) => d.date >= today)
                    .map((d) => (
                      <option key={d.date} value={d.date}>
                        {WEEKDAY_SHORT[isoWeekday(d.date)]} {formatShortDate(d.date)}
                      </option>
                    ))}
                </select>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
