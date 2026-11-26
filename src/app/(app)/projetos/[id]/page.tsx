import { ChevronLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ProjectDetail } from "@/components/lists/project-detail";
import { getAppContext } from "@/lib/app-context";
import { toAreaView } from "@/lib/calendar/views";
import { loadAreas } from "@/lib/db/routine";
import { listProjects, listTasks } from "@/lib/db/tasks";
import { toTaskViews } from "@/lib/day/views";
import { nowInTimezone } from "@/lib/scheduler/time";

export const metadata: Metadata = { title: "Projeto" };

export default async function ProjetoPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await getAppContext();
  if (ctx.status !== "ok") return null;
  const { id } = await params;
  const [projects, tasks, areas] = await Promise.all([listProjects(ctx.db), listTasks(ctx.db), loadAreas(ctx.db)]);
  const project = projects.find((p) => p.id === id);
  if (!project) notFound();
  const steps = toTaskViews(
    tasks.filter((t) => t.projectId === id && t.status !== "cancelada"),
    projects,
    areas,
  );
  return (
    <div className="mx-auto grid max-w-3xl grid-cols-[minmax(0,1fr)] gap-4">
      <Link href="/tarefas?aba=projetos" className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ChevronLeft className="size-4" /> Projetos
      </Link>
      <h1 className="text-3xl break-words">{project.name}</h1>
      <ProjectDetail key={project.id} project={project} steps={steps} areas={areas.filter((a) => !a.archived).map(toAreaView)} today={nowInTimezone(ctx.timezone).date} />
    </div>
  );
}
