"use client";

import {
  CalendarPlus,
  Check,
  FolderInput,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { useMemo, useState } from "react";
import {
  deleteTaskAction,
  setTaskProjectAction,
  setTaskStatusAction,
} from "@/app/(app)/task-actions";
import { AreaDot } from "@/components/areas/area-ui";
import type { AreaView } from "@/components/calendar/types";
import type { TaskView } from "@/components/day/types";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverClose,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { Project } from "@/lib/db/schemas";
import {
  ENERGY_LABEL,
  formatShortDate,
  formatMinutes,
  PRIORITY_LABEL,
} from "@/lib/labels";
import { isIncomplete, remainingMinutes } from "@/lib/scheduler/fit";
import { diffDays, localPartsOf } from "@/lib/scheduler/time";
import { cn } from "@/lib/utils";
import { useOptimisticList } from "@/lib/client/use-optimistic-list";
import { FOLLOW_UP_LABEL, FOLLOW_UP_STATUSES, pendingDeps, stepsLabel, stepsProgress } from "@/lib/scheduler/follow-up";
import { AllocateDialog } from "./allocate-dialog";
import { DepsBadge, FollowUpBadge } from "./follow-up-badge";
import { StepChecklist } from "./step-checklist";
import { TaskFormDialog } from "./task-form-dialog";

type Tab = "fila" | "agendadas" | "concluidas";
type Sort = "prazo" | "prioridade" | "recentes";

export function TaskList({
  tasks: serverTasks,
  projects,
  areas,
  today,
}: {
  tasks: TaskView[];
  projects: Project[];
  areas: AreaView[];
  today: string;
}) {
  const [tab, setTab] = useState<Tab>("fila");
  const [theme, setTheme] = useState("todos");
  const [project, setProject] = useState("todos");
  const [situation, setSituation] = useState("todas");
  const [openSteps, setOpenSteps] = useState<string | null>(null);
  const [sort, setSort] = useState<Sort>("prazo");
  const [editing, setEditing] = useState<TaskView | null | "new">(null);
  const [allocating, setAllocating] = useState<TaskView | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  // Tarefas abertas nesta visita: o aviso "Liberada" some na hora.
  const [seen, setSeen] = useState<ReadonlySet<string>>(() => new Set());
  // Resposta imediata: concluir, voltar e excluir mudam a lista na hora (decisão 53).
  const { items: tasks, isPending, mutate } = useOptimisticList(serverTasks);

  const counts = useMemo(
    () => ({
      fila: tasks.filter((t) => t.status === "na_fila").length,
      agendadas: tasks.filter((t) => t.status === "agendada").length,
      concluidas: tasks.filter((t) => t.status === "concluida").length,
    }),
    [tasks],
  );

  const depOptions = useMemo(
    () =>
      tasks
        .filter((t) => t.status !== "cancelada")
        .map((t) => ({ id: t.id, title: t.title, projectName: t.projectName, done: t.status === "concluida" })),
    [tasks],
  );

  const shown = useMemo(() => {
    const status = {
      fila: "na_fila",
      agendadas: "agendada",
      concluidas: "concluida",
    }[tab];
    return tasks
      .filter((t) => t.status === status)
      .filter(
        (t) =>
          theme === "todos" ||
          (theme === "sem" ? t.areaId === null : t.areaId === theme),
      )
      .filter((t) => project === "todos" || t.projectId === project)
      .filter(
        (t) =>
          situation === "todas" ||
          (situation === "dependente" ? pendingDeps(t.dependsOn).length > 0 : t.followUpStatus === situation),
      )
      .sort((a, b) => {
        if (sort === "recentes") return b.queuedAt.localeCompare(a.queuedAt);
        if (sort === "prioridade")
          return (
            a.priority - b.priority ||
            (a.deadlineAt ?? "9").localeCompare(b.deadlineAt ?? "9")
          );
        return (
          (a.deadlineAt ?? "9").localeCompare(b.deadlineAt ?? "9") ||
          a.priority - b.priority
        );
      });
  }, [tasks, tab, theme, project, situation, sort]);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div
          className="flex rounded-md border p-0.5"
          role="tablist"
          aria-label="Situação"
        >
          {(["fila", "agendadas", "concluidas"] as const).map((t) => (
            <button
              key={t}
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={cn(
                "rounded px-3 py-1 text-sm",
                tab === t
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {
                {
                  fila: "Na fila",
                  agendadas: "Encaixadas",
                  concluidas: "Concluídas",
                }[t]
              }{" "}
              ({counts[t]})
            </button>
          ))}
        </div>
        <Button size="sm" className="ml-auto" onClick={() => setEditing("new")}>
          <Plus /> Nova tarefa
        </Button>
      </div>

      <div className="flex flex-wrap gap-2">
        <Select value={theme} onValueChange={setTheme}>
          <SelectTrigger size="sm" aria-label="Filtrar por área">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Todas as áreas</SelectItem>
            <SelectItem value="sem">Sem área</SelectItem>
            {areas.map((a) => (
              <SelectItem key={a.id} value={a.id}>
                {a.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={project} onValueChange={setProject}>
          <SelectTrigger size="sm" aria-label="Filtrar por projeto">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Todos os projetos</SelectItem>
            {projects.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {p.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={situation} onValueChange={setSituation}>
          <SelectTrigger size="sm" aria-label="Filtrar por situação">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="todas">Todas as situações</SelectItem>
            {FOLLOW_UP_STATUSES.map((st) => (
              <SelectItem key={st} value={st}>
                {FOLLOW_UP_LABEL[st]}
              </SelectItem>
            ))}
            <SelectItem value="dependente">Depende de outra</SelectItem>
          </SelectContent>
        </Select>
        <Select value={sort} onValueChange={(v) => setSort(v as Sort)}>
          <SelectTrigger size="sm" aria-label="Ordenar">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="prazo">Ordenar por prazo</SelectItem>
            <SelectItem value="prioridade">Ordenar por prioridade</SelectItem>
            <SelectItem value="recentes">Mais recentes</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {shown.length === 0 ? (
        <p className="rounded-lg border bg-card px-3 py-6 text-center text-sm text-muted-foreground">
          {tab === "fila"
            ? "A fila está vazia. Use “Capturar” (ou a tecla N) para guardar uma tarefa."
            : "Nada por aqui."}
        </p>
      ) : (
        <ul className="divide-y rounded-lg border bg-card">
          {shown.map((t) => {
            const days = t.deadlineAt
              ? diffDays(today, localPartsOf(t.deadlineAt).date)
              : null;
            const incomplete = isIncomplete(t);
            const progress = stepsProgress(t.steps);
            const stepsOpen = openSteps === t.id;
            return (
              <li
                key={t.id}
                className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm"
              >
                <span className="flex min-w-40 flex-1 items-center gap-2">
                  <AreaDot area={t.area} />
                  <span className="min-w-0">
                    <span className="block truncate font-medium">
                      {t.title}
                    </span>
                    {t.nextAction && t.status !== "concluida" && (
                      <span className="block truncate text-xs">
                        <span className="text-muted-foreground">Próxima ação: </span>
                        {t.nextAction}
                      </span>
                    )}
                    <span className="block truncate text-xs text-muted-foreground">
                      {[
                        t.area?.name ?? null,
                        t.projectName,
                        PRIORITY_LABEL[t.priority],
                        t.energyLevel
                          ? `energia ${ENERGY_LABEL[t.energyLevel].toLowerCase()}`
                          : null,
                        t.estimatedMin
                          ? t.doneMin
                            ? `faltam ${formatMinutes(remainingMinutes(t))}`
                            : formatMinutes(t.estimatedMin)
                          : null,
                        t.timesPostponed ? `voltou ${t.timesPostponed}x` : null,
                        t.plannedFor && t.status !== "concluida"
                          ? t.plannedFor === today
                            ? "no plano de hoje"
                            : `planejada p/ ${formatShortDate(t.plannedFor)}`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                </span>
                {t.status !== "concluida" && (
                  <FollowUpBadge
                    status={t.followUpStatus}
                    waitingFor={t.waitingFor}
                    followUpOn={t.followUpOn}
                    blockedReason={t.blockedReason}
                  />
                )}
                <DepsBadge task={seen.has(t.id) ? { ...t, releasedAt: null } : t} />
                {progress.total > 0 && (
                  <button
                    type="button"
                    aria-expanded={stepsOpen}
                    onClick={() => setOpenSteps(stepsOpen ? null : t.id)}
                    className={cn(
                      "rounded px-1.5 py-0.5 text-xs tabular-nums underline-offset-2 hover:underline",
                      progress.allDone ? "bg-broto/30 text-ink" : "bg-muted text-muted-foreground",
                    )}
                  >
                    {stepsLabel(progress)}
                  </button>
                )}
                {incomplete && t.status === "na_fila" && (
                  <span className="rounded border border-dashed px-1.5 py-0.5 text-xs text-muted-foreground">
                    a completar
                  </span>
                )}
                {days !== null && t.status !== "concluida" && (
                  <span
                    className={cn(
                      "rounded px-1.5 py-0.5 text-xs",
                      days <= 2
                        ? "bg-secondary border border-tema-casa/60 text-ink"
                        : "bg-muted text-muted-foreground",
                    )}
                  >
                    {days < 0
                      ? `prazo passou (${-days}d)`
                      : days === 0
                        ? "prazo hoje"
                        : `prazo em ${days}d`}
                  </span>
                )}
                <span className="flex items-center gap-0.5">
                  {t.status === "na_fila" && (
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label={`Planejar ${t.title}`}
                      title="Planejar para um dia"
                      onClick={() => setAllocating(t)}
                    >
                      <CalendarPlus />
                    </Button>
                  )}
                  {t.status !== "concluida" ? (
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label={`Concluir ${t.title}`}
                      title="Concluir"
                      disabled={isPending(t.id)}
                      onClick={() =>
                        mutate(
                          { id: t.id, change: { status: "concluida" } },
                          () =>
                            setTaskStatusAction({
                              taskId: t.id,
                              status: "concluida",
                            }),
                        )
                      }
                    >
                      <Check />
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={isPending(t.id)}
                      onClick={() =>
                        mutate(
                          { id: t.id, change: { status: "na_fila" } },
                          () =>
                            setTaskStatusAction({
                              taskId: t.id,
                              status: "na_fila",
                            }),
                        )
                      }
                    >
                      Reabrir
                    </Button>
                  )}
                  {t.status !== "concluida" && (
                    <Popover>
                      <PopoverTrigger asChild>
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          aria-label={`Mover ${t.title} para um projeto`}
                          title="Mover para projeto"
                          disabled={isPending(t.id)}
                        >
                          <FolderInput />
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent align="end" className="w-60 p-1.5">
                        <p className="px-2 py-1 text-xs font-semibold text-muted-foreground">
                          Mover para projeto
                        </p>
                        <ul className="grid max-h-64 overflow-y-auto">
                          {[
                            { id: null as string | null, name: "Sem projeto" },
                            ...projects
                              .filter((p) => !p.archived)
                              .map((p) => ({
                                id: p.id as string | null,
                                name: p.name,
                              })),
                          ].map((p) => (
                            <li key={p.id ?? "none"}>
                              <PopoverClose asChild>
                                <button
                                  type="button"
                                  disabled={p.id === t.projectId}
                                  onClick={() =>
                                    mutate(
                                      {
                                        id: t.id,
                                        change: {
                                          projectId: p.id,
                                          projectName: p.id ? p.name : null,
                                        },
                                      },
                                      () =>
                                        setTaskProjectAction({
                                          taskId: t.id,
                                          projectId: p.id,
                                        }),
                                    )
                                  }
                                  className={cn(
                                    "w-full truncate rounded-md px-2 py-1.5 text-left text-sm hover:bg-secondary disabled:opacity-50",
                                    p.id === null && "text-muted-foreground",
                                  )}
                                >
                                  {p.id === t.projectId
                                    ? `${p.name} (atual)`
                                    : p.name}
                                </button>
                              </PopoverClose>
                            </li>
                          ))}
                        </ul>
                      </PopoverContent>
                    </Popover>
                  )}
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label={`Editar ${t.title}`}
                    title="Editar"
                    onClick={() => {
                      if (t.releasedAt) setSeen((prev) => new Set(prev).add(t.id));
                      setEditing(t);
                    }}
                  >
                    <Pencil />
                  </Button>
                  {confirmDelete === t.id ? (
                    <Button
                      size="sm"
                      variant="destructive"
                      disabled={isPending(t.id)}
                      onClick={() =>
                        mutate(
                          { id: t.id, remove: true },
                          () => deleteTaskAction({ taskId: t.id }),
                          "Tarefa excluída.",
                        )
                      }
                    >
                      Excluir?
                    </Button>
                  ) : (
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label={`Excluir ${t.title}`}
                      title="Excluir"
                      onClick={() => setConfirmDelete(t.id)}
                    >
                      <Trash2 />
                    </Button>
                  )}
                </span>
                {stepsOpen && (
                  <StepChecklist
                    className="basis-full pb-1 pl-5"
                    taskId={t.id}
                    taskTitle={t.title}
                    steps={t.steps}
                  />
                )}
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
        areas={areas}
        depOptions={depOptions}
      />
      <AllocateDialog
        key={allocating?.id ?? "none"}
        task={allocating}
        today={today}
        onClose={() => setAllocating(null)}
      />
    </div>
  );
}
