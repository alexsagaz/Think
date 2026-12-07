"use client";

import { Check, Clock, SkipForward, X } from "lucide-react";
import { startTransition, useOptimistic, useState } from "react";
import { toast } from "sonner";
import { markHouseAction, setHouseTimeAction } from "@/app/(app)/today-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatMinutes, WEEKDAY_SHORT } from "@/lib/labels";
import type { HouseDue } from "@/lib/scheduler/flex";
import { isoWeekday } from "@/lib/scheduler/time";
import { cn } from "@/lib/utils";

type Patch =
  | { activityId: string; status: "feita" | "pendente" | "pulada" }
  | { activityId: string; time: string | null; timeIsToday: boolean };

function reduce(list: HouseDue[], p: Patch): HouseDue[] {
  if ("time" in p) {
    return list
      .map((h) =>
        h.activityId === p.activityId
          ? { ...h, time: p.time, timeIsToday: p.timeIsToday }
          : h,
      )
      .sort(
        (x, y) =>
          Number(x.status === "feita") - Number(y.status === "feita") ||
          (x.time ?? "99").localeCompare(y.time ?? "99"),
      );
  }
  if (p.status === "pulada")
    return list.filter((h) => h.activityId !== p.activityId);
  return list.map((h) =>
    h.activityId === p.activityId
      ? { ...h, status: p.status as HouseDue["status"] }
      : h,
  );
}

/**
 * Casa e cuidados (decisões 70 e 78): aparecem quando vencem, sem acumular.
 * Tocar no relógio escolhe um horário só para hoje.
 */
export function HouseToday({
  items,
  defaults,
}: {
  items: HouseDue[];
  /** Horário padrão de cada atividade, para "voltar ao padrão". */ defaults: Record<
    string,
    string | null
  >;
}) {
  const [shown, apply] = useOptimistic(items, reduce);
  const [editingTime, setEditingTime] = useState<string | null>(null);

  const mark = (h: HouseDue, status: "feita" | "pendente" | "pulada") =>
    startTransition(async () => {
      apply({ activityId: h.activityId, status });
      const r = await markHouseAction({
        activityId: h.activityId,
        dueDate: h.dueDate,
        status:
          status === "feita"
            ? "concluida"
            : status === "pulada"
              ? "cancelada"
              : "pendente",
      });
      if (!r.ok)
        toast.error(
          r.error ??
            "Não foi possível salvar. A tela voltou ao estado anterior.",
        );
    });

  const setTime = (h: HouseDue, time: string | null) => {
    setEditingTime(null);
    const fallback = defaults[h.activityId] ?? null;
    startTransition(async () => {
      apply({
        activityId: h.activityId,
        time: time ?? fallback,
        timeIsToday: time !== null,
      });
      const r = await setHouseTimeAction({
        activityId: h.activityId,
        dueDate: h.dueDate,
        time,
      });
      if (!r.ok) toast.error(r.error ?? "Não foi possível salvar o horário.");
    });
  };

  const pending = shown.filter((h) => h.status === "pendente");
  const total = pending.reduce((s, h) => s + h.durationMin, 0);

  return (
    <section
      aria-labelledby="casa"
      className="grid grid-cols-[minmax(0,1fr)] gap-3 rounded-3xl bg-[#E9EDC2] p-4 sm:p-5"
    >
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="casa" className="text-xl">
          Casa e cuidados
        </h2>
        {pending.length > 0 && (
          <span className="text-xs font-semibold">
            {formatMinutes(total)} no total
          </span>
        )}
      </div>
      {shown.length === 0 ? (
        <p className="text-sm">Nada de casa ou cuidado para hoje.</p>
      ) : (
        <ul className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
          {shown.map((h) => {
            const done = h.status === "feita";
            const editing = editingTime === h.activityId;
            return (
              <li
                key={h.activityId}
                className={cn(
                  "grid gap-1.5 rounded-2xl px-2 py-1.5",
                  done ? "opacity-70" : "bg-card/70",
                )}
              >
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => mark(h, done ? "pendente" : "feita")}
                    aria-label={
                      done ? `Desfazer: ${h.title}` : `Feito: ${h.title}`
                    }
                    className={cn(
                      "grid size-7 shrink-0 place-items-center rounded-full border-2 transition-colors",
                      done
                        ? "animate-[bloom_.35s_ease-out] border-oliva bg-broto"
                        : "border-oliva/60 hover:bg-broto/40",
                    )}
                  >
                    {done && <Check className="size-4" aria-hidden />}
                  </button>
                  <div className="min-w-0 flex-1">
                    <div
                      className={cn(
                        "truncate text-sm font-semibold",
                        done && "line-through",
                      )}
                    >
                      {h.title}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {h.kind === "cuidado" ? "cuidado" : "casa"} ·{" "}
                      {formatMinutes(h.durationMin)}
                      {h.overdue &&
                        !done &&
                        ` · era de ${WEEKDAY_SHORT[isoWeekday(h.dueDate)]}`}
                    </div>
                  </div>
                  {!done && (
                    <button
                      type="button"
                      onClick={() =>
                        setEditingTime(editing ? null : h.activityId)
                      }
                      aria-expanded={editing}
                      aria-label={
                        h.time
                          ? `Horário de ${h.title}: ${h.time}. Trocar`
                          : `Escolher horário para ${h.title}`
                      }
                      className={cn(
                        "flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-xs font-bold tabular-nums",
                        h.time
                          ? "bg-oliva-profundo text-creme"
                          : "bg-white/70 text-muted-foreground hover:bg-white",
                      )}
                    >
                      <Clock className="size-3.5" aria-hidden />
                      {h.time ?? "horário"}
                    </button>
                  )}
                  {!done && (
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label={`Pular desta vez: ${h.title}`}
                      title="Pular desta vez"
                      onClick={() => mark(h, "pulada")}
                    >
                      <SkipForward />
                    </Button>
                  )}
                </div>
                {editing && !done && (
                  <form
                    className="flex flex-wrap items-center gap-2 pl-9"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const v = String(
                        new FormData(e.currentTarget).get("hora") ?? "",
                      );
                      if (v) setTime(h, v);
                    }}
                  >
                    <Input
                      name="hora"
                      type="time"
                      defaultValue={h.time ?? ""}
                      className="h-8 w-28 bg-white"
                      aria-label={`Horário de hoje para ${h.title}`}
                      autoFocus
                    />
                    <Button type="submit" size="sm">
                      Salvar
                    </Button>
                    {h.timeIsToday && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setTime(h, null)}
                      >
                        <X />{" "}
                        {defaults[h.activityId]
                          ? `Voltar para ${defaults[h.activityId]}`
                          : "Sem horário"}
                      </Button>
                    )}
                  </form>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
