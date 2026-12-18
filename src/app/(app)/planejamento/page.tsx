import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ScoreBoard } from "@/components/life/score-board";
import { PlanTabs } from "@/components/planning/plan-tabs";
import { WeekBoard, type WeekDayView } from "@/components/planning/week-board";
import { WeekFocus } from "@/components/planning/week-focus";
import type { PlanTaskView } from "@/components/today/day-plan";
import { isPullable, pausedText, stepsLabel, stepsProgress } from "@/lib/scheduler/follow-up";
import { Button } from "@/components/ui/button";
import { getAppContext } from "@/lib/app-context";
import { areaViewOf, toAreaView } from "@/lib/calendar/views";
import { listHabits, loadAppointments, loadCapacitySettings, loadDayCapacity, loadHabitChecks, loadPlannedTasks } from "@/lib/db/flex";
import { loadActivity, loadScores } from "@/lib/db/life";
import { loadWeekPlan } from "@/lib/db/planning";
import { buildScoreSection, statsFrom } from "@/lib/life/load";
import { loadRecurring, loadRoutine } from "@/lib/db/routine";
import { listProjects, listTasks } from "@/lib/db/tasks";
import { formatShortDate } from "@/lib/labels";
import { timed } from "@/lib/perf/timing";
import { compareTasks } from "@/lib/scheduler/fit";
import { projectDay } from "@/lib/scheduler/projection";
import { addDays, formatHHMM, isoWeekday, isValidIsoDate, localPartsOf, nowInTimezone, weekDates } from "@/lib/scheduler/time";
import type { Task } from "@/lib/scheduler/types";

export const metadata: Metadata = { title: "Planejar a semana" };

function toView(t: Task, projects: Map<string, string>): PlanTaskView {
  return {
    id: t.id,
    title: t.title,
    estimatedMin: t.estimatedMin,
    doneMin: t.doneMin,
    plannedTime: t.plannedTime,
    plannedFor: t.plannedFor,
    done: t.status === "concluida",
    projectName: t.projectId ? (projects.get(t.projectId) ?? null) : null,
    deadline: t.deadlineAt ? localPartsOf(t.deadlineAt).date : null,
    priority: t.priority,
    paused: pausedText(t),
    stepsText: stepsLabel(stepsProgress(t.steps)) || undefined,
  };
}

