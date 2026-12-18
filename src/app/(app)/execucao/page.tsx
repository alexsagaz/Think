import type { Metadata } from "next";
import type { BlockView } from "@/components/execution/free-block";
import { FocusWorkspace, type ExecTaskView, type SessionView } from "@/components/execution/focus-workspace";
import { getAppContext } from "@/lib/app-context";
import { loadItems } from "@/lib/db/day";
import { listBlocksSince, listExecTasks, listProjectTaskStats, listSessionsSince, loadOpenBlock, loadOpenSession, loadTaskTitles, type FreeBlock } from "@/lib/db/execution";
import { loadAppointments } from "@/lib/db/flex";
import { loadPreferences, loadRoutine } from "@/lib/db/routine";
import { listProjects } from "@/lib/db/tasks";
import { timed } from "@/lib/perf/timing";
import { DEFAULT_BREAK_MIN, DEFAULT_FOCUS_MIN, projectProgress, type ProjectProgress } from "@/lib/scheduler/pomodoro";
import { projectDay } from "@/lib/scheduler/projection";
import { nowInTimezone, parseHHMM, zonedInstant } from "@/lib/scheduler/time";

export const metadata: Metadata = { title: "Execução" };

export default async function ExecucaoPage({ searchParams }: { searchParams: Promise<{ tarefa?: string; modo?: string }> }) {
  const { tarefa, modo } = await searchParams;
  const ctx = await getAppContext();
  if (ctx.status !== "ok") return null;
  const now = nowInTimezone(ctx.timezone);
  const today = now.date;
  const dayStart = zonedInstant(today, 0, ctx.timezone).toISOString();

  // Uma rodada de consultas em paralelo (decisão 53). Os títulos do bloco
  // (inclusive de tarefas já concluídas) vêm logo depois dos blocos.
  const [tasks, stats, open, sessions, items, projects, prefs, routine, appointments, [openBlock, blocks, blockTitles]] = await timed("execucao", () =>
    Promise.all([
      listExecTasks(ctx.db),
      listProjectTaskStats(ctx.db),
      loadOpenSession(ctx.db),
      listSessionsSince(ctx.db, dayStart),
      loadItems(ctx.db, today, today, ctx.timezone),
      listProjects(ctx.db),
      loadPreferences(ctx.db),
      loadRoutine(ctx.db),
      loadAppointments(ctx.db, today, today, ctx.timezone),
      Promise.all([loadOpenBlock(ctx.db), listBlocksSince(ctx.db, dayStart)]).then(async ([ob, bs]) => {
        const ids = [...new Set([...(ob?.taskIds ?? []), ...bs.flatMap((b) => b.taskIds)])];
        return [ob, bs, await loadTaskTitles(ctx.db, ids)] as const;
      }),
    ]),
  );

  const toBlockView = (b: FreeBlock): BlockView => ({ ...b, titles: Object.fromEntries(b.taskIds.map((id) => [id, blockTitles.get(id) ?? "Tarefa apagada"])) });
  const anchors = [
    ...projectDay(routine, today, ctx.timezone)
      .items.filter((i) => i.block.kind === "ancora_fixa")
      .map((i) => ({ title: i.block.title, start: i.block.start })),
    ...appointments.map((a) => ({ title: a.title, start: a.start })),
  ];

  const projectName = new Map(projects.map((p) => [p.id, p.name]));
  // Horário do primeiro encaixe de hoje de cada tarefa (agenda do dia).
  const todayAt = new Map<string, number>();
  for (const i of items) {
    if (i.taskId && i.status === "planejado" && !todayAt.has(i.taskId)) todayAt.set(i.taskId, i.start);
  }
  // Plano do dia (decisão 70): horário escolhido, se houver.
  for (const t of tasks) {
    if (t.plannedFor === today && t.plannedTime && !todayAt.has(t.id)) todayAt.set(t.id, parseHHMM(t.plannedTime));
  }

  const progress: Record<string, ProjectProgress> = {};
  for (const id of new Set(stats.map((s) => s.projectId))) progress[id] = projectProgress(stats.filter((s) => s.projectId === id));

  const views: ExecTaskView[] = tasks.map((t) => ({
    ...t,
    projectName: t.projectId ? (projectName.get(t.projectId) ?? null) : null,
    todayAt: todayAt.get(t.id) ?? null,
    inPlan: t.plannedFor === today,
  }));
  const titleOf = new Map(tasks.map((t) => [t.id, t.title]));
  const sessionViews: SessionView[] = sessions.map((s) => ({ ...s, taskTitle: titleOf.get(s.taskId) ?? "Tarefa encerrada" }));

  return (
    <div className="mx-auto grid max-w-4xl grid-cols-[minmax(0,1fr)] gap-4">
      <div>
        <h1 className="text-3xl">Execução</h1>
        <p className="text-sm text-muted-foreground">Foque numa tarefa, ou junte várias num bloco livre. Parcial também é avanço.</p>
      </div>
      <FocusWorkspace
        tasks={views}
        progress={progress}
        openSession={open ? { ...open, taskTitle: titleOf.get(open.taskId) ?? "Tarefa" } : null}
        todaySessions={sessionViews}
        initialTaskId={tarefa ?? null}
        initialMode={modo === "livre" ? "livre" : "pomodoro"}
        openBlock={openBlock ? toBlockView(openBlock) : null}
        todayBlocks={blocks.map(toBlockView)}
        anchors={anchors}
        initialNow={now.minutes}
        defaults={{ focusMin: prefs?.studyFocusMin ?? DEFAULT_FOCUS_MIN, breakMin: prefs?.studyBreakMin ?? DEFAULT_BREAK_MIN }}
      />
    </div>
  );
}
