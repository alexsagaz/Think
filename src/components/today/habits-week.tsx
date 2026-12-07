"use client";

import { Check } from "lucide-react";
import Link from "next/link";
import { startTransition, useOptimistic } from "react";
import { toast } from "sonner";
import { toggleHabitAction } from "@/app/(app)/today-actions";
import { WEEKDAY_SHORT } from "@/lib/labels";
import { isoWeekday } from "@/lib/scheduler/time";
import { cn } from "@/lib/utils";

export interface HabitWeekView {
  id: string;
  title: string;
  target: number;
  checked: string[];
  /** Horário de costume "HH:MM" (decisão 78). */
  time: string | null;
}

type Patch = { id: string; date: string; done: boolean };

function reduce(list: HabitWeekView[], p: Patch): HabitWeekView[] {
  return list.map((h) =>
    h.id !== p.id
      ? h
      : {
          ...h,
          checked: p.done
            ? [...new Set([...h.checked, p.date])]
            : h.checked.filter((d) => d !== p.date),
        },
  );
}

/** Hábitos como metas da semana (decisão 70). Marca qualquer dia até hoje. */
export function HabitsWeek({
  habits,
  week,
  today,
}: {
  habits: HabitWeekView[];
  week: string[];
  today: string;
}) {
  const [shown, apply] = useOptimistic(habits, reduce);
  const toggle = (p: Patch) =>
    startTransition(async () => {
      apply(p);
      const r = await toggleHabitAction({
        habitId: p.id,
        date: p.date,
        done: p.done,
      });
      if (!r.ok)
        toast.error(
          r.error ??
            "Não foi possível salvar. A tela voltou ao estado anterior.",
        );
    });

  return (
    <section
      aria-labelledby="habitos"
      className="grid grid-cols-[minmax(0,1fr)] gap-3 rounded-3xl bg-algodao p-4 sm:p-5"
    >
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="habitos" className="text-xl">
          Hábitos da semana
        </h2>
        <Link
          href="/rotinas#habitos"
          className="text-xs font-semibold underline underline-offset-4"
        >
          Ajustar
        </Link>
      </div>
      {shown.length === 0 ? (
        <p className="text-sm">Nenhum hábito ativo. Crie em Rotinas.</p>
      ) : (
        <ul className="grid grid-cols-[minmax(0,1fr)] gap-3">
          {shown.map((h) => {
            const done = week.filter((d) => h.checked.includes(d)).length;
            const missing = Math.max(h.target - done, 0);
            const daysLeft = week.filter(
              (d) => d >= today && !h.checked.includes(d),
            ).length;
            const todayDone = h.checked.includes(today);
            return (
              <li
                key={h.id}
                className="grid gap-1.5 rounded-2xl bg-card/70 p-3"
              >
                <div className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate font-semibold">
                    {h.title}
                  </span>
                  {h.time && (
                    <span className="shrink-0 rounded-full bg-white/80 px-2 py-0.5 text-xs font-bold tabular-nums">
                      {h.time}
                    </span>
                  )}
                  <span className="shrink-0 text-sm font-bold tabular-nums">
                    {done}/{h.target}
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  {week.map((d) => {
                    const on = h.checked.includes(d);
                    const future = d > today;
                    return (
                      <button
                        key={d}
                        type="button"
                        disabled={future}
                        aria-pressed={on}
                        aria-label={`${h.title}, ${WEEKDAY_SHORT[isoWeekday(d)]}${d === today ? " (hoje)" : ""}`}
                        onClick={() => toggle({ id: h.id, date: d, done: !on })}
                        className={cn(
                          "grid h-9 min-w-0 flex-1 place-items-center rounded-xl text-[11px] font-bold transition-colors",
                          on
                            ? "bg-chiclete text-oliva-profundo"
                            : future
                              ? "bg-white/40 text-muted-foreground"
                              : "bg-white/80 hover:bg-white",
                          d === today && "ring-2 ring-oliva-profundo",
                        )}
                      >
                        {on ? (
                          <Check className="size-4" aria-hidden />
                        ) : (
                          WEEKDAY_SHORT[isoWeekday(d)].slice(0, 3)
                        )}
                      </button>
                    );
                  })}
                </div>
                <p className="text-xs">
                  {missing === 0
                    ? "Meta da semana cumprida."
                    : missing >= daysLeft && daysLeft > 0
                      ? `Faltam ${missing}: precisa de todos os dias que restam.`
                      : daysLeft === 0
                        ? `Ficou em ${done} esta semana. Tudo bem: a semana que vem recomeça.`
                        : `Faltam ${missing} em ${daysLeft} ${daysLeft === 1 ? "dia" : "dias"}.${todayDone ? "" : " Hoje conta."}`}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
