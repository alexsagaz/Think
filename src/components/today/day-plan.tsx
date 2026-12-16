"use client";

import {
  ArrowRight,
  Check,
  Clock,
  ListPlus,
  Play,
  Plus,
  Undo2,
  X,
} from "lucide-react";
import Link from "next/link";
import { startTransition, useMemo, useOptimistic, useState } from "react";
import { toast } from "sonner";
import { setTaskStatusAction } from "@/app/(app)/task-actions";
import {
  planTaskAction,
  quickPlanAction,
  setDayCapacityAction,
} from "@/app/(app)/today-actions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { formatMinutes, formatShortDate, WEEKDAY_SHORT } from "@/lib/labels";
import {
  CAPACITY_LABEL,
  CAPACITY_LEVELS,
  capacityMinutes,
  planLoad,
  type CapacityLevel,
  type CapacitySettings,
} from "@/lib/scheduler/flex";
import { addDays, isoWeekday } from "@/lib/scheduler/time";
import { cn } from "@/lib/utils";

export interface PlanTaskView {
  id: string;
  title: string;
  estimatedMin: number | null;
  doneMin: number;
  plannedTime: string | null;
  plannedFor: string | null;
  done: boolean;
  projectName: string | null;
  deadline: string | null;
  priority: number;
  /** Aguardando ou bloqueada (decisão 83): fica fora da capacidade e mostra o porquê. */
  paused?: string | null;
  /** "2/5 etapas", quando há etapas. */
  stepsText?: string;
}

interface State {
  level: CapacityLevel;
  planned: PlanTaskView[];
  queue: PlanTaskView[];
  overdue: PlanTaskView[];
}

type Patch =
  | { type: "level"; level: CapacityLevel }
  | { type: "done"; id: string; done: boolean }
  | { type: "toQueue"; id: string }
  | { type: "toPlan"; id: string }
  | { type: "drop"; id: string }
  | { type: "time"; id: string; time: string | null }
  | { type: "add"; task: PlanTaskView };

function reduce(s: State, p: Patch): State {
  const all = [...s.planned, ...s.queue, ...s.overdue];
  const find = (id: string) => all.find((t) => t.id === id);
  const without = (id: string) => ({
    planned: s.planned.filter((t) => t.id !== id),
    queue: s.queue.filter((t) => t.id !== id),
    overdue: s.overdue.filter((t) => t.id !== id),
  });
  switch (p.type) {
    case "level":
      return { ...s, level: p.level };
    case "done":
      return {
        ...s,
        planned: s.planned.map((t) =>
          t.id === p.id ? { ...t, done: p.done } : t,
        ),
      };
    case "time":
      return {
        ...s,
        planned: s.planned.map((t) =>
          t.id === p.id ? { ...t, plannedTime: p.time } : t,
        ),
      };
    case "toQueue": {
      const t = find(p.id);
      const rest = without(p.id);
      return t
        ? {
            ...s,
            ...rest,
            queue: [
              { ...t, plannedFor: null, plannedTime: null },
              ...rest.queue,
            ],
          }
        : s;
    }
    case "toPlan": {
      const t = find(p.id);
      const rest = without(p.id);
      return t
        ? { ...s, ...rest, planned: [...rest.planned, { ...t, done: false }] }
        : s;
    }
    case "drop":
      return { ...s, ...without(p.id) };
    case "add":
      return { ...s, planned: [...s.planned, p.task] };
  }
}

function sortPlanned(list: PlanTaskView[]) {
  // Feitas no fim; com horário antes, por horário; o resto na ordem do plano.
  return [...list].sort(
    (a, b) =>
      Number(a.done) - Number(b.done) ||
      (a.plannedTime ?? "99").localeCompare(b.plannedTime ?? "99"),
  );
}

const LEVEL_STYLE: Record<CapacityLevel, string> = {
  folga: "bg-algodao",
  leve: "bg-broto",
  normal: "bg-amarelo",
  cheio: "bg-laranja",
};

