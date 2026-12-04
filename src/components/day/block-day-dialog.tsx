"use client";

import { Plus, Trash2, X } from "lucide-react";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { allocateTaskAction, getBlockSuggestionsAction, saveBlockPlanAction, unallocateAction, type BlockSuggestions } from "@/app/(app)/day-actions";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ENERGY_LABEL, formatLongDate, formatMinutes, THEME_LABEL } from "@/lib/labels";
import { formatHHMM, localPartsOf } from "@/lib/scheduler/time";
import type { ChecklistStep } from "@/lib/scheduler/types";
import { OutcomeControl } from "./outcome-control";
import type { BlockPlanView, TaskView } from "./types";

function TaskLine({ t }: { t: TaskView }) {
  return (
    <span className="min-w-0">
      <span className="block truncate font-medium">{t.title}</span>
      <span className="block truncate text-xs text-muted-foreground">
        {[t.estimatedMin ? formatMinutes(t.estimatedMin) : null, t.energyLevel ? `energia ${ENERGY_LABEL[t.energyLevel].toLowerCase()}` : null, t.projectName, t.deadlineAt ? `prazo ${localPartsOf(t.deadlineAt).date.slice(8, 10)}/${localPartsOf(t.deadlineAt).date.slice(5, 7)}` : null]
          .filter(Boolean)
          .join(" · ")}
      </span>
    </span>
  );
}

