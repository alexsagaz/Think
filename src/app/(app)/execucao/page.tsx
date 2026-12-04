import type { Metadata } from "next";
import { FocusWorkspace, type ExecTaskView, type SessionView } from "@/components/execution/focus-workspace";
import { getAppContext } from "@/lib/app-context";
import { loadItems } from "@/lib/db/day";
import { listExecTasks, listProjectTaskStats, listSessionsSince, loadOpenSession } from "@/lib/db/execution";
import { loadPreferences } from "@/lib/db/routine";
import { listProjects } from "@/lib/db/tasks";
import { timed } from "@/lib/perf/timing";
import { DEFAULT_BREAK_MIN, DEFAULT_FOCUS_MIN, projectProgress, type ProjectProgress } from "@/lib/scheduler/pomodoro";
import { nowInTimezone, parseHHMM, zonedInstant } from "@/lib/scheduler/time";

export const metadata: Metadata = { title: "Execução" };

export default async function ExecucaoPage({ searchParams }: { searchParams: Promise<{ tarefa?: string }> }) {
  const { tarefa } = await searchParams;
  const ctx = await getAppContext();
  if (ctx.status !== "ok") return null;
  const today = nowInTimezone(ctx.timezone).date;

  // Uma rodada de consultas em paralelo (decisão 53).
  const [tasks, stats, open, sessions, items, projects, prefs] = await timed("execucao", () =>
    Promise.all([
      listExecTasks(ctx.db),
      listProjectTaskStats(ctx.db),
      loadOpenSession(ctx.db),
      listSessionsSince(ctx.db, zonedInstant(today, 0, ctx.timezone).toISOString()),
      loadItems(ctx.db, today, today, ctx.timezone),
      listProjects(ctx.db),
      loadPreferences(ctx.db),
    ]),
  );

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
        <p className="text-sm text-muted-foreground">Escolha uma tarefa, foque e registre o que aconteceu. Parcial também é avanço.</p>
      </div>
      <FocusWorkspace
        tasks={views}
        progress={progress}
        openSession={open ? { ...open, taskTitle: titleOf.get(open.taskId) ?? "Tarefa" } : null}
        todaySessions={sessionViews}
        initialTaskId={tarefa ?? null}
        defaults={{ focusMin: prefs?.studyFocusMin ?? DEFAULT_FOCUS_MIN, breakMin: prefs?.studyBreakMin ?? DEFAULT_BREAK_MIN }}
      />
    </div>
  );
}