/** Planejar a semana por capacidade (decisão 70); substitui o ritual de 4 passos (decisão 72). */
export default async function PlanejamentoPage({ searchParams }: { searchParams: Promise<{ semana?: string }> }) {
  const ctx = await getAppContext();
  if (ctx.status !== "ok") return null;
  const sp = await searchParams;
  const today = nowInTimezone(ctx.timezone).date;
  const week = weekDates(sp.semana && isValidIsoDate(sp.semana) ? sp.semana : today);
  const prev = weekDates(addDays(week[0]!, -7));
  const href = (semana: string) => `/planejamento?semana=${semana}`;

  const [routine, appointments, settings, levels, planned, lastWeek, queue, projects, focus, activities, habits, lastChecks, weekScores, lastActivity] = await timed("planejamento", () =>
    Promise.all([
      loadRoutine(ctx.db),
      loadAppointments(ctx.db, week[0]!, week[6]!, ctx.timezone),
      loadCapacitySettings(ctx.db),
      loadDayCapacity(ctx.db, week[0]!, week[6]!),
      loadPlannedTasks(ctx.db, week[0]!, week[6]!),
      loadPlannedTasks(ctx.db, prev[0]!, prev[6]!),
      listTasks(ctx.db, ["na_fila", "agendada"]),
      listProjects(ctx.db),
      loadWeekPlan(ctx.db, week[0]!),
      loadRecurring(ctx.db),
      listHabits(ctx.db),
      loadHabitChecks(ctx.db, prev[0]!, prev[6]!),
      loadScores(ctx.db, "semana", addDays(prev[0]!, -7), prev[0]!),
      loadActivity(ctx.db, prev[0]!, prev[6]!, ctx.timezone),
    ]),
  );
  // Avaliação da semana anterior (decisão 81).
  const allAreas = routine.areas ?? [];
  const review = buildScoreSection(allAreas, weekScores, statsFrom(allAreas, lastActivity), prev[0]!, addDays(prev[0]!, -7));

  const projectName = new Map(projects.map((p) => [p.id, p.name]));
  const areas = (routine.areas ?? []).filter((a) => !a.archived);

  const days: WeekDayView[] = week.map((date) => {
    const work = projectDay(routine, date, ctx.timezone)
      .items.filter((i) => i.block.kind === "ancora_fixa")
      .map((i) => `${i.block.title} ${formatHHMM(i.block.start)}–${formatHHMM(i.block.end)}`);
    const appts = appointments.filter((a) => a.date === date).map((a) => `${a.title} ${formatHHMM(a.start)}`);
    const houseMin = activities.filter((a) => a.active && a.weekdays.includes(isoWeekday(date))).reduce((s, a) => s + a.durationMin, 0);
    return {
      date,
      level: levels.get(date) ?? settings.defaultLevel,
      anchors: [...work, ...appts],
      houseMin,
      tasks: planned.planned.filter((t) => t.plannedFor === date).map((t) => toView(t, projectName)),
    };
  });

  const inWeek = new Set(planned.planned.map((t) => t.id));
  const queueViews = queue
    .filter((t) => !inWeek.has(t.id) && (t.plannedFor === null || t.plannedFor < week[0]!) && isPullable(t))
    .sort(compareTasks)
    .map((t) => toView(t, projectName));

  const lastDone = lastWeek.planned.filter((t) => t.status === "concluida").length;
  const lastOpen = lastWeek.planned.length - lastDone;
  const activeHabits = habits.filter((h) => h.active);
  const habitsMet = activeHabits.filter((h) => (lastChecks.get(h.id)?.size ?? 0) >= h.targetPerWeek).length;
  const isPastWeek = week[6]! < today;

  return (
    <div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] gap-6">
      <PlanTabs active="semana" />
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0">
          <h1 className="text-3xl">Planejar a semana</h1>
          <p className="text-sm text-muted-foreground">
            {formatShortDate(week[0]!)} a {formatShortDate(week[6]!)} · escolha o ritmo de cada dia e o que cabe nele.
          </p>
        </div>
        <div className="ml-auto flex items-center gap-1">
          <Button asChild variant="outline" size="icon-sm" aria-label="Semana anterior">
            <Link href={href(addDays(week[0]!, -7))}>
              <ChevronLeft />
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href={href(today)}>Esta semana</Link>
          </Button>
          <Button asChild variant="outline" size="icon-sm" aria-label="Próxima semana">
            <Link href={href(addDays(week[0]!, 7))}>
              <ChevronRight />
            </Link>
          </Button>
        </div>
      </div>

      {!isPastWeek && (
        <section aria-labelledby="passada" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <h2 id="passada" className="sr-only">
            Semana anterior
          </h2>
          {[
            ["Feitas na semana passada", lastDone, "bg-broto/60"],
            ["Ficaram sem fazer", lastOpen, "bg-algodao"],
            ["Hábitos com meta cumprida", `${habitsMet}/${activeHabits.length}`, "bg-amarelo/60"],
            ["Na fila sem dia", queueViews.length, "bg-soft"],
          ].map(([label, value, bg]) => (
            <div key={String(label)} className={`rounded-3xl px-4 py-3 ${bg}`}>
              <div className="text-3xl font-extrabold tabular-nums">{value}</div>
              <div className="text-xs font-semibold">{label}</div>
            </div>
          ))}
          <p className="col-span-2 text-xs text-muted-foreground sm:col-span-4">
            O que ficou sem fazer aparece no Hoje, em &quot;Para decidir&quot;. Sem julgamento: parcial é avanço e cancelar não é falha.
          </p>
        </section>
      )}

      <section aria-labelledby="avaliacao-semana" className="grid grid-cols-[minmax(0,1fr)] gap-3 rounded-3xl bg-card/60 p-4 ring-1 ring-rule sm:p-5">
        <div>
          <h2 id="avaliacao-semana" className="text-xl">
            Como foi a semana passada
          </h2>
          <p className="text-sm text-muted-foreground">
            {formatShortDate(prev[0]!)} a {formatShortDate(prev[6]!)} · nota de 1 a 10 para cada área, com o tempo e as tarefas dela ao lado. Tocar de novo no número apaga.
          </p>
        </div>
        <ScoreBoard
          key={prev[0]}
          period="semana"
          periodStart={prev[0]!}
          areas={review.areas}
          noArea={review.noArea}
          currentLabel="semana passada"
          previousLabel="semana anterior a ela"
        />
      </section>

      <section aria-labelledby="foco" className="grid grid-cols-[minmax(0,1fr)] gap-3 rounded-3xl bg-card p-4 ring-1 ring-rule sm:p-5">
        <h2 id="foco" className="text-xl">
          Foco da semana
        </h2>
        <WeekFocus
          key={week[0]}
          weekStart={week[0]!}
          areas={areas.map(toAreaView)}
          projects={projects.filter((p) => p.status === "ativo").map((p) => ({ id: p.id, name: p.name, area: areaViewOf(p.areaId, areas) }))}
          initial={{ projectIds: focus?.focusProjectIds ?? [], areaIds: focus?.focusAreaIds ?? [], note: focus?.note ?? "" }}
        />
      </section>

      <section aria-labelledby="dias" className="grid grid-cols-[minmax(0,1fr)] gap-3">
        <h2 id="dias" className="text-xl">
          Dias da semana
        </h2>
        <WeekBoard key={week[0]} days={days} queue={queueViews} settings={settings} today={today} />
      </section>
    </div>
  );
}
