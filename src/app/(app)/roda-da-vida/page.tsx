import type { Metadata } from "next";
import Link from "next/link";
import { ColorDot } from "@/components/areas/color-picker";
import { HistoryTable } from "@/components/life/history-table";
import { WheelChart } from "@/components/life/wheel-chart";
import { Button } from "@/components/ui/button";
import { getAppContext } from "@/lib/app-context";
import { loadActivity, loadScores } from "@/lib/db/life";
import { loadAreas } from "@/lib/db/routine";
import { formatMinutes, formatMonth, formatMonthShort, formatShortDate } from "@/lib/labels";
import { historyRows, statsFrom } from "@/lib/life/load";
import { timed } from "@/lib/perf/timing";
import { activityBetween, lastMonthStarts, NO_AREA, previousWeekStart, wheelAreas } from "@/lib/scheduler/life-wheel";
import { addDays, nowInTimezone } from "@/lib/scheduler/time";

export const metadata: Metadata = { title: "Roda da vida" };

const MONTHS = 6;
const WEEKS = 8;

/** Roda da vida (decisão 81): última avaliação, tempo por área e histórico. Só mostra; não diagnostica. */
export default async function RodaDaVidaPage() {
  const ctx = await getAppContext();
  if (ctx.status !== "ok") return null;
  const today = nowInTimezone(ctx.timezone).date;
  const months = lastMonthStarts(today, MONTHS);
  const lastWeek = previousWeekStart(today);
  const weeks = Array.from({ length: WEEKS }, (_, i) => addDays(lastWeek, -7 * (WEEKS - 1 - i)));
  const from = months[0]! < weeks[0]! ? months[0]! : weeks[0]!;
  const last30 = addDays(today, -29);

  const [areas, monthScores, weekScores, activity] = await timed("roda-da-vida", () =>
    Promise.all([loadAreas(ctx.db), loadScores(ctx.db, "mes", months[0]!, months[MONTHS - 1]!), loadScores(ctx.db, "semana", weeks[0]!, lastWeek), loadActivity(ctx.db, from, today, ctx.timezone)]),
  );
  const axes = wheelAreas(areas).map((a) => ({ id: a.id, name: a.name, color: a.color }));

  // Última avaliação mensal com alguma nota, e a anterior a ela.
  const scored = [...new Set(monthScores.map((s) => s.periodStart))].sort();
  const latest = scored.at(-1) ?? null;
  const before = scored.at(-2) ?? null;
  const scoresOf = (start: string | null) => axes.map((a) => (start ? (monthScores.find((s) => s.areaId === a.id && s.periodStart === start)?.score ?? null) : null));

  const recent = statsFrom(areas, activityBetween(activity, last30, today));
  const total = [...recent.values()].reduce((s, a) => s + a.minutes, 0);
  const timeRows = [...axes.map((a) => ({ id: a.id, name: a.name, color: a.color, minutes: recent.get(a.id)?.minutes ?? 0, tasks: recent.get(a.id)?.tasksDone ?? 0 }))];
  const noArea = recent.get(NO_AREA);
  if (noArea && noArea.minutes + noArea.tasksDone > 0) timeRows.push({ id: NO_AREA, name: "Sem área", color: "#D6D3C4", minutes: noArea.minutes, tasks: noArea.tasksDone });

  return (
    <div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] gap-6">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0">
          <h1 className="text-3xl sm:text-4xl">Roda da vida</h1>
          <p className="text-sm text-muted-foreground">Como cada área está, pela sua nota, e quanto tempo foi para ela. É um retrato, não um diagnóstico.</p>
        </div>
        <div className="ml-auto flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href="/planejamento">Avaliar a semana</Link>
          </Button>
          <Button asChild size="sm">
            <Link href="/planejamento/mes">Avaliar o mês</Link>
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-2">
        <section aria-labelledby="roda" className="grid content-start gap-2 rounded-3xl bg-card p-4 ring-1 ring-rule sm:p-5">
          <h2 id="roda" className="text-xl">
            {latest ? <span className="first-letter:uppercase">Última avaliação: {formatMonth(latest)}</span> : "Ainda sem avaliação do mês"}
          </h2>
          {!latest && <p className="text-sm text-muted-foreground">Dê as notas em Planejar → Mês. A roda aparece aqui e compara com o mês anterior.</p>}
          <WheelChart axes={axes} current={scoresOf(latest)} previous={scoresOf(before)} currentLabel={latest ? formatMonth(latest) : "sem notas"} previousLabel={before ? formatMonth(before) : undefined} />
        </section>

        <section aria-labelledby="tempo" className="grid content-start gap-3 rounded-3xl bg-card p-4 ring-1 ring-rule sm:p-5">
          <div>
            <h2 id="tempo" className="text-xl">
              Tempo nos últimos 30 dias
            </h2>
            <p className="text-sm text-muted-foreground">
              Foco, bloco livre e casa/cuidados concluídos, de {formatShortDate(last30)} até hoje{total > 0 ? ` · ${formatMinutes(total)} no total` : ""}.
            </p>
          </div>
          {total === 0 ? (
            <p className="text-sm text-muted-foreground">Nada registrado ainda. O tempo aparece quando você usa o Foco, o bloco livre ou marca casa e cuidados.</p>
          ) : (
            <ul className="grid gap-2">
              {timeRows.map((r) => {
                const pct = total > 0 ? (r.minutes / total) * 100 : 0;
                return (
                  <li key={r.id} className="grid gap-1">
                    <div className="flex items-center gap-2 text-sm">
                      <ColorDot color={r.color} />
                      <span className="min-w-0 flex-1 truncate font-semibold">{r.name}</span>
                      <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                        {r.minutes > 0 ? formatMinutes(r.minutes) : "0"}
                        {r.tasks > 0 && ` · ${r.tasks} ${r.tasks === 1 ? "tarefa" : "tarefas"}`}
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-soft" aria-hidden>
                      <div className="h-full rounded-full bg-oliva" style={{ width: `${pct}%` }} />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      <section aria-labelledby="hist-mes" className="grid grid-cols-[minmax(0,1fr)] gap-3">
        <h2 id="hist-mes" className="text-xl">
          Mês a mês
        </h2>
        <HistoryTable
          caption="Notas e tempo por área nos últimos meses"
          columns={months.map((m) => ({ key: m, label: formatMonthShort(m) }))}
          rows={historyRows(areas, monthScores, activity, "mes", months)}
        />
      </section>

      <section aria-labelledby="hist-semana" className="grid grid-cols-[minmax(0,1fr)] gap-3">
        <h2 id="hist-semana" className="text-xl">
          Semana a semana
        </h2>
        <HistoryTable
          caption="Notas e tempo por área nas últimas semanas"
          columns={weeks.map((w) => ({ key: w, label: formatShortDate(w) }))}
          rows={historyRows(areas, weekScores, activity, "semana", weeks)}
        />
      </section>
    </div>
  );
}
