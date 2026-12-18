"use client";

import { CalendarPlus } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { updateProjectAction } from "@/app/(app)/capture-actions";
import { saveTaskAction, setTaskStatusAction } from "@/app/(app)/task-actions";
import { AreaSelect } from "@/components/areas/area-ui";
import { ColorPicker } from "@/components/areas/color-picker";
import type { AreaView } from "@/components/calendar/types";
import type { TaskView } from "@/components/day/types";
import { AllocateDialog } from "@/components/tasks/allocate-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { Project } from "@/lib/db/schemas";
import { DepsBadge, FollowUpBadge } from "@/components/tasks/follow-up-badge";
import { stepsLabel, stepsProgress } from "@/lib/scheduler/follow-up";
import { formatMinutes } from "@/lib/labels";

const STATUS = { ideia: "Ideia", ativo: "Ativo", pausado: "Pausado", concluido: "Concluído" } as const;

export function ProjectDetail({ project, steps, areas, today }: { project: Project; steps: TaskView[]; areas: AreaView[]; today: string }) {
  const [form, setForm] = useState({
    name: project.name,
    areaId: project.areaId,
    status: project.status,
    goal: project.goal ?? "",
    notes: project.notes ?? "",
    color: project.color as string | null,
  });
  const [newStep, setNewStep] = useState("");
  const [allocating, setAllocating] = useState<TaskView | null>(null);
  const [pending, start] = useTransition();
  const done = steps.filter((s) => s.status === "concluida").length;

  const save = () =>
    start(async () => {
      const r = await updateProjectAction({ id: project.id, ...form });
      if (r.ok) toast.success(r.message ?? "Salvo.");
      else toast.error(r.error ?? "Não foi possível salvar.");
    });
  const addStep = () =>
    start(async () => {
      const r = await saveTaskAction({ title: newStep, projectId: project.id, areaId: form.areaId });
      if (r.ok) setNewStep("");
      else toast.error(r.error ?? "Não foi possível adicionar.");
    });
  const toggle = (t: TaskView, c: boolean) =>
    start(async () => {
      const r = await setTaskStatusAction({ taskId: t.id, status: c ? "concluida" : "na_fila" });
      if (!r.ok) toast.error(r.error ?? "Não foi possível atualizar.");
    });

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <section className="grid gap-3 rounded-lg border bg-card p-4">
        <div className="grid gap-1.5">
          <Label htmlFor="p-nome">Nome</Label>
          <Input id="p-nome" className="font-serif text-lg" maxLength={80} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="grid gap-1.5">
            <Label>Cor</Label>
            <ColorPicker value={form.color} onChange={(c) => setForm({ ...form, color: c })} allowNone noneLabel="Cor da área" />
          </div>
          <div className="grid gap-1.5">
            <Label>Área</Label>
            <AreaSelect areas={areas} value={form.areaId} onChange={(v) => setForm({ ...form, areaId: v })} />
          </div>
          <div className="grid gap-1.5">
            <Label>Status</Label>
            <Select value={form.status} onValueChange={(v) => setForm({ ...form, status: v as Project["status"] })}>
              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                {(Object.keys(STATUS) as (keyof typeof STATUS)[]).map((k) => <SelectItem key={k} value={k}>{STATUS[k]}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="p-obj">Objetivo</Label>
          <Input id="p-obj" maxLength={500} value={form.goal} onChange={(e) => setForm({ ...form, goal: e.target.value })} placeholder="Como vou saber que terminou?" />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="p-notas">Notas</Label>
          <Textarea id="p-notas" rows={4} maxLength={4000} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
        </div>
        <div>
          <Button onClick={save} disabled={pending || !form.name.trim()}>Salvar projeto</Button>
        </div>
      </section>

      <section className="grid grid-cols-[minmax(0,1fr)] gap-2" aria-labelledby="passos">
        <div className="flex items-baseline justify-between">
          <h2 id="passos" className="text-xl">Passos</h2>
          <span className="text-sm tabular-nums text-muted-foreground">{done}/{steps.length} feitos</span>
        </div>
        <ul className="grid grid-cols-[minmax(0,1fr)] rounded-lg border bg-card px-3 sm:px-4">
          {steps.map((s) => (
            <li key={s.id} className="flex items-center gap-3 py-2 text-sm rule-dotted last:border-b-0">
              <Checkbox checked={s.status === "concluida"} disabled={pending} onCheckedChange={(c) => toggle(s, c === true)} aria-label={`Feito: ${s.title}`} />
              <span className={`min-w-0 flex-1 truncate ${s.status === "concluida" ? "text-muted-foreground line-through" : ""}`}>{s.title}</span>
              {s.status === "agendada" && <span className="text-xs italic text-muted-foreground">encaixado</span>}
              {s.status !== "concluida" && <FollowUpBadge status={s.followUpStatus} waitingFor={s.waitingFor} followUpOn={s.followUpOn} blockedReason={s.blockedReason} className="hidden sm:inline" />}
              <DepsBadge task={s} className="hidden sm:inline" />
              {s.steps.length > 0 && <span className="text-xs tabular-nums text-muted-foreground">{stepsLabel(stepsProgress(s.steps))}</span>}
              {s.estimatedMin ? <span className="text-xs text-muted-foreground">{formatMinutes(s.estimatedMin)}</span> : null}
              {s.status === "na_fila" && (
                <Button size="icon-xs" variant="ghost" title="Planejar para um dia" aria-label={`Planejar ${s.title}`} onClick={() => setAllocating(s)}>
                  <CalendarPlus />
                </Button>
              )}
            </li>
          ))}
          {steps.length === 0 && <li className="py-4 text-sm text-muted-foreground">Nenhum passo ainda.</li>}
        </ul>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (newStep.trim()) addStep();
          }}
        >
          <Input value={newStep} maxLength={200} onChange={(e) => setNewStep(e.target.value)} placeholder="Próximo passo" aria-label="Novo passo" />
          <Button type="submit" variant="outline" disabled={pending || !newStep.trim()}>Adicionar</Button>
        </form>
      </section>
      <AllocateDialog key={allocating?.id ?? "none"} task={allocating} today={today} onClose={() => setAllocating(null)} />
    </div>
  );
}
