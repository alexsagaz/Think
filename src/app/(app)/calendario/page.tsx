import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { DayStrip, MonthAgenda } from "@/components/calendar/agenda";
import { GoToDate } from "@/components/calendar/go-to-date";
import { CalendarLegend } from "@/components/calendar/legend";
import { TimeGrid } from "@/components/calendar/time-grid";
import { UnplacedList } from "@/components/day/unplaced-list";
import { loadAgenda } from "@/lib/day/agenda-load";
import { buildDayPlans, fetchDayData } from "@/lib/day/load";
import { monthGrid, shiftMonth } from "@/lib/overview/overview";
import { timed } from "@/lib/perf/timing";
import { Button } from "@/components/ui/button";
import { getAppContext } from "@/lib/app-context";
import { toAreaView, toDayColumns, toProfileView } from "@/lib/calendar/views";
import { loadRoutine } from "@/lib/db/routine";
import { formatLongDate, formatMonth, formatShortDate, WEEKDAY_LONG } from "@/lib/labels";
import { projectDay, projectWeek } from "@/lib/scheduler/projection";
import { addDays, isoWeekday, isValidIsoDate, nowInTimezone, weekDates } from "@/lib/scheduler/time";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Calendário" };

type Mode = "dia" | "semana" | "mes";

const MODE_LABEL: Record<Mode, string> = { dia: "Dia", semana: "Semana", mes: "Mês" };

function href(mode: Mode, date: string) {
  return `/calendario?modo=${mode}&data=${date}`;
}

function navFor(mode: Mode, date: string) {
  if (mode === "mes") {
    const m = date.slice(0, 7);
    return { prev: `${shiftMonth(m, -1)}-01`, next: `${shiftMonth(m, 1)}-01`, prevLabel: "Mês anterior", nextLabel: "Próximo mês" };
  }
  const step = mode === "dia" ? 1 : 7;
  return {
    prev: addDays(date, -step),
    next: addDays(date, step),
    prevLabel: mode === "dia" ? "Dia anterior" : "Semana anterior",
    nextLabel: mode === "dia" ? "Próximo dia" : "Próxima semana",
  };
}

export default async function CalendarioPage({
  searchParams,
}: {
  searchParams: Promise<{ modo?: string; data?: string }>;
}) {
  const ctx = await getAppContext();
  if (ctx.status !== "ok") return null;

  const sp = await searchParams;
  const mode: Mode = sp.modo === "dia" ? "dia" : sp.modo === "mes" ? "mes" : "semana";
  const now = nowInTimezone(ctx.timezone);
  const date = sp.data && isValidIsoDate(sp.data) ? sp.data : now.date;

  const week = weekDates(date);
  const nav = navFor(mode, date);
  const title =
    mode === "dia"
      ? `${WEEKDAY_LONG[isoWeekday(date)]}, ${formatLongDate(date)}`
      : mode === "mes"
        ? formatMonth(date)
        : `${formatShortDate(week[0]!)} – ${formatShortDate(week[6]!)} ${week[6]!.slice(0, 4)}`;

  const header = (
    <div className="flex flex-wrap items-center gap-3">
      <div className="min-w-0">
        <h1 className="text-3xl">Calendário</h1>
        <p className="text-sm text-muted-foreground first-letter:uppercase">{title}</p>
      </div>
      <div className="ml-auto flex flex-wrap items-center gap-2">
        <div className="flex rounded-md border p-0.5" role="group" aria-label="Visão">
          {(["dia", "semana", "mes"] as const).map((m) => (
            <Link
              key={m}
              href={href(m, date)}
              aria-current={m === mode ? "page" : undefined}
              className={cn(
                "rounded px-3 py-1 text-sm",
                m === mode ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {MODE_LABEL[m]}
            </Link>
          ))}
        </div>
        <div className="flex items-center gap-1">
          <Button asChild variant="outline" size="icon-sm" aria-label={nav.prevLabel}>
            <Link href={href(mode, nav.prev)}>
              <ChevronLeft />
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href={href(mode, now.date)}>Hoje</Link>
          </Button>
          <Button asChild variant="outline" size="icon-sm" aria-label={nav.nextLabel}>
            <Link href={href(mode, nav.next)}>
              <ChevronRight />
            </Link>
          </Button>
          <GoToDate mode={mode} date={date} />
        </div>
      </div>
    </div>
  );

  if (mode === "mes") {
    const weeks = monthGrid(date);
    const agenda = await timed("calendario-mes", () => loadAgenda(ctx.db, weeks.flat().map((c) => c.date), ctx.timezone, now.date));
    return (
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        {header}
        <MonthAgenda key={date.slice(0, 7)} initial={agenda.state} settings={agenda.settings} today={now.date} weeks={weeks} />
      </div>
    );
  }

  // Rotina, dados por data e agenda numa rodada só (decisão 53).
  const dates = mode === "dia" ? [date] : week;
  const [routine, dayData, agenda] = await timed("calendario", () =>
    Promise.all([loadRoutine(ctx.db), fetchDayData(ctx.db, dates, ctx.timezone), loadAgenda(ctx.db, dates, ctx.timezone, now.date)]),
  );
  const projected = mode === "dia" ? [projectDay(routine, date, ctx.timezone)] : projectWeek(routine, date, ctx.timezone);
  const plans = buildDayPlans(routine, dayData, projected.map((d) => d.date), ctx.timezone);
  const days = toDayColumns(projected, routine, now.date).map((d, i) => ({ ...d, plan: plans[i] }));
  const unplaced = plans.flatMap((p) => p.unplaced);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      {header}

      <DayStrip key={`strip-${mode}-${date}`} initial={agenda.state} settings={agenda.settings} today={now.date} />

      <p className="text-xs text-muted-foreground">
        Clique num bloco para planejar o que fazer nesse dia (e, de lá, editar o modelo semanal). Arrastar um bloco (no
        computador) muda o horário no modelo. Clique num espaço vazio para criar um bloco.
      </p>

      <TimeGrid
        key={`${mode}-${date}`}
        days={days}
        profiles={routine.profiles.map(toProfileView)}
        areas={(routine.areas ?? []).filter((a) => !a.archived).map(toAreaView)}
        mode={mode}
        nowMinutes={days.some((d) => d.isToday) ? now.minutes : null}
      />

      <UnplacedList items={unplaced} defaultDate={now.date > date ? now.date : date} title="Tarefas de casa sem horário neste período" />

      <CalendarLegend />
    </div>
  );
}
