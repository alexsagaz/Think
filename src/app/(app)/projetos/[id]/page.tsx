import { ChevronLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ProjectDetail } from "@/components/lists/project-detail";
import { LinksPanel, type LinkedView, type RefOption } from "@/components/notes/links-panel";
import { NewLinkedNote } from "@/components/notes/new-linked-note";
import { getAppContext } from "@/lib/app-context";
import { toAreaView } from "@/lib/calendar/views";
import { listLinks, listNotes } from "@/lib/db/notes";
import { loadAreas } from "@/lib/db/routine";
import { listProjects, listTasks } from "@/lib/db/tasks";
import { toTaskViews } from "@/lib/day/views";
import { timed } from "@/lib/perf/timing";
import { nowInTimezone } from "@/lib/scheduler/time";

export const metadata: Metadata = { title: "Projeto" };

export default async function ProjetoPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await getAppContext();
  if (ctx.status !== "ok") return null;
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const [projects, tasks, areas, links, notes] = await timed("projeto", () =>
    Promise.all([listProjects(ctx.db), listTasks(ctx.db), loadAreas(ctx.db), listLinks(ctx.db, { type: "projeto", id }), listNotes(ctx.db)]),
  );
  const project = projects.find((p) => p.id === id);
  if (!project) notFound();
  const steps = toTaskViews(
    tasks.filter((t) => t.projectId === id && t.status !== "cancelada"),
    projects,
    areas,
  );
  const areaViews = areas.filter((a) => !a.archived).map(toAreaView);
  // Notas ligadas ao projeto (decisão 75); os passos continuam sendo as tarefas do projeto.
  const noteOptions: RefOption[] = notes.map((n) => ({ type: "nota", id: n.id, title: n.title, muted: n.archived }));
  const byId = new Map(noteOptions.map((o) => [o.id, o]));
  const linked: LinkedView[] = links.flatMap((l) => {
    const o = l.type === "nota" ? byId.get(l.id) : undefined;
    return o ? [{ ...o, linkId: l.linkId }] : [];
  });

  return (
    <div className="mx-auto grid max-w-3xl grid-cols-[minmax(0,1fr)] gap-4">
      <Link href="/tarefas?aba=projetos" className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ChevronLeft className="size-4" /> Projetos
      </Link>
      <h1 className="text-3xl break-words">{project.name}</h1>
      <ProjectDetail key={project.id} project={project} steps={steps} areas={areaViews} today={nowInTimezone(ctx.timezone).date} />
      <LinksPanel
        self={{ type: "projeto", id: project.id }}
        linked={linked}
        options={noteOptions}
        types={["nota"]}
        title="Notas do projeto"
        action={<NewLinkedNote linkTo={{ type: "projeto", id: project.id }} areas={areaViews} />}
      />
    </div>
  );
}
