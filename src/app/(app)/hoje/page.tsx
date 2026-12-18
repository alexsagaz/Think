import type { Metadata } from "next";
import { AutoRefresh } from "@/components/app/auto-refresh";
import { NowClock } from "@/components/day/now-cards";
import { ReminderRow } from "@/components/lists/reminder-list";
import { AnchorsCard, type AnchorView } from "@/components/today/anchors-card";
import { DayPlan, type PlanTaskView } from "@/components/today/day-plan";
import { dueFollowUps, isPullable, isReleased, pausedText, stepsLabel, stepsProgress } from "@/lib/scheduler/follow-up";
import { HabitsWeek, type HabitWeekView } from "@/components/today/habits-week";
import { FollowUpsToday } from "@/components/today/follow-ups-today";
import { HouseToday } from "@/components/today/house-today";
import { getAppContext } from "@/lib/app-context";
import { listReminders } from "@/lib/db/capture";
import { dailyMaintenance, loadOccurrences } from "@/lib/db/day";
import { listHabits, loadAppointments, loadCapacitySettings, loadDayCapacity, loadHabitChecks, loadPlannedTasks } from "@/lib/db/flex";
import { loadRecurring, loadRoutine } from "@/lib/db/routine";
import { listProjects, listTasks } from "@/lib/db/tasks";
import { formatLongDate, WEEKDAY_LONG } from "@/lib/labels";
import { timed } from "@/lib/perf/timing";
import { compareTasks } from "@/lib/scheduler/fit";
import { houseDueToday } from "@/lib/scheduler/flex";
import { projectDay } from "@/lib/scheduler/projection";
import { addDays, isoWeekday, localPartsOf, nowInTimezone, weekDates } from "@/lib/scheduler/time";
import type { Task } from "@/lib/scheduler/types";

export const metadata: Metadata = { title: "Hoje" };

function greeting(minutes: number) {
  if (minutes < 5 * 60) return "Boa noite";
  if (minutes < 12 * 60) return "Bom dia";
  if (minutes < 18 * 60) return "Boa tarde";
  return "Boa noite";
}

function toPlanView(t: Task, projects: Map<string, string>): PlanTaskView {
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
    stepsText: [stepsLabel(stepsProgress(t.steps)), isReleased(t, new Date().toISOString()) ? "liberada" : ""].filter(Boolean).join(" · ") || undefined,
  };
}

export default async function HojePage() {
  const ctx = await getAppContext();
  if (ctx.status !== "ok") return null;

  const now = nowInTimezone(ctx.timezone);
  const today = now.date;
  const week = weekDates(today);

  // Uma rodada de consultas em paralelo (decisão 53). Só a fila espera a
  // manutenção diária, porque ela pode devolver tarefas para a fila.
  const [routine, appointments, settings, dayLevels, plan, queue, projects, habits, checks, activities, occurrences, reminders] = await timed("hoje", () =>
    Promise.all([
      loadRoutine(ctx.db),
      loadAppointments(ctx.db, today, today, ctx.timezone),
      loadCapacitySettings(ctx.db),
      loadDayCapacity(ctx.db, today, today),
      loadPlannedTasks(ctx.db, today, today),
      dailyMaintenance(ctx.db, today).then(() => listTasks(ctx.db, ["na_fila", "agendada"])),
      listProjects(ctx.db),
      listHabits(ctx.db),
      loadHabitChecks(ctx.db, week[0]!, week[6]!),
      loadRecurring(ctx.db),
      loadOccurrences(ctx.db, addDays(today, -7), today),
      listReminders(ctx.db, { to: today, from: addDays(today, -30), onlyOpen: true }),
    ]),
  );

  const projectName = new Map(projects.map((p) => [p.id, p.name]));
  const anchors: AnchorView[] = [
    ...projectDay(routine, today, ctx.timezone)
      .items.filter((i) => i.block.kind === "ancora_fixa")
      .map((i) => ({ id: i.block.id, title: i.block.title, start: i.block.start, end: i.block.end, kind: "trabalho" as const, deletable: false, notes: null })),
    ...appointments.map((a) => ({ id: a.id, title: a.title, start: a.start, end: a.end, kind: "compromisso" as const, deletable: true, notes: a.notes })),
  ].sort((a, b) => a.start - b.start);

  const plannedIds = new Set(plan.planned.map((t) => t.id));
  const queueViews = queue
    .filter((t) => !plannedIds.has(t.id) && (t.plannedFor === null || t.plannedFor > today) && isPullable(t))
    .sort(compareTasks)
    .map((t) => toPlanView(t, projectName));

  const habitViews: HabitWeekView[] = habits
    .filter((h) => h.active)
    .map((h) => ({ id: h.id, title: h.title, target: h.targetPerWeek, checked: [...(checks.get(h.id) ?? [])], time: h.preferredTime }));

  const house = houseDueToday(activities, occurrences, today);
  // Cobranças (decisão 83): a fila já traz as tarefas abertas, aguardando incluídas.
  const followUps = dueFollowUps(queue, today);

  return (
    <div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] gap-5">
      <AutoRefresh date={today} timezone={ctx.timezone} />
      <div>
        <h1 className="text-3xl sm:text-4xl">{greeting(now.minutes)}!</h1>
        <p className="text-sm text-muted-foreground">
          {WEEKDAY_LONG[isoWeekday(today)]}, {formatLongDate(today)} · <NowClock initial={now.minutes} />
        </p>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="grid grid-cols-[minmax(0,1fr)] content-start gap-5">
          <AnchorsCard anchors={anchors} initialNow={now.minutes} today={today} />
          <DayPlan
            date={today}
            today={today}
            level={dayLevels.get(today) ?? settings.defaultLevel}
            settings={settings}
            planned={plan.planned.map((t) => toPlanView(t, projectName))}
            queue={queueViews}
            overdue={plan.overdue.map((t) => toPlanView(t, projectName))}
          />
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)] content-start gap-5">
          <FollowUpsToday items={followUps} today={today} />
          <HabitsWeek habits={habitViews} week={week} today={today} />
          <HouseToday items={house} defaults={Object.fromEntries(activities.map((a) => [a.id, a.preferredTime]))} />
          {reminders.length > 0 && (
            <section aria-labelledby="lembretes" className="grid grid-cols-[minmax(0,1fr)] gap-2 rounded-3xl bg-[#FFE7A3] p-4 sm:p-5">
              <h2 id="lembretes" className="text-xl">
                Lembretes
              </h2>
              <ul className="grid grid-cols-[minmax(0,1fr)] rounded-2xl bg-card/70 px-3">
                {reminders.map((r) => (
                  <ReminderRow key={r.id} r={r} today={today} />
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
