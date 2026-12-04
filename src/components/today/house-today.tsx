"use client";

import { Check, SkipForward } from "lucide-react";
import { startTransition, useOptimistic } from "react";
import { toast } from "sonner";
import { markHouseAction } from "@/app/(app)/today-actions";
import { Button } from "@/components/ui/button";
import { formatMinutes, WEEKDAY_SHORT } from "@/lib/labels";
import type { HouseDue } from "@/lib/scheduler/flex";
import { isoWeekday } from "@/lib/scheduler/time";
import { cn } from "@/lib/utils";

type Patch = { activityId: string; status: "feita" | "pendente" | "pulada" };

function reduce(list: HouseDue[], p: Patch): HouseDue[] {
  const status = p.status;
  if (status === "pulada") return list.filter((h) => h.activityId !== p.activityId);
  return list.map((h) => (h.activityId === p.activityId ? { ...h, status } : h));
}

/** Casa e plantas: aparecem quando vencem, sem acumular (decisão 70). */
export function HouseToday({ items }: { items: HouseDue[] }) {
  const [shown, apply] = useOptimistic(items, reduce);
  const mark = (h: HouseDue, status: Patch["status"]) =>
    startTransition(async () => {
      apply({ activityId: h.activityId, status });
      const r = await markHouseAction({
        activityId: h.activityId,
        dueDate: h.dueDate,
        status: status === "feita" ? "concluida" : status === "pulada" ? "cancelada" : "pendente",
      });
      if (!r.ok) toast.error(r.error ?? "Não foi possível salvar. A tela voltou ao estado anterior.");
    });
  const pending = shown.filter((h) => h.status === "pendente");
  const total = pending.reduce((s, h) => s + h.durationMin, 0);

  return (
    <section aria-labelledby="casa" className="grid grid-cols-[minmax(0,1fr)] gap-3 rounded-3xl bg-[#E9EDC2] p-4 sm:p-5">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="casa" className="text-xl">
          Casa
        </h2>
        {pending.length > 0 && <span className="text-xs font-semibold">{formatMinutes(total)} no total</span>}
      </div>
      {shown.length === 0 ? (
        <p className="text-sm">Nada de casa vence hoje.</p>
      ) : (
        <ul className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
          {shown.map((h) => {
            const done = h.status === "feita";
            return (
              <li key={h.activityId} className={cn("flex items-center gap-2 rounded-2xl px-2 py-1.5", done ? "opacity-70" : "bg-card/70")}>
                <button
                  type="button"
                  onClick={() => mark(h, done ? "pendente" : "feita")}
                  aria-label={done ? `Desfazer: ${h.title}` : `Feito: ${h.title}`}
                  className={cn(
                    "grid size-7 shrink-0 place-items-center rounded-full border-2 transition-colors",
                    done ? "animate-[bloom_.35s_ease-out] border-oliva bg-broto" : "border-oliva/60 hover:bg-broto/40",
                  )}
                >
                  {done && <Check className="size-4" aria-hidden />}
                </button>
                <div className="min-w-0 flex-1">
                  <div className={cn("truncate text-sm font-semibold", done && "line-through")}>{h.title}</div>
                  <div className="text-xs text-muted-foreground">
                    {formatMinutes(h.durationMin)}
                    {h.overdue && !done && ` · era de ${WEEKDAY_SHORT[isoWeekday(h.dueDate)]}`}
                  </div>
                </div>
                {!done && (
                  <Button size="icon-sm" variant="ghost" aria-label={`Pular desta vez: ${h.title}`} title="Pular desta vez" onClick={() => mark(h, "pulada")}>
                    <SkipForward />
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
