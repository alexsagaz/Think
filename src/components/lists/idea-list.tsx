"use client";

import { Archive, FolderPlus, ListTodo, Plus } from "lucide-react";
import { useState } from "react";
import { useOptimisticList } from "@/lib/client/use-optimistic-list";
import { setIdeaStatusAction } from "@/app/(app)/capture-actions";
import { AreaTag } from "@/components/areas/area-ui";
import type { AreaView } from "@/components/calendar/types";
import { IdeaFormDialog } from "@/components/capture/idea-form-dialog";
import { ProjectFormDialog } from "@/components/capture/project-form-dialog";
import { TaskFormDialog } from "@/components/tasks/task-form-dialog";
import { Button } from "@/components/ui/button";
import type { Idea } from "@/lib/db/capture";
import type { Project } from "@/lib/db/schemas";

export function IdeaList({ ideas: serverIdeas, areas, projects }: { ideas: Idea[]; areas: AreaView[]; projects: Project[] }) {
  const [adding, setAdding] = useState(false);
  const [converting, setConverting] = useState<{ idea: Idea; to: "tarefa" | "projeto" } | null>(null);
  const [filter, setFilter] = useState("todas");
  // Arquivar e converter respondem na hora (decisão 53).
  const { items: ideas, isPending, mutate } = useOptimisticList(serverIdeas);

  const mark = (id: string, status: "virou_tarefa" | "virou_projeto" | "arquivada") =>
    mutate({ id, remove: true }, () => setIdeaStatusAction({ id, status }), status === "arquivada" ? "Arquivada." : undefined);

  const shown = ideas.filter((i) => filter === "todas" || i.areaId === filter);
  const areaOf = (id: string | null) => areas.find((a) => a.id === id) ?? null;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1 text-sm">
          {[{ id: "todas", name: "Todas" }, ...areas].map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => setFilter(a.id)}
              className={`rounded-full border px-2.5 py-0.5 ${filter === a.id ? "border-ink bg-secondary" : "text-muted-foreground"}`}
            >
              {a.name}
            </button>
          ))}
        </div>
        <Button size="sm" variant="outline" className="ml-auto" onClick={() => setAdding(true)}>
          <Plus /> Nova ideia
        </Button>
      </div>
      {shown.length === 0 ? (
        <p className="rounded-lg border bg-card px-3 py-6 text-center text-sm text-muted-foreground">Nenhuma ideia guardada.</p>
      ) : (
        <ul className="grid grid-cols-[minmax(0,1fr)] rounded-lg border bg-card px-3 sm:px-4">
          {shown.map((i) => (
            <li key={i.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 text-sm rule-dotted last:border-b-0">
              <span className="min-w-0 flex-1">
                <span className="block break-words font-medium">{i.title}</span>
                {i.notes && <span className="block truncate text-xs text-muted-foreground">{i.notes}</span>}
                <AreaTag area={areaOf(i.areaId)} />
              </span>
              <span className="flex gap-0.5">
                <Button size="icon-sm" variant="ghost" title="Virar tarefa" aria-label={`Transformar ${i.title} em tarefa`} onClick={() => setConverting({ idea: i, to: "tarefa" })}>
                  <ListTodo />
                </Button>
                <Button size="icon-sm" variant="ghost" title="Virar projeto" aria-label={`Transformar ${i.title} em projeto`} onClick={() => setConverting({ idea: i, to: "projeto" })}>
                  <FolderPlus />
                </Button>
                <Button size="icon-sm" variant="ghost" title="Arquivar" aria-label={`Arquivar ${i.title}`} disabled={isPending(i.id)} onClick={() => mark(i.id, "arquivada")}>
                  <Archive />
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}
      <IdeaFormDialog open={adding} onOpenChange={setAdding} areas={areas} />
      <TaskFormDialog
        open={converting?.to === "tarefa"}
        onOpenChange={(o) => {
          if (!o && converting) mark(converting.idea.id, "virou_tarefa");
          if (!o) setConverting(null);
        }}
        task={null}
        projects={projects}
        areas={areas}
        initialTitle={converting?.idea.title ?? ""}
      />
      <ProjectFormDialog
        open={converting?.to === "projeto"}
        onOpenChange={(o) => {
          if (!o && converting) mark(converting.idea.id, "virou_projeto");
          if (!o) setConverting(null);
        }}
        areas={areas}
        initialName={converting?.idea.title.slice(0, 80) ?? ""}
      />
    </div>
  );
}
