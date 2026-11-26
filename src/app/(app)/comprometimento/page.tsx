import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { AREA_CLASSES } from "@/components/calendar/block-style";
import { Button } from "@/components/ui/button";
import { getAppContext } from "@/lib/app-context";
import { loadItems, loadOccurrences } from "@/lib/db/day";
import { loadRecurring, loadRoutine } from "@/lib/db/routine";
import { listTasks } from "@/lib/db/tasks";
import { formatShortDate, ITEM_STATUS_LABEL, WEEKDAY_SHORT } from "@/lib/labels";
import { effectiveWeekdays } from "@/lib/scheduler/routine";
import { addDays, isoWeekday, isValidIsoDate, nowInTimezone, weekDates } from "@/lib/scheduler/time";
import type { ItemStatus } from "@/lib/scheduler/types";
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
  const [routine, items, activities, occurrences, tasks] = await Promise.all([
    loadRoutine(ctx.db),
    loadItems(ctx.db, week[0]!, week[6]!, ctx.timezone),
    loadRecurring(ctx.db),
    loadOccurrences(ctx.db, addDays(week[0]!, -21), week[6]!),
    listTasks(ctx.db),
  ]);

  const blocks = new Map(routine.blocks.map((b) => [b.id, b]));
  // Planejado × feito: tarefas, casa e blocos produtivos (blocos pessoais não entram).
  const tracked = items.filter(
    (i) => i.source === "tarefa" || i.source === "recorrencia" || (i.source === "rotina" && i.blockId && blocks.get(i.blockId)?.acceptsTasks),
  );
  const count = (s: ItemStatus) => tracked.filter((i) => i.status === s).length;
  const past = tracked.filter((i) => i.date <= today);
  const summary = [
    { label: "Feito", value: count("concluido") },
    { label: "Parcial", value: count("parcial") },
    { label: "Adiado", value: count("adiado") },
    { label: "Não fiz", value: count("nao_iniciado") },
    { label: "Sem registro (até hoje)", value: past.filter((i) => i.status === "planejado").length },
  ];
  // Área de cada item: pela tarefa, pela recorrência ou pelo bloco.
  const taskArea = new Map(tasks.map((t) => [t.id, t.areaId]));
  const occArea = new Map(occurrences.map((o) => [o.id, activities.find((a) => a.id === o.activityId)?.areaId ?? null]));
  const areaOfItem = (i: (typeof tracked)[number]) =>
    (i.taskId ? taskArea.get(i.taskId) : null) ?? (i.occurrenceId ? occArea.get(i.occurrenceId) : null) ?? (i.blockId ? blocks.get(i.blockId)?.areaId : null) ?? null;
  const byTheme = (routine.areas ?? [])
    .filter((a) => !a.hiddenInStats)
    .map((a) => {
      const list = tracked.filter((i) => areaOfItem(i) === a.id && i.status !== "cancelado");
      return { area: a, total: list.length, feito: list.filter((i) => i.status === "concluido").length, parcial: list.filter((i) => i.status === "parcial").length };
    })
    .filter((r) => r.total > 0);

  // Hábitos agrupados pelo nome (o mesmo hábito pode existir em perfis diferentes).
  const habits = routine.blocks.filter((b) => b.isHabit && b.active);
  const habitTitles = [...new Set(habits.map((b) => b.title))];
  const habitRows = habitTitles.map((title) => {
    const group = habits.filter((b) => b.title === title);
    return {
      title,
      cells: week.map((date) => {
        const b = group.find((x) => {
          const profile = routine.profiles.find((p) => p.id === x.profileId);
          return profile ? effectiveWeekdays(x, profile).includes(isoWeekday(date)) : false;
        });
        if (!b) return { date, applies: false, status: null as ItemStatus | null };
        const inst = items.find((i) => i.source === "rotina" && i.blockId === b.id && i.date === date);
        return { date, applies: true, status: inst?.status ?? null };
      }),
    };
  });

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
          <p className="text-sm text-muted-foreground">Nada planejado nesta semana ainda.</p>
        ) : (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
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
          <p className="text-sm text-muted-foreground">Nenhum bloco marcado como hábito. Marque em Rotinas.</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border bg-card">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-xs text-muted-foreground">
                  <th className="px-3 py-1.5 text-left font-medium">Hábito</th>
                  {week.map((d) => (
                    <th key={d} className="px-1 py-1.5 font-medium">{WEEKDAY_SHORT[isoWeekday(d)]}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {habitRows.map((r) => (
                  <tr key={r.title} className="border-b last:border-0">
                    <td className="px-3 py-1.5 whitespace-nowrap">{r.title}</td>
                    {r.cells.map((c) => (
                      <td key={c.date} className="px-1 py-1.5 text-center">
                        {!c.applies ? (
                          <span className="text-muted-foreground/40">·</span>
                        ) : c.status === "concluido" ? (
                          <span className="inline-block rounded px-1.5 text-tema-hobby" title="Feito">✓</span>
                        ) : c.status === "parcial" ? (
                          <span className="inline-block rounded px-1.5 text-tema-estudos" title="Parcial">◐</span>
                        ) : (
                          <span className="inline-block size-4 rounded border border-dashed align-middle" title={c.status ? ITEM_STATUS_LABEL[c.status] : "Sem registro"} />
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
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

      <p className="text-xs text-muted-foreground">Indicadores completos (estimado × real, prazos, aderência por horário) chegam na etapa 2C.</p>
    </div>
  );
}
