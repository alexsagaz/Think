import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { CalendarLegend } from "@/components/calendar/legend";
import { TimeGrid } from "@/components/calendar/time-grid";
import { Button } from "@/components/ui/button";
import { getAppContext } from "@/lib/app-context";
import { toDayColumns, toProfileView } from "@/lib/calendar/views";
import { loadRoutine } from "@/lib/db/routine";
import { formatLongDate, formatShortDate, WEEKDAY_LONG } from "@/lib/labels";
import { projectDay, projectWeek } from "@/lib/scheduler/projection";
import { addDays, isoWeekday, isValidIsoDate, nowInTimezone, weekDates } from "@/lib/scheduler/time";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Calendário" };

type Mode = "dia" | "semana";

function href(mode: Mode, date: string) {
  return `/calendario?modo=${mode}&data=${date}`;
}

export default async function CalendarioPage({
  searchParams,
}: {
  searchParams: Promise<{ modo?: string; data?: string }>;
}) {
  const ctx = await getAppContext();
  if (ctx.status !== "ok") return null;

  const sp = await searchParams;
  const mode: Mode = sp.modo === "dia" ? "dia" : "semana";
  const now = nowInTimezone(ctx.timezone);
  const date = sp.data && isValidIsoDate(sp.data) ? sp.data : now.date;

  const routine = await loadRoutine(ctx.db);
  const projected = mode === "dia" ? [projectDay(routine, date, ctx.timezone)] : projectWeek(routine, date, ctx.timezone);
  const days = toDayColumns(projected, routine, now.date);
  const step = mode === "dia" ? 1 : 7;

  const week = weekDates(date);
  const title =
    mode === "dia"
      ? `${WEEKDAY_LONG[isoWeekday(date)]}, ${formatLongDate(date)}`
      : `${formatShortDate(week[0]!)} – ${formatShortDate(week[6]!)} ${week[6]!.slice(0, 4)}`;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight">Calendário</h1>
          <p className="text-sm text-muted-foreground">{title}</p>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <div className="flex rounded-md border p-0.5" role="group" aria-label="Visão">
            {(["dia", "semana"] as const).map((m) => (
              <Link
                key={m}
                href={href(m, date)}
                aria-current={m === mode ? "page" : undefined}
                className={cn(
                  "rounded px-3 py-1 text-sm",
                  m === mode ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {m === "dia" ? "Dia" : "Semana"}
              </Link>
            ))}
          </div>
          <div className="flex items-center gap-1">
            <Button asChild variant="outline" size="icon-sm" aria-label={mode === "dia" ? "Dia anterior" : "Semana anterior"}>
              <Link href={href(mode, addDays(date, -step))}>
                <ChevronLeft />
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href={href(mode, now.date)}>Hoje</Link>
            </Button>
            <Button asChild variant="outline" size="icon-sm" aria-label={mode === "dia" ? "Próximo dia" : "Próxima semana"}>
              <Link href={href(mode, addDays(date, step))}>
                <ChevronRight />
              </Link>
            </Button>
          </div>
        </div>
      </div>

      <p className="text-xs text-muted-foreground">
        Você está editando o modelo semanal. No computador, arraste um bloco para mudar o horário. Clique num bloco para
        editar ou num espaço vazio para criar.
      </p>

      <TimeGrid
        key={`${mode}-${date}`}
        days={days}
        profiles={routine.profiles.map(toProfileView)}
        mode={mode}
        nowMinutes={days.some((d) => d.isToday) ? now.minutes : null}
      />

      <CalendarLegend />
    </div>
  );
}
