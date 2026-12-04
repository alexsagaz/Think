import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { AREA_CLASSES } from "@/components/calendar/block-style";
import { Button } from "@/components/ui/button";
import { getAppContext } from "@/lib/app-context";
import { loadOccurrences } from "@/lib/db/day";
import { listHabits, loadHabitChecks, loadPlannedTasks } from "@/lib/db/flex";
import { loadRecurring, loadRoutine } from "@/lib/db/routine";
import { formatShortDate, WEEKDAY_SHORT } from "@/lib/labels";
import { timed } from "@/lib/perf/timing";
import { addDays, isoWeekday, isValidIsoDate, nowInTimezone, weekDates } from "@/lib/scheduler/time";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Comprometimento" };

const OCC_LABEL: Record<string, string> = {
  pendente: "sem horário",
  agendada: "planejada",
  concluida: "feita",
  parcial: "parcial",
  adiada: "adiada",
  cancelada: "cancelada",
  nao_iniciada: "não fiz",
};

const CHIP: Record<string, string> = {
  concluida: "border border-tema-hobby/50 text-tema-hobby",
  concluido: "border border-tema-hobby/50 text-tema-hobby",
  parcial: "border border-tema-estudos/50 text-tema-estudos",
};

export default async function ComprometimentoPage({ searchParams }: { searchParams: Promise<{ semana?: string }> }) {
  const ctx = await getAppContext();
  if (ctx.status !== "ok") return null;
  const sp = await searchParams;
  const today = nowInTimezone(ctx.timezone).date;
  const week = weekDates(sp.semana && isValidIsoDate(sp.semana) ? sp.semana : today);
  const [routine, plan, activities, occurrences, habits, checks] = await timed("comprometimento", () =>
    Promise.all([
      loadRoutine(ctx.db),
      loadPlannedTasks(ctx.db, week[0]!, week[6]!),
      loadRecurring(ctx.db),
      loadOccurrences(ctx.db, addDays(week[0]!, -21), week[6]!),
      listHabits(ctx.db),
      loadHabitChecks(ctx.db, week[0]!, week[6]!),
    ]),
  );

  // Planejado × feito pelo plano do dia (decisão 70).
  const tracked = plan.planned;
  const done = tracked.filter((t) => t.status === "concluida");
  const open = tracked.filter((t) => t.status !== "concluida");
  const summary = [
    { label: "Feitas", value: done.length },
    { label: "Ficaram para trás", value: open.filter((t) => (t.plannedFor ?? "") < today).length },
    { label: "Ainda por vir", value: open.filter((t) => (t.plannedFor ?? "") >= today).length },
    { label: "Feitas fora do dia", value: done.filter((t) => t.completedAt && t.plannedFor && t.completedAt.slice(0, 10) > t.plannedFor).length },
  ];
  const byTheme = (routine.areas ?? [])
    .filter((a) => !a.hiddenInStats)
    .map((a) => {
      const list = tracked.filter((t) => t.areaId === a.id);
      return { area: a, total: list.length, feito: list.filter((t) => t.status === "concluida").length, parcial: list.filter((t) => t.status !== "concluida" && t.doneMin > 0).length };
    })
    .filter((r) => r.total > 0);

  const habitRows = habits
    .filter((h) => h.active)
    .map((h) => ({ title: h.title, target: h.targetPerWeek, checked: checks.get(h.id) ?? new Set<string>() }));

  return (
    <div className="mx-auto grid max-w-4xl grid-cols-[minmax(0,1fr)] gap-6">
      <div className="flex flex-wrap items-center gap-3">
        <div>
          <h1 className="text-3xl">Comprometimento</h1>
          <p className="text-sm text-muted-foreground">
            Semana de {formatShortDate(week[0]!)} a {formatShortDate(week[6]!)} · parcial conta como avanço, cancelar não conta como falha.
          </p>
        </div>
        <div className="ml-auto flex items-center gap-1">
          <Button asChild variant="outline" size="icon-sm" aria-label="Semana anterior">
            <Link href={`/comprometimento?semana=${addDays(week[0]!, -7)}`}><ChevronLeft /></Link>
          </Button>
          <Button asChild variant="outline" size="sm"><Link href="/comprometimento">Esta semana</Link></Button>
          <Button asChild variant="outline" size="icon-sm" aria-label="Próxima semana">
            <Link href={`/comprometimento?semana=${addDays(week[0]!, 7)}`}><ChevronRight /></Link>
          </Button>
        </div>
      </div>

      <section aria-labelledby="planejado" className="grid grid-cols-[minmax(0,1fr)] gap-2">
        <h2 id="planejado" className="font-medium">Planejado × feito</h2>
        {tracked.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nada planejado nesta semana ainda. Planeje no Hoje ou em Planejar.</p>
        ) : (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {summary.map((s) => (
              <div key={s.label} className="rounded-lg border bg-card px-3 py-2">
                <div className="text-2xl font-semibold tabular-nums">{s.value}</div>
                <div className="text-xs text-muted-foreground">{s.label}</div>
              </div>
            ))}
          </div>
        )}
        {byTheme.length > 0 && (
          <ul className="divide-y rounded-lg border bg-card text-sm">
            {byTheme.map((r) => (
              <li key={r.area.id} className="flex items-center gap-3 px-3 py-1.5">
                <span className={cn("size-2.5 rounded-full", AREA_CLASSES[r.area.color].dot)} aria-hidden />
                <span className="flex-1">{r.area.name}</span>
                <span className="tabular-nums text-muted-foreground">
                  {r.feito} feito{r.feito === 1 ? "" : "s"}
                  {r.parcial ? ` · ${r.parcial} parcial` : ""} de {r.total}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="habitos" className="grid grid-cols-[minmax(0,1fr)] gap-2">
        <h2 id="habitos" className="font-medium">Hábitos</h2>
        {habitRows.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhum hábito ativo. Crie em Rotina.</p>
        ) : (
          <div className="overflow-x-auto rounded-2xl bg-card ring-1 ring-rule">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-xs text-muted-foreground">
                  <th className="px-3 py-1.5 text-left font-medium">Hábito</th>
                  {week.map((d) => (
                    <th key={d} className="px-1 py-1.5 font-medium">{WEEKDAY_SHORT[isoWeekday(d)]}</th>
                  ))}
                  <th className="px-3 py-1.5 text-right font-medium">Meta</th>
                </tr>
              </thead>
              <tbody>
                {habitRows.map((r) => {
                  const n = week.filter((d) => r.checked.has(d)).length;
                  return (
                    <tr key={r.title} className="border-b last:border-0">
                      <td className="px-3 py-1.5 whitespace-nowrap">{r.title}</td>
                      {week.map((d) => (
                        <td key={d} className="px-1 py-1.5 text-center">
                          {r.checked.has(d) ? <span className="inline-grid size-5 place-items-center rounded-full bg-chiclete text-xs" title="Feito">✓</span> : <span className="text-muted-foreground/40">·</span>}
                        </td>
                      ))}
                      <td className={cn("px-3 py-1.5 text-right tabular-nums", n >= r.target && "font-bold")}>
                        {n}/{r.target}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-labelledby="recorrencias" className="grid grid-cols-[minmax(0,1fr)] gap-2">
        <h2 id="recorrencias" className="font-medium">Histórico das tarefas de casa (últimas 4 semanas)</h2>
        <ul className="divide-y rounded-lg border bg-card text-sm">
          {activities.map((a) => {
            const occ = occurrences.filter((o) => o.activityId === a.id).sort((x, y) => x.plannedDate.localeCompare(y.plannedDate));
            return (
              <li key={a.id} className="flex flex-wrap items-center gap-2 px-3 py-1.5">
                <span className="min-w-40 flex-1">{a.title}</span>
                {occ.length === 0 ? (
                  <span className="text-xs text-muted-foreground">sem ocorrências ainda</span>
                ) : (
                  occ.map((o) => (
                    <span key={o.id} className={cn("rounded px-1.5 py-0.5 text-xs", CHIP[o.status] ?? "bg-muted text-muted-foreground")} title={OCC_LABEL[o.status]}>
                      {formatShortDate(o.plannedDate)} · {OCC_LABEL[o.status]}
                    </span>
                  ))
                )}
              </li>
            );
          })}
        </ul>
      </section>

          </div>
  );
}
