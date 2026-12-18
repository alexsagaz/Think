import type { Metadata } from "next";
import { AutoRefresh } from "@/components/app/auto-refresh";
import { NowClock } from "@/components/day/now-cards";
import {
  AttentionCard,
  CapturesCard,
  DayLineCard,
  FocusCard,
  MiniCalendar,
  ProjectsCard,
  type CaptureView,
} from "@/components/overview/cards";
import { MoodCard, type MoodDayView } from "@/components/overview/mood-card";
import { NowCard } from "@/components/overview/now-card";
import { TodayTasks } from "@/components/overview/today-tasks";
import { getAppContext } from "@/lib/app-context";
import { listInbox, listReminders } from "@/lib/db/capture";
import { dailyMaintenance, loadOccurrences } from "@/lib/db/day";
import { listProjectTaskStats, listSessionsSince } from "@/lib/db/execution";
import {
  listHabits,
  loadAppointments,
  loadCapacitySettings,
  loadDayCapacity,
  loadHabitChecks,
  loadPlannedTasks,
} from "@/lib/db/flex";
import { loadMoods } from "@/lib/db/mood";
import { listRecentNotes } from "@/lib/db/notes";
import { loadRecurring, loadRoutine } from "@/lib/db/routine";
import { listProjects, listTasks } from "@/lib/db/tasks";
import { formatLongDate, WEEKDAY_LONG } from "@/lib/labels";
import {
  attentionItems,
  dayLine,
  focusWeek,
  greeting,
  monthGrid,
  monthRange,
  projectProgress,
} from "@/lib/overview/overview";
import { timed } from "@/lib/perf/timing";
import { compareTasks } from "@/lib/scheduler/fit";
import {
  CAPACITY_LABEL,
  houseDueToday,
  planLoad,
  type Anchor,
} from "@/lib/scheduler/flex";
import { projectDay } from "@/lib/scheduler/projection";
import {
  addDays,
  isoWeekday,
  localPartsOf,
  nowInTimezone,
  parseHHMM,
  weekDates,
  zonedInstant,
} from "@/lib/scheduler/time";

export const metadata: Metadata = { title: "Visão geral" };

