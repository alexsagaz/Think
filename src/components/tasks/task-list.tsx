"use client";

import { CalendarPlus, Check, Pencil, Plus, Trash2 } from "lucide-react";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { deleteTaskAction, setTaskStatusAction } from "@/app/(app)/task-actions";
import { THEME_CLASSES } from "@/components/calendar/block-style";
import type { TaskView } from "@/components/day/types";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { Project } from "@/lib/db/schemas";
import { ENERGY_LABEL, formatMinutes, PRIORITY_LABEL, THEME_LABEL } from "@/lib/labels";
import { isIncomplete, remainingMinutes } from "@/lib/scheduler/fit";
import { diffDays } from "@/lib/scheduler/time";
import { THEMES } from "@/lib/scheduler/types";
import { cn } from "@/lib/utils";
import { AllocateDialog } from "./allocate-dialog";
import { TaskFormDialog } from "./task-form-dialog";

type Tab = "fila" | "agendadas" | "concluidas";
type Sort = "prazo" | "prioridade" | "recentes";

export function TaskList({ tasks, projects, today }: { tasks: TaskView[]; projects: Project[]; today: string }) {
  const [tab, setTab] = useState<Tab>("fila");
  const [theme, setTheme] = useState("todos");
  const [project, setProject] = useState("todos");
  const [sort, setSort] = useState<Sort>("prazo");
  const [editing, setEditing] = useState<TaskView | null | "new">(null);
  const [allocating, setAllocating] = useState<TaskView | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const counts = useMemo(
    () => ({
      fila: tasks.filter((t) => t.status === "na_fila").length,
      agendadas: tasks.filter((t) => t.status === "agendada").length,
      concluidas: tasks.filter((t) => t.status === "concluida").length,
    }),
    [tasks],
  );

  const shown = useMemo(() => {
    const status = { fila: "na_fila", agendadas: "agendada", concluidas: "concluida" }[tab];
    return tasks
      .filter((t) => t.status === status)
      .filter((t) => theme === "todos" || (theme === "sem" ? t.theme === null : t.theme === theme))
      .filter((t) => project === "todos" || t.projectId === project)
      .sort((a, b) => {
        if (sort === "recentes") return b.queuedAt.localeCompare(a.queuedAt);
        if (sort === "prioridade") return a.priority - b.priority || (a.deadlineAt ?? "9").localeCompare(b.deadlineAt ?? "9");
        return (a.deadlineAt ?? "9").localeCompare(b.deadlineAt ?? "9") || a.priority - b.priority;
      });
  }, [tasks, tab, theme, project, sort]);

  const act = (fn: () => Promise<{ ok: boolean; message?: string; error?: string }>) =>
    start(async () => {
      const r = await fn();
      if (r.ok) toast.success(r.message ?? "Feito.");
      else toast.error(r.error ?? "Não foi possível concluir.");
    });

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-md border p-0.5" role="tablist" aria-label="Situação">
          {(["fila", "agendadas", "concluidas"] as const).map((t) => (
            <button
              key={t}
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={cn("rounded px-3 py-1 text-sm", tab === t ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}
            >
              {{ fila: "Na fila", agendadas: "Encaixadas", concluidas: "Concluídas" }[t]} ({counts[t]})
            </button>
          ))}
        </div>
        <Button size="sm" className="ml-auto" onClick={() => setEditing("new")}>
          <Plus /> Nova tarefa
        </Button>
      </div>

      <div className="flex flex-wrap gap-2">
        <Select value={theme} onValueChange={setTheme}>
          <SelectTrigger size="sm" aria-label="Filtrar por tema"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Todos os temas</SelectItem>
            <SelectItem value="sem">Sem tema</SelectItem>
            {THEMES.map((t) => <SelectItem key={t} value={t}>{THEME_LABEL[t]}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={project} onValueChange={setProject}>
          <SelectTrigger size="sm" aria-label="Filtrar por projeto"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Todos os projetos</SelectItem>
            {projects.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={sort} onValueChange={(v) => setSort(v as Sort)}>
          <SelectTrigger size="sm" aria-label="Ordenar"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="prazo">Ordenar por prazo</SelectItem>
            <SelectItem value="prioridade">Ordenar por prioridade</SelectItem>
            <SelectItem value="recentes">Mais recentes</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {shown.length === 0 ? (
        <p className="rounded-lg border bg-card px-3 py-6 text-center text-sm text-muted-foreground">
          {tab === "fila" ? "A fila está vazia. Use “Capturar” (ou a tecla N) para guardar uma tarefa." : "Nada por aqui."}
        </p>
      ) : (
        <ul className="divide-y rounded-lg border bg-card">
          {shown.map((t) => {
            const days = t.deadlineAt ? diffDays(today, t.deadlineAt.slice(0, 10)) : null;
            const incomplete = isIncomplete(t);
            return (
              <li key={t.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm">
                <span className="flex min-w-0 flex-1 items-center gap-2">
                  {t.theme && <span className={cn("size-2.5 shrink-0 rounded-full", THEME_CLASSES[t.theme].dot)} aria-hidden />}
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{t.title}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {[
                        t.theme ? THEME_LABEL[t.theme] : null,
                        t.projectName,
                        PRIORITY_LABEL[t.priority],
                        t.energyLevel ? `energia ${ENERGY_LABEL[t.energyLevel].toLowerCase()}` : null,
                        t.estimatedMin ? (t.doneMin ? `faltam ${formatMinutes(remainingMinutes(t))}` : formatMinutes(t.estimatedMin)) : null,
                        t.timesPostponed ? `voltou ${t.timesPostponed}x` : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                </span>
                {incomplete && t.status === "na_fila" && <span className="rounded border border-dashed px-1.5 py-0.5 text-xs text-muted-foreground">a completar</span>}
                {days !== null && t.status !== "concluida" && (
                  <span className={cn("rounded px-1.5 py-0.5 text-xs", days <= 2 ? "bg-secondary border border-tema-casa/60 text-ink" : "bg-muted text-muted-foreground")}>
                    {days < 0 ? `prazo passou (${-days}d)` : days === 0 ? "prazo hoje" : `prazo em ${days}d`}
                  </span>
                )}
                <span className="flex items-center gap-0.5">
                  {t.status === "na_fila" && (
                    <Button size="icon-sm" variant="ghost" aria-label={`Encaixar ${t.title}`} title="Encaixar num bloco" onClick={() => setAllocating(t)}>
                      <CalendarPlus />
                    </Button>
                  )}
                  {t.status !== "concluida" ? (
                    <Button size="icon-sm" variant="ghost" aria-label={`Concluir ${t.title}`} title="Concluir" disabled={pending} onClick={() => act(() => setTaskStatusAction({ taskId: t.id, status: "concluida" }))}>
                      <Check />
                    </Button>
                  ) : (
                    <Button size="sm" variant="ghost" disabled={pending} onClick={() => act(() => setTaskStatusAction({ taskId: t.id, status: "na_fila" }))}>
                      Reabrir
                    </Button>
                  )}
                  <Button size="icon-sm" variant="ghost" aria-label={`Editar ${t.title}`} title="Editar" onClick={() => setEditing(t)}>
                    <Pencil />
                  </Button>
                  {confirmDelete === t.id ? (
                    <Button size="sm" variant="destructive" disabled={pending} onClick={() => act(() => deleteTaskAction({ taskId: t.id }))}>
                      Excluir?
                    </Button>
                  ) : (
                    <Button size="icon-sm" variant="ghost" aria-label={`Excluir ${t.title}`} title="Excluir" onClick={() => setConfirmDelete(t.id)}>
                      <Trash2 />
                    </Button>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}

      <TaskFormDialog
        open={editing !== null}
        onOpenChange={(o) => !o && setEditing(null)}
        task={editing === "new" ? null : editing}
        projects={projects}
      />
      <AllocateDialog task={allocating} today={today} onClose={() => setAllocating(null)} />
    </div>
  );
}
