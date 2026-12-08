import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { DayPlanner } from "@/components/calendar/agenda";
import { PlanTabs } from "@/components/planning/plan-tabs";
import { Button } from "@/components/ui/button";
import { getAppContext } from "@/lib/app-context";
import { loadAgenda } from "@/lib/day/agenda-load";
import { timed } from "@/lib/perf/timing";
import { addDays, isValidIsoDate, nowInTimezone } from "@/lib/scheduler/time";

export const metadata: Metadata = { title: "Planejar o dia" };

/** Planejar dia (decisão 81): ritmo, compromissos, tarefas, fila e lembretes de um dia. */
export default async function PlanejarDiaPage({ searchParams }: { searchParams: Promise<{ data?: string }> }) {
  const ctx = await getAppContext();
  if (ctx.status !== "ok") return null;
  const sp = await searchParams;
  const today = nowInTimezone(ctx.timezone).date;
  const date = sp.data && isValidIsoDate(sp.data) ? sp.data : today;
  const href = (d: string) => `/planejamento/dia?data=${d}`;
  const agenda = await timed("planejar-dia", () => loadAgenda(ctx.db, [date], ctx.timezone, today));

  return (
    <div className="mx-auto grid max-w-3xl grid-cols-[minmax(0,1fr)] gap-5">
      <PlanTabs active="dia" />
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0">
          <h1 className="text-3xl">Planejar o dia</h1>
          <p className="text-sm text-muted-foreground">Escolha o ritmo e o que cabe. O resto fica na fila, sem culpa.</p>
        </div>
        <div className="ml-auto flex items-center gap-1">
          <Button asChild variant="outline" size="icon-sm" aria-label="Dia anterior">
            <Link href={href(addDays(date, -1))}>
              <ChevronLeft />
            </Link>
          </Button>
          <Button asChild variant={date === today ? "default" : "outline"} size="sm">
            <Link href={href(today)}>Hoje</Link>
          </Button>
          <Button asChild variant={date === addDays(today, 1) ? "default" : "outline"} size="sm">
            <Link href={href(addDays(today, 1))}>Amanhã</Link>
          </Button>
          <Button asChild variant="outline" size="icon-sm" aria-label="Próximo dia">
            <Link href={href(addDays(date, 1))}>
              <ChevronRight />
            </Link>
          </Button>
        </div>
      </div>
      <DayPlanner key={date} initial={agenda.state} settings={agenda.settings} today={today} date={date} />
      <p className="text-xs text-muted-foreground">
        Para ver o mês inteiro, use o <Link href={`/calendario?modo=mes&data=${date}`} className="underline">Calendário</Link>.
      </p>
    </div>
  );
}
