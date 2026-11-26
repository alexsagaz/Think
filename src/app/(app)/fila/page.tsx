import type { Metadata } from "next";
import { TaskList } from "@/components/tasks/task-list";
import { getAppContext } from "@/lib/app-context";
import { returnOverdueTasks } from "@/lib/db/day";
import { listProjects, listTasks } from "@/lib/db/tasks";
import { toTaskViews } from "@/lib/day/views";
import { nowInTimezone } from "@/lib/scheduler/time";

export const metadata: Metadata = { title: "Fila de tarefas" };

export default async function FilaPage() {
  const ctx = await getAppContext();
  if (ctx.status !== "ok") return null;
  const today = nowInTimezone(ctx.timezone).date;
  await returnOverdueTasks(ctx.db, today);
  const [tasks, projects] = await Promise.all([listTasks(ctx.db, ["na_fila", "agendada", "concluida"]), listProjects(ctx.db)]);

  return (
    <div className="mx-auto grid max-w-4xl grid-cols-[minmax(0,1fr)] gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Fila de tarefas</h1>
        <p className="text-sm text-muted-foreground">
          Seu repositório de tarefas. Capture rápido e complete depois. Para encaixar uma tarefa num bloco, use o ícone de calendário.
        </p>
      </div>
      <TaskList tasks={toTaskViews(tasks, projects)} projects={projects} today={today} />
    </div>
  );
}