/** Visão geral (decisão 76): o resumo do dia e da semana, com dados reais, no desenho do protótipo. */
export default async function VisaoGeralPage({
  searchParams,
}: {
  searchParams: Promise<{ mes?: string }>;
}) {
  const ctx = await getAppContext();
  if (ctx.status !== "ok") return null;
  const sp = await searchParams;
  const now = nowInTimezone(ctx.timezone);
  const today = now.date;
  const week = weekDates(today);
  const month =
    sp.mes && /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.mes)
      ? sp.mes
      : today.slice(0, 7);
  const { first, last } = monthRange(`${month}-01`);

  // Uma rodada de consultas em paralelo (decisão 53). Só a fila espera a manutenção diária.
  const [
    routine,
    appointments,
    settings,
    levels,
    plan,
    monthPlan,
    open,
    projects,
    stats,
    sessions,
    moods,
    reminders,
    activities,
    occurrences,
    inbox,
    notes,
    habits,
    checks,
  ] = await timed("visao-geral", () =>
    Promise.all([
      loadRoutine(ctx.db),
      loadAppointments(
        ctx.db,
        first < today ? first : today,
        last > today ? last : today,
        ctx.timezone,
      ),
      loadCapacitySettings(ctx.db),
      loadDayCapacity(ctx.db, today, today),
      loadPlannedTasks(ctx.db, today, today),
      loadPlannedTasks(ctx.db, first, last),
      dailyMaintenance(ctx.db, today).then(() =>
        listTasks(ctx.db, ["na_fila", "agendada"]),
      ),
      listProjects(ctx.db),
      listProjectTaskStats(ctx.db),
      listSessionsSince(
        ctx.db,
        zonedInstant(week[0]!, 0, ctx.timezone).toISOString(),
      ),
      loadMoods(ctx.db, week[0]!, week[6]!),
      listReminders(ctx.db, {
        from: addDays(today, -30),
        to: today,
        onlyOpen: true,
      }),
      loadRecurring(ctx.db),
      loadOccurrences(ctx.db, addDays(today, -7), today),
      listInbox(ctx.db),
      listRecentNotes(ctx.db, 3),
      listHabits(ctx.db),
      loadHabitChecks(ctx.db, today, today),
    ]),
  );

  // Âncoras de hoje: trabalho (rotina) e compromissos.
  const anchors: Anchor[] = [
    ...projectDay(routine, today, ctx.timezone)
      .items.filter((i) => i.block.kind === "ancora_fixa")
      .map((i) => ({
        id: i.block.id,
        title: i.block.title,
        start: i.block.start,
        end: i.block.end,
        kind: "trabalho" as const,
      })),
    ...appointments
      .filter((a) => a.date === today)
      .map((a) => ({
        id: a.id,
        title: a.title,
        start: a.start,
        end: a.end,
        kind: "compromisso" as const,
      })),
  ].sort((a, b) => a.start - b.start);

  const todayTasks = plan.planned;
  const house = houseDueToday(activities, occurrences, today);
  // Casa, cuidados e hábitos com horário entram no "Depois" e na Linha do dia (decisão 78).
  const timedRoutine = [
    ...house.map((h) => ({
      id: h.activityId,
      title: h.title,
      time: h.time ? parseHHMM(h.time) : null,
      estimatedMin: h.durationMin,
      done: h.status === "feita",
      kind: h.kind,
    })),
    ...habits
      .filter((h) => h.active && h.preferredTime)
      .map((h) => ({
        id: h.id,
        title: h.title,
        time: parseHHMM(h.preferredTime!),
        estimatedMin: null,
        done: Boolean(checks.get(h.id)?.has(today)),
        kind: "habito" as const,
      })),
  ];
  const timedOpen = [
    ...todayTasks
      .filter((t) => t.status !== "concluida" && t.plannedTime)
      .map((t) => ({
        id: t.id,
        title: t.title,
        time: parseHHMM(t.plannedTime!),
      })),
    ...timedRoutine
      .filter((r) => !r.done && r.time !== null)
      .map((r) => ({ id: `${r.kind}:${r.id}`, title: r.title, time: r.time! })),
  ];
  const firstOpen = [
    ...todayTasks.filter((t) => t.status !== "concluida"),
  ].sort(
    (a, b) =>
      (a.plannedTime ?? "99").localeCompare(b.plannedTime ?? "99") ||
      compareTasks(a, b),
  )[0];

  const level = levels.get(today) ?? settings.defaultLevel;
  const load = planLoad(todayTasks, level, settings);

  const attention = attentionItems({
    today,
    overdueCount: plan.overdue.length,
    deadlines: open
      .filter((t) => t.deadlineAt)
      .map((t) => ({
        id: t.id,
        title: t.title,
        deadline: localPartsOf(t.deadlineAt!, ctx.timezone).date,
      })),
    reminders: reminders.map((r) => ({
      id: r.id,
      title: r.title,
      remindOn: r.remindOn,
    })),
    houseOverdue: house.filter((h) => h.overdue && h.status === "pendente"),
    inboxCount: inbox.length,
  });

  const moodWeek: MoodDayView[] = week.map((date) => {
    const m = moods.get(date);
    return { date, mood: m?.mood ?? null, note: m?.note ?? null };
  });

  const captures: CaptureView[] = [
    ...notes.map((n) => ({
      key: `n:${n.id}`,
      text: n.title,
      href: `/notas/${n.id}`,
      kind: n.kind,
      at: n.createdAt,
    })),
    ...inbox.map((i) => ({
      key: `i:${i.id}`,
      text: i.text,
      href: "/entrada",
      kind: null,
      at: i.createdAt,
    })),
  ]
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 3)
    .map(({ at: _at, ...c }) => c);

  // Marca no calendário compromissos e tarefas planejadas (o trabalho é fixo e não marca).
  const marked = new Set<string>([
    ...appointments.map((a) => a.date),
    ...monthPlan.planned
      .filter((t) => t.status !== "concluida")
      .map((t) => t.plannedFor ?? ""),
  ]);

  const line = dayLine(anchors, [
    ...todayTasks.map((t) => ({
      id: t.id,
      title: t.title,
      time: t.plannedTime ? parseHHMM(t.plannedTime) : null,
      estimatedMin: t.estimatedMin,
      done: t.status === "concluida",
    })),
    ...timedRoutine.filter((r) => r.time !== null),
  ]);

  const openCount = todayTasks.filter((t) => t.status !== "concluida").length;
  const summary = [
    anchors.length
      ? `${anchors.length} ${anchors.length === 1 ? "compromisso fixo" : "compromissos fixos"}`
      : "nenhum compromisso fixo",
    openCount
      ? `${openCount} ${openCount === 1 ? "tarefa planejada" : "tarefas planejadas"}`
      : "nenhuma tarefa planejada",
    attention.length
      ? `${attention.length} ${attention.length === 1 ? "coisa pedindo" : "coisas pedindo"} atenção`
      : "nada urgente",
  ];

  return (
    <div className="mx-auto grid max-w-7xl grid-cols-[minmax(0,1fr)] gap-5 xl:grid-cols-[minmax(0,1fr)_20rem]">
      <AutoRefresh date={today} timezone={ctx.timezone} />
      <div className="grid grid-cols-[minmax(0,1fr)] content-start gap-5">
        <div>
          <h1 className="text-3xl sm:text-4xl">{greeting(now.minutes)}!</h1>
          <p className="text-sm text-muted-foreground">
            {WEEKDAY_LONG[isoWeekday(today)]}, {formatLongDate(today)} ·{" "}
            <NowClock initial={now.minutes} />
          </p>
          <p className="mt-1 text-sm">Hoje tem {summary.join(", ")}.</p>
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-5 md:grid-cols-2">
          <NowCard
            anchors={anchors}
            timedTasks={timedOpen}
            initialNow={now.minutes}
            focusHref={
              firstOpen ? `/execucao?tarefa=${firstOpen.id}` : "/execucao"
            }
            focusLabel={firstOpen?.title ?? null}
          />
          <AttentionCard items={attention} />
          <MoodCard week={moodWeek} today={today} />
          <FocusCard
            focus={focusWeek(
              sessions.map((s) => ({
                startedAt: s.startedAt,
                minutes: s.minutes,
                interruptions: s.interruptions.length,
              })),
              week,
              ctx.timezone,
            )}
          />
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-5 md:grid-cols-2">
          <TodayTasks
            tasks={[...todayTasks]
              .sort(
                (a, b) =>
                  Number(a.status === "concluida") -
                    Number(b.status === "concluida") ||
                  (a.plannedTime ?? "99").localeCompare(b.plannedTime ?? "99"),
              )
              .map((t) => ({
                id: t.id,
                title: t.title,
                estimatedMin: t.estimatedMin,
                done: t.status === "concluida",
              }))}
          />
          <ProjectsCard projects={projectProgress(projects, stats)} />
        </div>

        <CapturesCard items={captures} />
      </div>

      <aside
        aria-label="Seu dia"
        className="grid grid-cols-[minmax(0,1fr)] content-start gap-5 md:grid-cols-2 xl:grid-cols-[minmax(0,1fr)]"
      >
        <MiniCalendar
          weeks={monthGrid(`${month}-01`)}
          month={month}
          today={today}
          marked={marked}
          hrefFor={(m) => `/visao-geral?mes=${m}`}
        />
        <DayLineCard
          items={line}
          plannedMin={load.plannedMin}
          capacityMin={load.capacityMin}
          levelLabel={CAPACITY_LABEL[level].toLowerCase()}
        />
      </aside>
    </div>
  );
}
