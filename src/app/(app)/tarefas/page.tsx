import type { Metadata } from "next";
import { FileUp } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ProjectList, type ProjectCard } from "@/components/lists/project-list";
import { ReminderList } from "@/components/lists/reminder-list";
import { ShoppingList } from "@/components/lists/shopping-list";
import { TaskList } from "@/components/tasks/task-list";
import { Button } from "@/components/ui/button";
import { getAppContext } from "@/lib/app-context";
import { areaViewOf, toAreaView } from "@/lib/calendar/views";
import { listReminders, listShopping } from "@/lib/db/capture";
import { dailyMaintenance } from "@/lib/db/day";
import { timed } from "@/lib/perf/timing";
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadAreas } from "@/lib/db/routine";
import { listProjects, listTasks } from "@/lib/db/tasks";
import { toTaskViews } from "@/lib/day/views";
import { addDays, nowInTimezone } from "@/lib/scheduler/time";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Tarefas e projetos" };

const TABS = [
  { id: "tarefas", label: "Tarefas" },
  { id: "projetos", label: "Projetos" },
  { id: "compras", label: "Compras" },
  { id: "lembretes", label: "Lembretes" },
] as const;
type Tab = (typeof TABS)[number]["id"];

async function loadTab(db: SupabaseClient, tab: Tab, today: string) {
  switch (tab) {
    case "tarefas":
      await dailyMaintenance(db, today);
      return { tab, tasks: await listTasks(db, ["na_fila", "agendada", "concluida"]) } as const;
    case "projetos":
      return { tab, tasks: await listTasks(db) } as const;
    case "compras":
      return { tab, items: await listShopping(db) } as const;
    default:
      return { tab: "lembretes", reminders: await listReminders(db, { from: addDays(today, -14) }) } as const;
  }
}

export default async function TarefasPage({ searchParams }: { searchParams: Promise<{ aba?: string }> }) {
  const ctx = await getAppContext();
  if (ctx.status !== "ok") return null;
  const aba = ((await searchParams).aba ?? "tarefas") as Tab | "ideias";
  // As ideias viraram notas do tipo "ideia" (decisão 75).
  if (aba === "ideias") redirect("/notas?tipo=ideia");
  const tab: Tab = TABS.some((t) => t.id === aba) ? aba : "tarefas";
  const today = nowInTimezone(ctx.timezone).date;
  // Áreas, projetos e o conteúdo da aba numa rodada só (decisão 53).
  const [allAreas, projects, data] = await timed(`tarefas:${tab}`, () =>
    Promise.all([loadAreas(ctx.db), listProjects(ctx.db), loadTab(ctx.db, tab, today)]),
  );
  const areas = allAreas.filter((a) => !a.archived).map(toAreaView);

  let content: React.ReactNode = null;
  if (data.tab === "tarefas") {
    content = <TaskList tasks={toTaskViews(data.tasks, projects, allAreas)} projects={projects} areas={areas} today={today} />;
  } else if (data.tab === "projetos") {
    const cards: ProjectCard[] = projects.map((p) => {
      const steps = data.tasks.filter((t) => t.projectId === p.id && t.status !== "cancelada");
      const area = areaViewOf(p.areaId, allAreas);
      return {
        id: p.id,
        name: p.name,
        status: p.status,
        goal: p.goal,
        area,
        color: p.color ?? area?.color ?? null,
        total: steps.length,
        done: steps.filter((t) => t.status === "concluida").length,
      };
    });
    content = <ProjectList projects={cards} areas={areas} />;
  } else if (data.tab === "compras") {
    content = <ShoppingList items={data.items} />;
  } else {
    content = <ReminderList reminders={data.reminders} today={today} />;
  }

  return (
    <div className="mx-auto grid max-w-4xl grid-cols-[minmax(0,1fr)] gap-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h1 className="text-3xl">Tarefas e projetos</h1>
          <p className="text-sm text-muted-foreground">Tarefas soltas, projetos com fim, compras e lembretes. As ideias estão em Notas.</p>
        </div>
        {(tab === "tarefas" || tab === "projetos") && (
          <Button asChild size="sm" variant="outline">
            <Link href="/tarefas/importar">
              <FileUp /> Importar
            </Link>
          </Button>
        )}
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
