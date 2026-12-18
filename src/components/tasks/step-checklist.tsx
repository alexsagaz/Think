"use client";

/**
 * Etapas da tarefa (decisão 83): marcar sem abrir a tarefa e, no Foco,
 * acrescentar e remover. Concluir a última etapa só sugere concluir a tarefa.
 */
import { X } from "lucide-react";
import { startTransition, useOptimistic, useState } from "react";
import { toast } from "sonner";
import { addStepAction, deleteStepAction, setTaskStatusAction, toggleStepAction } from "@/app/(app)/task-actions";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { formatMinutes } from "@/lib/labels";
import { MAX_STEPS, nextOpenStep, type TaskStep } from "@/lib/scheduler/follow-up";
import { cn } from "@/lib/utils";

/** Sugere concluir a tarefa quando a última etapa é marcada. Nunca conclui sozinha. */
export function suggestConclude(taskId: string, taskTitle: string) {
  toast("Todas as etapas feitas. Concluir a tarefa?", {
    description: taskTitle,
    duration: 10_000,
    action: {
      label: "Concluir",
      onClick: () =>
        startTransition(async () => {
          const r = await setTaskStatusAction({ taskId, status: "concluida" });
          if (r.ok) toast.success(r.message ?? "Tarefa concluída.");
          else toast.error(r.error ?? "Não foi possível concluir.");
        }),
    },
  });
}

type Patch = { type: "done"; id: string; done: boolean } | { type: "add"; step: TaskStep } | { type: "remove"; id: string };

function reduce(steps: TaskStep[], p: Patch): TaskStep[] {
  switch (p.type) {
    case "done":
      return steps.map((s) => (s.id === p.id ? { ...s, done: p.done } : s));
    case "add":
      return [...steps, p.step];
    case "remove":
      return steps.filter((s) => s.id !== p.id);
  }
}

export function StepChecklist({
  taskId,
  taskTitle,
  steps: serverSteps,
  editable = false,
  showNext = false,
  className,
}: {
  taskId: string;
  taskTitle: string;
  steps: TaskStep[];
  /** Acrescentar e remover (Foco). Na lista, só marcar. */
  editable?: boolean;
  /** Destaca a próxima etapa aberta (Foco). */
  showNext?: boolean;
  className?: string;
}) {
  const [steps, apply] = useOptimistic(serverSteps, reduce);
  const [text, setText] = useState("");
  const next = showNext ? nextOpenStep(steps) : null;

  const toggle = (s: TaskStep, done: boolean) =>
    startTransition(async () => {
      apply({ type: "done", id: s.id, done });
      const r = await toggleStepAction({ stepId: s.id, done });
      if (!r.ok) toast.error(r.error);
      else if (done && r.allDone) suggestConclude(taskId, taskTitle);
    });

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const title = text.trim();
    if (!title || steps.length >= MAX_STEPS) return;
    setText("");
    startTransition(async () => {
      apply({ type: "add", step: { id: `novo-${Date.now()}`, title, estimatedMin: null, done: false, position: 999 } });
      const r = await addStepAction({ taskId, title });
      if (!r.ok) toast.error(r.error ?? "Não foi possível acrescentar a etapa.");
    });
  };

  const remove = (s: TaskStep) =>
    startTransition(async () => {
      apply({ type: "remove", id: s.id });
      const r = await deleteStepAction({ stepId: s.id });
      if (!r.ok) toast.error(r.error ?? "Não foi possível remover a etapa.");
    });

  return (
    <div className={cn("grid gap-2", className)}>
      {next && (
        <p className="rounded-xl bg-muted/60 px-3 py-2 text-sm">
          <span className="text-muted-foreground">Próxima etapa: </span>
          <span className="font-medium">{next.title}</span>
          {next.estimatedMin != null && <span className="text-muted-foreground"> · {formatMinutes(next.estimatedMin)}</span>}
        </p>
      )}
      {steps.length > 0 && (
        <ul className="grid gap-1">
          {steps.map((s) => {
            const pending = s.id.startsWith("novo-");
            return (
              <li key={s.id} className="flex items-center gap-2 text-sm">
                <Checkbox checked={s.done} disabled={pending} onCheckedChange={(c) => toggle(s, c === true)} aria-label={`Feita: ${s.title}`} />
                <span className={cn("min-w-0 flex-1 break-words", s.done && "text-muted-foreground line-through")}>{s.title}</span>
                {s.estimatedMin != null && <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{formatMinutes(s.estimatedMin)}</span>}
                {editable && (
                  <Button size="icon-xs" variant="ghost" disabled={pending} aria-label={`Remover ${s.title}`} onClick={() => remove(s)}>
                    <X />
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {editable && steps.length < MAX_STEPS && (
        <form onSubmit={add} className="flex gap-2">
          <Input value={text} maxLength={200} onChange={(e) => setText(e.target.value)} placeholder="Acrescentar etapa (Enter)" aria-label="Nova etapa" />
          <Button type="submit" variant="outline" disabled={!text.trim()}>
            Acrescentar
          </Button>
        </form>
      )}
    </div>
  );
}
