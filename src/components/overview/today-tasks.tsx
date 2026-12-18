"use client";

import { Check, ListChecks } from "lucide-react";
import Link from "next/link";
import { startTransition, useOptimistic } from "react";
import { toast } from "sonner";
import { setTaskStatusAction } from "@/app/(app)/task-actions";
import { formatMinutes } from "@/lib/labels";
import { cn } from "@/lib/utils";

export interface TodayTaskView {
  id: string;
  title: string;
  estimatedMin: number | null;
  done: boolean;
}

/** Tarefas do plano de hoje, com marcar feito (o planejamento fica no Hoje). */
export function TodayTasks({ tasks, max = 6 }: { tasks: TodayTaskView[]; max?: number }) {
  const [shown, apply] = useOptimistic(tasks, (list: TodayTaskView[], p: { id: string; done: boolean }) => list.map((t) => (t.id === p.id ? { ...t, done: p.done } : t)));
  const toggle = (t: TodayTaskView) =>
    startTransition(async () => {
      apply({ id: t.id, done: !t.done });
      const r = await setTaskStatusAction({ taskId: t.id, status: t.done ? "na_fila" : "concluida" });
      if (!r.ok) toast.error(r.error ?? "Não foi possível salvar. A tela voltou ao estado anterior.");
      else if (!t.done) toast.success("Feito!");
    });
  const doneCount = shown.filter((t) => t.done).length;

  return (
    <section aria-labelledby="tarefas-hoje" className="grid grid-cols-[minmax(0,1fr)] content-start gap-3 rounded-3xl bg-card p-4 ring-1 ring-rule sm:p-5">
      <div className="flex items-center gap-2">
        <h2 id="tarefas-hoje" className="flex items-center gap-2 text-xl">
          <ListChecks className="size-5" aria-hidden /> Tarefas de hoje
        </h2>
        {shown.length > 0 && (
          <span className="text-sm text-muted-foreground tabular-nums">
            {doneCount}/{shown.length}
          </span>
        )}
        <Link href="/hoje" className="ml-auto text-sm underline decoration-framboesa underline-offset-2">
          planejar
        </Link>
      </div>
      {shown.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nada planejado para hoje. Escolha o que cabe no Hoje.</p>
      ) : (
        <ul className="grid grid-cols-[minmax(0,1fr)] gap-1">
          {shown.slice(0, max).map((t) => (
            <li key={t.id} className="flex items-center gap-3 rounded-2xl px-1 py-1">
              <button
                type="button"
                onClick={() => toggle(t)}
                aria-pressed={t.done}
                aria-label={t.done ? `Desfazer: ${t.title}` : `Concluir: ${t.title}`}
                className={cn(
                  "grid size-7 shrink-0 place-items-center rounded-full border-2 border-oliva-profundo transition-colors",
                  t.done && "animate-[bloom_.35s_ease-out] border-chiclete bg-chiclete",
                )}
              >
                {t.done && <Check className="size-4" aria-hidden />}
              </button>
              <span className={cn("min-w-0 flex-1 text-sm break-words", t.done && "text-muted-foreground line-through")}>{t.title}</span>
              {t.estimatedMin ? <span className="shrink-0 rounded-full bg-soft px-2 py-0.5 text-xs font-semibold tabular-nums">{formatMinutes(t.estimatedMin)}</span> : null}
            </li>
          ))}
        </ul>
      )}
      {shown.length > max && (
        <Link href="/hoje" className="text-sm text-muted-foreground underline underline-offset-2">
          e mais {shown.length - max} no Hoje
        </Link>
      )}
    </section>
  );
}