/** Plano do dia por capacidade (decisão 70). Tudo responde na hora (decisão 53). */
export function DayPlan({
  date,
  today,
  level: serverLevel,
  settings,
  planned,
  queue,
  overdue,
}: {
  date: string;
  today: string;
  level: CapacityLevel;
  settings: CapacitySettings;
  planned: PlanTaskView[];
  queue: PlanTaskView[];
  overdue: PlanTaskView[];
}) {
  const [state, apply] = useOptimistic<State, Patch>(
    { level: serverLevel, planned, queue, overdue },
    reduce,
  );
  const [picking, setPicking] = useState(false);
  const [title, setTitle] = useState("");
  const [estimate, setEstimate] = useState("");
  const [timeFor, setTimeFor] = useState<string | null>(null);

  const run = (
    patch: Patch,
    action: () => Promise<{ ok: boolean; error?: string; message?: string }>,
    success?: string,
  ) =>
    startTransition(async () => {
      apply(patch);
      const r = await action();
      if (!r.ok)
        toast.error(
          r.error ??
            "Não foi possível salvar. A tela voltou ao estado anterior.",
        );
      else if (success !== undefined) toast.success(r.message ?? success);
    });

  const load = planLoad(state.planned, state.level, settings);
  const list = sortPlanned(state.planned);
  const doneCount = state.planned.filter((t) => t.done).length;
  const tomorrow = addDays(today, 1);

  const addQuick = () => {
    const t = title.trim();
    if (!t) return;
    const est = estimate ? Number(estimate) : null;
    const temp: PlanTaskView = {
      id: `tmp-${Date.now()}`,
      title: t,
      estimatedMin: est,
      doneMin: 0,
      plannedTime: null,
      plannedFor: date,
      done: false,
      projectName: null,
      deadline: null,
      priority: 3,
    };
    setTitle("");
    setEstimate("");
    run({ type: "add", task: temp }, () =>
      quickPlanAction({ title: t, date, estimatedMin: est }),
    );
  };

  return (
    <section
      aria-labelledby="plano"
      className="grid grid-cols-[minmax(0,1fr)] gap-4 rounded-3xl bg-card p-4 ring-1 ring-rule sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="plano" className="text-xl">
          Plano do dia
        </h2>
        <div
          className="flex rounded-full bg-soft p-1"
          role="radiogroup"
          aria-label="Capacidade do dia"
        >
          {CAPACITY_LEVELS.map((l) => (
            <button
              key={l}
              type="button"
              role="radio"
              aria-checked={state.level === l}
              onClick={() =>
                state.level !== l &&
                run({ type: "level", level: l }, () =>
                  setDayCapacityAction({ date, level: l }),
                )
              }
              className={cn(
                "rounded-full px-3 py-1 text-sm font-semibold transition-colors",
                state.level === l
                  ? cn(LEVEL_STYLE[l], "text-oliva-profundo shadow-sm")
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {CAPACITY_LABEL[l]}
            </button>
          ))}
        </div>
      </div>

      <LoadBar
        plannedMin={load.plannedMin}
        capacityMin={load.capacityMin}
        level={state.level}
      />
      <p className="-mt-2 text-sm text-muted-foreground">
        {state.level === "folga"
          ? load.plannedMin > 0
            ? "Dia de folga com tarefas no plano. Tudo bem tirar algumas."
            : "Dia de folga: nada planejado, e está ótimo assim."
          : load.over
            ? `Passou ${formatMinutes(-load.remainingMin)} do que você quer para hoje. Vale tirar algo ou mudar para um dia mais cheio.`
            : load.plannedMin === 0
              ? `Cabem até ${formatMinutes(load.capacityMin)} hoje. Puxe da fila ou escreva abaixo.`
              : `Cabe mais ${formatMinutes(load.remainingMin)}.`}
        {load.unestimated > 0 &&
          ` ${load.unestimated} sem estimativa (contei 30 min cada).`}
      </p>

      {list.length > 0 ? (
        <ul className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
          {list.map((t) => (
            <li
              key={t.id}
              className={cn(
                "flex items-center gap-2 rounded-2xl px-2 py-2 sm:px-3",
                t.done ? "bg-transparent text-muted-foreground" : "bg-soft",
              )}
            >
              <button
                type="button"
                aria-label={
                  t.done ? `Desfazer: ${t.title}` : `Concluir: ${t.title}`
                }
                disabled={t.id.startsWith("tmp-")}
                onClick={() =>
                  run(
                    { type: "done", id: t.id, done: !t.done },
                    () =>
                      setTaskStatusAction({
                        taskId: t.id,
                        status: t.done ? "na_fila" : "concluida",
                      }),
                    t.done ? undefined : "Feito!",
                  )
                }
                className={cn(
                  "grid size-7 shrink-0 place-items-center rounded-full border-2 transition-colors",
                  t.done
                    ? "animate-[bloom_.35s_ease-out] border-oliva bg-broto"
                    : "border-oliva/60 hover:bg-broto/40",
                )}
              >
                {t.done && <Check className="size-4" aria-hidden />}
              </button>
              <div className="min-w-0 flex-1">
                <div
                  className={cn(
                    "line-clamp-2 text-[15px] leading-snug font-semibold break-words sm:truncate",
                    t.done && "line-through",
                  )}
                >
                  {t.title}
                </div>
                <div className="flex flex-wrap gap-x-2 text-xs text-muted-foreground">
                  {t.plannedTime && (
                    <span className="font-semibold text-oliva-profundo">
                      {t.plannedTime}
                    </span>
                  )}
                  {t.estimatedMin != null && (
                    <span>
                      {formatMinutes(Math.max(t.estimatedMin - t.doneMin, 0))}
                    </span>
                  )}
                  {t.projectName && <span>{t.projectName}</span>}
                  {t.deadline && (
                    <span>prazo {formatShortDate(t.deadline)}</span>
                  )}
                  {t.stepsText && <span className="tabular-nums">{t.stepsText}</span>}
                  {t.paused && !t.done && <span className="italic">{t.paused} · fora da conta</span>}
                </div>
              </div>
              {!t.done && !t.id.startsWith("tmp-") && (
                <div className="flex shrink-0 items-center gap-0.5">
                  {timeFor === t.id ? (
                    <Input
                      type="time"
                      step={300}
                      autoFocus
                      className="h-8 w-28"
                      defaultValue={t.plannedTime ?? ""}
                      aria-label="Horário (opcional)"
                      onBlur={(e) => {
                        setTimeFor(null);
                        const v = e.target.value || null;
                        if (v !== t.plannedTime)
                          run({ type: "time", id: t.id, time: v }, () =>
                            planTaskAction({ taskId: t.id, date, time: v }),
                          );
                      }}
                      onKeyDown={(e) =>
                        e.key === "Enter" &&
                        (e.target as HTMLInputElement).blur()
                      }
                    />
                  ) : (
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label={`Horário de ${t.title}`}
                      onClick={() => setTimeFor(t.id)}
                    >
                      <Clock />
                    </Button>
                  )}
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    asChild
                    aria-label={`Focar em ${t.title}`}
                  >
                    <Link href={`/execucao?tarefa=${t.id}`}>
                      <Play />
                    </Link>
                  </Button>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label={`Tirar do plano: ${t.title}`}
                    onClick={() =>
                      run({ type: "toQueue", id: t.id }, () =>
                        planTaskAction({ taskId: t.id, date: null }),
                      )
                    }
                  >
                    <X />
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-2xl bg-soft px-4 py-5 text-center text-sm text-muted-foreground">
          Nada no plano ainda.
        </p>
      )}
      {doneCount > 0 && (
        <p className="text-xs text-muted-foreground">
          {doneCount} {doneCount === 1 ? "feita" : "feitas"} hoje. Parcial
          também é avanço.
        </p>
      )}

      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          addQuick();
        }}
      >
        <Input
          className="min-w-40 flex-1"
          value={title}
          maxLength={200}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Tarefa nova para hoje…"
          aria-label="Tarefa nova para o plano"
        />
        <Input
          className="w-24"
          inputMode="numeric"
          value={estimate}
          onChange={(e) =>
            setEstimate(e.target.value.replace(/\D/g, "").slice(0, 4))
          }
          placeholder="min"
          aria-label="Minutos estimados (opcional)"
        />
        <Button type="submit" disabled={!title.trim()}>
          <Plus /> Pôr no plano
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => setPicking(true)}
        >
          <ListPlus /> Puxar da fila ({state.queue.length})
        </Button>
      </form>

      {state.overdue.length > 0 && (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-2 rounded-2xl bg-algodao/60 p-3">
          <h3 className="text-base font-bold">Para decidir</h3>
          <p className="-mt-1 text-xs text-muted-foreground">
            Ficaram de outro dia. Nada volta sozinho: escolha o destino.
          </p>
          <ul className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
            {state.overdue.map((t) => (
              <li
                key={t.id}
                className="flex flex-wrap items-center gap-2 rounded-xl bg-card/80 px-3 py-2"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold">
                    {t.title}
                  </div>
                  {t.plannedFor && (
                    <div className="text-xs text-muted-foreground">
                      era para {WEEKDAY_SHORT[isoWeekday(t.plannedFor)]}{" "}
                      {formatShortDate(t.plannedFor)}
                    </div>
                  )}
                </div>
                <div className="flex flex-wrap gap-1">
                  <Button
                    size="xs"
                    variant="secondary"
                    onClick={() =>
                      run({ type: "toPlan", id: t.id }, () =>
                        planTaskAction({ taskId: t.id, date: today }),
                      )
                    }
                  >
                    Hoje
                  </Button>
                  <Button
                    size="xs"
                    variant="outline"
                    onClick={() =>
                      run(
                        { type: "drop", id: t.id },
                        () => planTaskAction({ taskId: t.id, date: tomorrow }),
                        "",
                      )
                    }
                  >
                    Amanhã
                  </Button>
                  <Button
                    size="xs"
                    variant="outline"
                    onClick={() =>
                      run({ type: "toQueue", id: t.id }, () =>
                        planTaskAction({ taskId: t.id, date: null }),
                      )
                    }
                  >
                    <Undo2 /> Fila
                  </Button>
                  <Button
                    size="xs"
                    variant="outline"
                    onClick={() =>
                      run(
                        { type: "drop", id: t.id },
                        () =>
                          setTaskStatusAction({
                            taskId: t.id,
                            status: "concluida",
                          }),
                        "Registrado como feito.",
                      )
                    }
                  >
                    <Check /> Fiz
                  </Button>
                  <Button
                    size="xs"
                    variant="ghost"
                    onClick={() =>
                      run(
                        { type: "drop", id: t.id },
                        () =>
                          setTaskStatusAction({
                            taskId: t.id,
                            status: "cancelada",
                          }),
                        "Cancelada.",
                      )
                    }
                  >
                    Cancelar
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      <QueuePicker
        open={picking}
        onOpenChange={setPicking}
        queue={state.queue}
        remainingMin={load.remainingMin}
        capacityMin={capacityMinutes(state.level, settings)}
        onPick={(id) =>
          run({ type: "toPlan", id }, () =>
            planTaskAction({ taskId: id, date }),
          )
        }
      />
    </section>
  );
}

function LoadBar({
  plannedMin,
  capacityMin,
  level,
}: {
  plannedMin: number;
  capacityMin: number;
  level: CapacityLevel;
}) {
  const max = Math.max(plannedMin, capacityMin, 1);
  const fill = Math.min(plannedMin, capacityMin) / max;
  const over = Math.max(plannedMin - capacityMin, 0) / max;
  return (
    <div className="grid gap-1">
      <div
        className="relative h-4 overflow-hidden rounded-full bg-soft"
        role="meter"
        aria-label="Carga do dia"
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={plannedMin}
        aria-valuetext={`${formatMinutes(plannedMin)} de ${formatMinutes(capacityMin)}`}
      >
        <div
          className={cn(
            "absolute inset-y-0 left-0 rounded-full",
            LEVEL_STYLE[level],
          )}
          style={{ width: `${fill * 100}%` }}
        />
        {over > 0 && (
          <div
            className="absolute inset-y-0 rounded-r-full bg-[repeating-linear-gradient(45deg,#E0245E_0_6px,#FB78A5_6px_12px)]"
            style={{ left: `${fill * 100}%`, width: `${over * 100}%` }}
          />
        )}
      </div>
      <div className="flex justify-between text-xs font-semibold tabular-nums">
        <span>{formatMinutes(plannedMin)} planejado</span>
        <span>
          {capacityMin > 0
            ? `capacidade ${formatMinutes(capacityMin)}`
            : "folga"}
        </span>
      </div>
    </div>
  );
}

function QueuePicker({
  open,
  onOpenChange,
  queue,
  remainingMin,
  capacityMin,
  onPick,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  queue: PlanTaskView[];
  remainingMin: number;
  capacityMin: number;
  onPick: (id: string) => void;
}) {
  const [filter, setFilter] = useState("");
  const shown = useMemo(() => {
    const f = filter.trim().toLocaleLowerCase("pt-BR");
    return queue.filter(
      (t) =>
        !f ||
        t.title.toLocaleLowerCase("pt-BR").includes(f) ||
        (t.projectName ?? "").toLocaleLowerCase("pt-BR").includes(f),
    );
  }, [queue, filter]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Puxar da fila</DialogTitle>
          <DialogDescription>
            {capacityMin === 0
              ? "Hoje está como folga."
              : remainingMin > 0
                ? `Cabe mais ${formatMinutes(remainingMin)} hoje.`
                : "O plano já passou da capacidade."}{" "}
            Ordem: prazo e prioridade.
          </DialogDescription>
        </DialogHeader>
        <Input
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Filtrar…"
          aria-label="Filtrar a fila"
        />
        {shown.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            {queue.length === 0
              ? "A fila está vazia. Capture algo com N ou o botão +."
              : "Nada com esse filtro."}
          </p>
        ) : (
          <ul className="grid gap-1">
            {shown.map((t) => {
              const rest =
                t.estimatedMin != null
                  ? Math.max(t.estimatedMin - t.doneMin, 0)
                  : null;
              const fits = rest != null && rest <= remainingMin;
              return (
                <li key={t.id}>
                  <button
                    type="button"
                    onClick={() => onPick(t.id)}
                    className="flex w-full items-center gap-3 rounded-2xl px-3 py-2 text-left hover:bg-soft"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold">
                        {t.title}
                      </div>
                      <div className="flex flex-wrap gap-x-2 text-xs text-muted-foreground">
                        {rest != null ? (
                          <span
                            className={cn(fits && "font-semibold text-oliva")}
                          >
                            {formatMinutes(rest)}
                            {fits ? " · cabe" : ""}
                          </span>
                        ) : (
                          <span>sem estimativa</span>
                        )}
                        {t.projectName && <span>{t.projectName}</span>}
                        {t.deadline && (
                          <span>prazo {formatShortDate(t.deadline)}</span>
                        )}
                        {t.plannedFor && (
                          <span>
                            planejada p/ {formatShortDate(t.plannedFor)}
                          </span>
                        )}
                      </div>
                    </div>
                    <ArrowRight className="size-4 shrink-0" aria-hidden />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
