import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { HistoryTable } from "@/components/life/history-table";
import { ScoreBoard } from "@/components/life/score-board";
import { PlanTabs } from "@/components/planning/plan-tabs";
import { WeekFocus } from "@/components/planning/week-focus";
import { Button } from "@/components/ui/button";
import { getAppContext } from "@/lib/app-context";
import { areaViewOf, toAreaView } from "@/lib/calendar/views";
import { loadActivity, loadMonthPlan, loadScores } from "@/lib/db/life";
import { loadAreas } from "@/lib/db/routine";
import { listProjects } from "@/lib/db/tasks";
import { formatMonth, formatMonthShort } from "@/lib/labels";
import { buildScoreSection, historyRows, statsFrom } from "@/lib/life/load";
import { shiftMonth } from "@/lib/overview/overview";
import { timed } from "@/lib/perf/timing";
import { activityBetween, lastMonthStarts, periodEnd, previousMonthStart } from "@/lib/scheduler/life-wheel";
import { nowInTimezone } from "@/lib/scheduler/time";

export const metadata: Metadata = { title: "Planejar o mês" };

const HISTORY = 6;

/** Planejar o mês (decisão 81): avaliação do mês passado, foco do mês e comparação mês a mês. */
export default async function PlanejarMesPage({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const ctx = await getAppContext();
  if (ctx.status !== "ok") return null;
  const sp = await searchParams;
  const today = nowInTimezone(ctx.timezone).date;
  const month = sp.mes && /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.mes) ? sp.mes : today.slice(0, 7);
  const planned = `${month}-01`;
  const evaluated = previousMonthStart(planned);
  const months = lastMonthStarts(evaluated, HISTORY);
  const href = (m: string) => `/planejamento/mes?mes=${m}`;

  const [areas, projects, scores, activity, plan] = await timed("planejar-mes", () =>
    Promise.all([
      loadAreas(ctx.db),
      listProjects(ctx.db),
      loadScores(ctx.db, "mes", months[0]!, evaluated),
      loadActivity(ctx.db, months[0]!, periodEnd("mes", evaluated), ctx.timezone),
      loadMonthPlan(ctx.db, planned),
    ]),
  );
  const review = buildScoreSection(areas, scores, statsFrom(areas, activityBetween(activity, evaluated, periodEnd("mes", evaluated))), evaluated, months[HISTORY - 2]!);
  const rows = historyRows(areas, scores, activity, "mes", months);
  const active = areas.filter((a) => !a.archived);

  return (
    <div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] gap-6">
      <PlanTabs active="mes" />
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0">
          <h1 className="text-3xl">Planejar o mês</h1>
          <p className="text-sm text-muted-foreground first-letter:uppercase">{formatMonth(planned)} · olhar o mês que passou e escolher o foco deste.</p>
        </div>
        <div className="ml-auto flex items-center gap-1">
          <Button asChild variant="outline" size="icon-sm" aria-label="Mês anterior">
            <Link href={href(shiftMonth(month, -1))}>
              <ChevronLeft />
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href={href(today.slice(0, 7))}>Este mês</Link>
          </Button>
          <Button asChild variant="outline" size="icon-sm" aria-label="Próximo mês">
            <Link href={href(shiftMonth(month, 1))}>
              <ChevronRight />
            </Link>
          </Button>
        </div>
      </div>

      <section aria-labelledby="avaliacao-mes" className="grid grid-cols-[minmax(0,1fr)] gap-3 rounded-3xl bg-card/60 p-4 ring-1 ring-rule sm:p-5">
        <div>
          <h2 id="avaliacao-mes" className="text-xl first-letter:uppercase">
            Como foi {formatMonth(evaluated)}
          </h2>
          <p className="text-sm text-muted-foreground">Nota de 1 a 10 para cada área, com o tempo e as tarefas do mês ao lado.</p>
        </div>
        <ScoreBoard
          key={evaluated}
          period="mes"
          periodStart={evaluated}
          areas={review.areas}
          noArea={review.noArea}
          currentLabel={formatMonth(evaluated)}
          previousLabel={formatMonth(months[HISTORY - 2]!)}
        />
      </section>

      <section aria-labelledby="foco-mes" className="grid grid-cols-[minmax(0,1fr)] gap-3 rounded-3xl bg-card p-4 ring-1 ring-rule sm:p-5">
        <h2 id="foco-mes" className="text-xl first-letter:uppercase">
          Foco de {formatMonth(planned)}
        </h2>
        <WeekFocus
          key={planned}
          kind="mes"
          weekStart={planned}
          areas={active.map(toAreaView)}
          projects={projects.filter((p) => p.status === "ativo").map((p) => ({ id: p.id, name: p.name, area: areaViewOf(p.areaId, areas) }))}
          initial={{ projectIds: plan?.focusProjectIds ?? [], areaIds: plan?.focusAreaIds ?? [], note: plan?.note ?? "" }}
        />
      </section>

      <section aria-labelledby="mes-a-mes" className="grid grid-cols-[minmax(0,1fr)] gap-3">
        <div>
          <h2 id="mes-a-mes" className="text-xl">
            Mês a mês
          </h2>
          <p className="text-sm text-muted-foreground">Nota de cada mês e, embaixo, o tempo registrado na área. Verde subiu, laranja desceu.</p>
        </div>
        <HistoryTable caption="Notas e tempo por área nos últimos meses" columns={months.map((m) => ({ key: m, label: formatMonthShort(m) }))} rows={rows} />
      </section>
    </div>
  );
}
