import type { Metadata } from "next";
import Link from "next/link";
import { IdeaList } from "@/components/lists/idea-list";
import { ProjectList, type ProjectCard } from "@/components/lists/project-list";
import { ReminderList } from "@/components/lists/reminder-list";
import { ShoppingList } from "@/components/lists/shopping-list";
import { TaskList } from "@/components/tasks/task-list";
import { getAppContext } from "@/lib/app-context";
import { areaViewOf, toAreaView } from "@/lib/calendar/views";
import { listIdeas, listReminders, listShopping } from "@/lib/db/capture";
import { returnOverdueTasks } from "@/lib/db/day";
import { loadAreas } from "@/lib/db/routine";
import { listProjects, listTasks } from "@/lib/db/tasks";
import { toTaskViews } from "@/lib/day/views";
import { addDays, nowInTimezone } from "@/lib/scheduler/time";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Tarefas e projetos" };

const TABS = [
  { id: "tarefas", label: "Tarefas" },
  { id: "projetos", label: "Projetos" },
  { id: "ideias", label: "Ideias" },
  { id: "compras", label: "Compras" },
  { id: "lembretes", label: "Lembretes" },
] as const;
type Tab = (typeof TABS)[number]["id"];

export default async function TarefasPage({ searchParams }: { searchParams: Promise<{ aba?: string }> }) {
  const ctx = await getAppContext();
  if (ctx.status !== "ok") return null;
  const aba = ((await searchParams).aba ?? "tarefas") as Tab;
  const tab: Tab = TABS.some((t) => t.id === aba) ? aba : "tarefas";
  const today = nowInTimezone(ctx.timezone).date;
  const [allAreas, projects] = await Promise.all([loadAreas(ctx.db), listProjects(ctx.db)]);
  const areas = allAreas.filter((a) => !a.archived).map(toAreaView);

  let content: React.ReactNode = null;
  if (tab === "tarefas") {
    await returnOverdueTasks(ctx.db, today);
    const tasks = await listTasks(ctx.db, ["na_fila", "agendada", "concluida"]);
    content = <TaskList tasks={toTaskViews(tasks, projects, allAreas)} projects={projects} areas={areas} today={today} />;
  } else if (tab === "projetos") {
    const tasks = await listTasks(ctx.db);
    const cards: ProjectCard[] = projects.map((p) => {
      const steps = tasks.filter((t) => t.projectId === p.id && t.status !== "cancelada");
      return { id: p.id, name: p.name, status: p.status, goal: p.goal, area: areaViewOf(p.areaId, allAreas), total: steps.length, done: steps.filter((t) => t.status === "concluida").length };
    });
    content = <ProjectList projects={cards} areas={areas} />;
  } else if (tab === "ideias") {
    content = <IdeaList ideas={await listIdeas(ctx.db)} areas={areas} projects={projects} />;
  } else if (tab === "compras") {
    content = <ShoppingList items={await listShopping(ctx.db)} />;
  } else {
    content = <ReminderList reminders={await listReminders(ctx.db, { from: addDays(today, -14) })} today={today} />;
  }

  return (
    <div className="mx-auto grid max-w-4xl grid-cols-[minmax(0,1fr)] gap-4">
      <div>
        <h1 className="text-3xl">Tarefas e projetos</h1>
        <p className="text-sm text-muted-foreground">Tarefas soltas, projetos com fim, banco de ideias, compras e lembretes.</p>
      </div>
      <nav aria-label="Seções" className="flex gap-1 overflow-x-auto border-b">
        {TABS.map((t) => (
          <Link
            key={t.id}
            href={`/tarefas?aba=${t.id}`}
            aria-current={tab === t.id ? "page" : undefined}
            className={cn(
              "-mb-px shrink-0 border-b-2 px-2.5 pb-1.5 font-serif text-base",
              tab === t.id ? "border-ink text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {t.label}
          </Link>
        ))}
      </nav>
      {content}
    </div>
  );
}