export function BlockDayDialog({
  open,
  onOpenChange,
  plan,
  onEditTemplate,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  plan: BlockPlanView | null;
  onEditTemplate?: () => void;
}) {
  const [focus, setFocus] = useState("");
  const [steps, setSteps] = useState<ChecklistStep[]>([]);
  const [newStep, setNewStep] = useState("");
  const [sugs, setSugs] = useState<BlockSuggestions | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [confirm, setConfirm] = useState<{ taskId: string; warnings: string[] } | null>(null);
  const [pending, start] = useTransition();

  const block = plan?.block;
  const accepts = Boolean(block?.acceptsTasks);

  useEffect(() => {
    if (!open || !plan) return;
    setFocus(plan.focus ?? "");
    setSteps(plan.checklist);
    setNewStep("");
    setConfirm(null);
    setShowAll(false);
    setSugs(null);
    if (plan.block.acceptsTasks) {
      getBlockSuggestionsAction({ blockId: plan.block.id, date: plan.date }).then((r) => {
        if (r.ok) setSugs(r.data);
      });
    }
    // Reinicia só ao abrir ou trocar de bloco/data (não a cada atualização dos dados).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, plan?.block.id, plan?.date]);

  if (!plan || !block) return null;

  const savePlan = (nextSteps = steps) =>
    start(async () => {
      const r = await saveBlockPlanAction({ blockId: block.id, date: plan.date, focus, checklist: nextSteps });
      if (r.ok) toast.success(r.message ?? "Salvo.");
      else toast.error(r.error ?? "Não foi possível salvar.");
    });

  const allocate = (taskId: string, force = false) =>
    start(async () => {
      const r = await allocateTaskAction({ taskId, blockId: block.id, date: plan.date }, force);
      if (r.ok) {
        toast.success(r.message ?? "Encaixada.");
        setConfirm(null);
        const s = await getBlockSuggestionsAction({ blockId: block.id, date: plan.date });
        if (s.ok) setSugs(s.data);
      } else if (r.warnings) setConfirm({ taskId, warnings: r.warnings });
      else toast.error(r.error ?? "Não foi possível encaixar.");
    });

  const remove = (itemId: string) =>
    start(async () => {
      const r = await unallocateAction({ itemId });
      if (r.ok) toast.success(r.message ?? "Removido.");
      else toast.error(r.error ?? "Não foi possível remover.");
    });

  const addStep = () => {
    const text = newStep.trim();
    if (!text || steps.length >= 4) return;
    setSteps([...steps, { text, done: false }]);
    setNewStep("");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{block.title}</DialogTitle>
          <DialogDescription>
            {formatLongDate(plan.date)} · {formatHHMM(block.start)}–{formatHHMM(block.end)}
            {block.theme ? ` · ${THEME_LABEL[block.theme]}` : ""}
            {accepts ? ` · ${formatMinutes(plan.freeMinutes)} livres` : ""}
          </DialogDescription>
        </DialogHeader>

        {(accepts || block.isHabit) && (
          <div className="flex items-center justify-between gap-2 rounded-md border bg-muted/40 px-3 py-2 text-sm">
            <span>Como foi este bloco?</span>
            <OutcomeControl target={{ kind: "block", blockId: block.id, date: plan.date }} status={plan.instanceStatus} />
          </div>
        )}

        {accepts && (
          <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
            <div className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
              <Label htmlFor="foco">O que vou fazer neste bloco</Label>
              <Input id="foco" value={focus} maxLength={300} placeholder="Ex.: terminar a barra do bordado" onChange={(e) => setFocus(e.target.value)} />
            </div>

            <div className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
              <span className="text-sm font-medium">Passos (2 a 4 ajudam a começar)</span>
              <ul className="grid grid-cols-[minmax(0,1fr)] gap-1">
                {steps.map((s, i) => (
                  <li key={i} className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={s.done}
                      onCheckedChange={(c) => setSteps(steps.map((x, j) => (j === i ? { ...x, done: c === true } : x)))}
                      aria-label={`Passo ${i + 1} feito`}
                    />
                    <span className={s.done ? "flex-1 text-muted-foreground line-through" : "flex-1"}>{s.text}</span>
                    <Button type="button" size="icon-xs" variant="ghost" aria-label="Remover passo" onClick={() => setSteps(steps.filter((_, j) => j !== i))}>
                      <X />
                    </Button>
                  </li>
                ))}
              </ul>
              {steps.length < 4 && (
                <div className="flex gap-2">
                  <Input value={newStep} maxLength={140} placeholder="Novo passo" onChange={(e) => setNewStep(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addStep())} />
                  <Button type="button" variant="outline" size="sm" onClick={addStep}>
                    <Plus /> Passo
                  </Button>
                </div>
              )}
              <div>
                <Button type="button" size="sm" disabled={pending} onClick={() => savePlan()}>
                  Salvar plano
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
              <span className="text-sm font-medium">Encaixado neste dia</span>
              {plan.children.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nada encaixado ainda.</p>
              ) : (
                <ul className="grid grid-cols-[minmax(0,1fr)] gap-1">
                  {plan.children.map((c) => (
                    <li key={c.id} className="flex flex-wrap items-center gap-2 rounded-md border px-2 py-1.5 text-sm">
                      <span className="w-24 shrink-0 tabular-nums text-xs text-muted-foreground">
                        {formatHHMM(c.start)}–{formatHHMM(c.end)}
                      </span>
                      <span className="min-w-0 flex-1 truncate">{c.title}</span>
                      <OutcomeControl target={{ kind: "item", itemId: c.id }} status={c.status} compact />
                      {c.status === "planejado" && (
                        <Button type="button" size="icon-xs" variant="ghost" aria-label={`Remover ${c.title}`} onClick={() => remove(c.id)}>
                          <Trash2 />
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
              <span className="text-sm font-medium">Encaixar da fila</span>
              {confirm && (
                <div role="alert" className="rounded-md border border-tema-casa/60 bg-secondary p-2 text-sm text-ink">
                  <p>Esta tarefa {confirm.warnings.join("; ")}.</p>
                  <div className="mt-2 flex gap-2">
                    <Button size="xs" onClick={() => allocate(confirm.taskId, true)} disabled={pending}>
                      Encaixar mesmo assim
                    </Button>
                    <Button size="xs" variant="ghost" onClick={() => setConfirm(null)}>
                      Cancelar
                    </Button>
                  </div>
                </div>
              )}
              {!sugs ? (
                <p className="text-sm text-muted-foreground">Carregando sugestões…</p>
              ) : (
                <>
                  {sugs.suggested.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma tarefa da fila combina com este bloco agora.</p>}
                  <ul className="grid grid-cols-[minmax(0,1fr)] gap-1">
                    {sugs.suggested.map((t) => (
                      <li key={t.id} className="flex items-center gap-2 rounded-md border px-2 py-1.5 text-sm">
                        <TaskLine t={t} />
                        <Button className="ml-auto" size="xs" variant="outline" disabled={pending} onClick={() => allocate(t.id)}>
                          Encaixar
                        </Button>
                      </li>
                    ))}
                  </ul>
                  {sugs.others.length > 0 && (
                    <button type="button" className="justify-self-start text-xs text-muted-foreground underline underline-offset-2" onClick={() => setShowAll(!showAll)}>
                      {showAll ? "Esconder outras tarefas" : `Ver outras ${sugs.others.length} tarefas da fila`}
                    </button>
                  )}
                  {showAll && (
                    <ul className="grid grid-cols-[minmax(0,1fr)] gap-1">
                      {sugs.others.map(({ task, issues }) => (
                        <li key={task.id} className="flex items-center gap-2 rounded-md border border-dashed px-2 py-1.5 text-sm">
                          <span className="min-w-0">
                            <TaskLine t={task} />
                            <span className="block text-xs text-muted-foreground italic">{issues.join("; ")}</span>
                          </span>
                          <Button className="ml-auto" size="xs" variant="ghost" disabled={pending} onClick={() => allocate(task.id)}>
                            Encaixar
                          </Button>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              )}
            </div>
          </div>
        )}

        <DialogFooter className="gap-2 sm:justify-between">
          {onEditTemplate ? (
            <Button type="button" variant="ghost" size="sm" onClick={onEditTemplate}>
              Editar o modelo deste bloco
            </Button>
          ) : (
            <span />
          )}
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Fechar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
