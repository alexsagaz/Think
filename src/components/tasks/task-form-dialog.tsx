"use client";

import { Loader2, Sparkles, Undo2 } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { suggestTaskAction } from "@/app/(app)/ai-actions";
import { saveTaskAction } from "@/app/(app)/task-actions";
import type { TaskView } from "@/components/day/types";
import type { AreaView } from "@/components/calendar/types";
import { AreaSelect } from "@/components/areas/area-ui";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { Project } from "@/lib/db/schemas";
import { ENERGY_LABEL, PRIORITY_LABEL } from "@/lib/labels";
import { ENERGY_LEVELS } from "@/lib/scheduler/types";
import { localPartsOf } from "@/lib/scheduler/time";

interface FormState {
  title: string;
  notes: string;
  areaId: string | null;
  project: string; // id | "none" | "new"
  newProject: string;
  priority: string;
  energy: string;
  minutes: string;
  deadline: string;
  divisible: boolean;
  minSession: string;
}

function initial(task: TaskView | null, initialTitle = "", projectId: string | null = null): FormState {
  return {
    title: task?.title ?? initialTitle,
    notes: task?.notes ?? "",
    areaId: task?.areaId ?? null,
    project: task?.projectId ?? projectId ?? "none",
    newProject: "",
    priority: String(task?.priority ?? 3),
    energy: task?.energyLevel ? String(task.energyLevel) : "none",
    minutes: task?.estimatedMin ? String(task.estimatedMin) : "",
    deadline: task?.deadlineAt ? localPartsOf(task.deadlineAt).date : "",
    divisible: task?.divisibility === "divisivel",
    minSession: task?.minSessionMin ? String(task.minSessionMin) : "",
  };
}

export function TaskFormDialog({
  open,
  onOpenChange,
  task,
  projects,
  areas,
  compact = false,
  initialTitle = "",
  projectId = null,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  task: TaskView | null;
  projects: Project[];
  areas: AreaView[];
  /** Captura rápida: só o título visível no início. */
  compact?: boolean;
  initialTitle?: string;
  projectId?: string | null;
}) {
  const [form, setForm] = useState<FormState>(() => initial(task, initialTitle, projectId));
  const [expanded, setExpanded] = useState(!compact);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const titleRef = useRef<HTMLInputElement>(null);
  const [thinking, startThinking] = useTransition();
  // Sugestão da IA aplicada: o que ela mudou e o formulário de antes (para desfazer).
  const [aiNote, setAiNote] = useState<{ reason: string; before: FormState } | null>(null);

  useEffect(() => {
    if (open) {
      setForm(initial(task, initialTitle, projectId));
      setExpanded(!compact);
      setErrors({});
      setAiNote(null);
    }
  }, [open, task, compact, initialTitle, projectId]);

  /** Completar com IA (decisão 82): preenche o formulário; só salva quando ela apertar Salvar. */
  const complete = () =>
    startThinking(async () => {
      const r = await suggestTaskAction({ title: form.title, notes: form.notes });
      if (!r.ok) return void toast.error(r.error);
      const s = r.data;
      const before = form;
      setForm((f) => ({
        ...f,
        areaId: s.areaId ?? f.areaId,
        project: s.projectId ?? f.project,
        minutes: s.estimatedMin != null ? String(s.estimatedMin) : f.minutes,
        priority: s.priority != null ? String(s.priority) : f.priority,
        energy: s.energyLevel != null ? String(s.energyLevel) : f.energy,
        deadline: s.deadline ?? f.deadline,
      }));
      setExpanded(true);
      setAiNote({ reason: s.reason || "Campos sugeridos pela IA.", before });
    });

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setForm((f) => ({ ...f, [k]: v }));

  const submit = (keepOpen = false) =>
    start(async () => {
      const r = await saveTaskAction({
        id: task?.id,
        title: form.title,
        notes: form.notes,
        areaId: form.areaId,
        projectId: form.project !== "none" && form.project !== "new" ? form.project : null,
        newProjectName: form.project === "new" ? form.newProject : null,
        priority: Number(form.priority),
        energyLevel: form.energy === "none" ? null : (Number(form.energy) as (typeof ENERGY_LEVELS)[number]),
        estimatedMin: form.minutes ? Number(form.minutes) : null,
        deadline: form.deadline || null,
        divisibility: form.divisible ? "divisivel" : "nao_divisivel",
        minSessionMin: form.divisible && form.minSession ? Number(form.minSession) : null,
      });
      if (r.ok) {
        toast.success(r.message ?? "Salvo.");
        if (keepOpen) {
          setForm(initial(null));
          titleRef.current?.focus();
        } else onOpenChange(false);
      } else {
        setErrors(r.fieldErrors ?? { form: r.error ?? "Não foi possível salvar." });
      }
    });

  const err = (k: string) => (errors[k] ? <p className="text-xs text-destructive">{errors[k]}</p> : null);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{task ? "Editar tarefa" : "Nova tarefa"}</DialogTitle>
          <DialogDescription>
            {task ? "Ajuste os detalhes da tarefa." : "Só o título é obrigatório. O resto pode ser completado depois na Fila."}
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            submit(false);
          }}
        >
          <div className="grid gap-1.5">
            <Label htmlFor="tarefa-titulo">Tarefa</Label>
            <Input ref={titleRef} id="tarefa-titulo" autoFocus value={form.title} maxLength={200} onChange={(e) => set("title", e.target.value)} placeholder="Ex.: gravar o vídeo do bordado" />
            {err("title")}
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" size="sm" variant="outline" disabled={thinking || !form.title.trim()} onClick={complete}>
                {thinking ? <Loader2 className="animate-spin" /> : <Sparkles />} Completar com IA
              </Button>
              {aiNote && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setForm(aiNote.before);
                    setAiNote(null);
                  }}
                >
                  <Undo2 /> Desfazer
                </Button>
              )}
            </div>
            {aiNote && (
              <p className="rounded-xl bg-broto/30 px-3 py-2 text-xs">
                <strong>Sugestão da IA:</strong> {aiNote.reason} Confira os campos abaixo; nada foi salvo ainda.
              </p>
            )}
          </div>

          {!expanded ? (
            <button type="button" className="justify-self-start text-sm text-muted-foreground underline underline-offset-2" onClick={() => setExpanded(true)}>
              Adicionar detalhes (área, energia, duração, prazo)
            </button>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="grid gap-1.5">
                  <Label>Área</Label>
                  <AreaSelect areas={areas} value={form.areaId} onChange={(v) => set("areaId", v)} />
                </div>
                <div className="grid gap-1.5">
                  <Label>Energia que pede</Label>
                  <Select value={form.energy} onValueChange={(v) => set("energy", v)}>
                    <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Não sei ainda</SelectItem>
                      {ENERGY_LEVELS.map((e) => <SelectItem key={e} value={String(e)}>{e} — {ENERGY_LABEL[e]}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="tarefa-min">Duração (min)</Label>
                  <Input id="tarefa-min" type="number" min={5} max={1440} step={5} inputMode="numeric" value={form.minutes} onChange={(e) => set("minutes", e.target.value)} />
                  {err("estimatedMin")}
                </div>
                <div className="grid gap-1.5">
                  <Label>Prioridade</Label>
                  <Select value={form.priority} onValueChange={(v) => set("priority", v)}>
                    <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {[1, 2, 3, 4, 5].map((p) => <SelectItem key={p} value={String(p)}>{p} — {PRIORITY_LABEL[p]}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="tarefa-prazo">Prazo (opcional)</Label>
                  <Input id="tarefa-prazo" type="date" value={form.deadline} onChange={(e) => set("deadline", e.target.value)} />
                </div>
                <div className="grid gap-1.5">
                  <Label>Projeto</Label>
                  <Select value={form.project} onValueChange={(v) => set("project", v)}>
                    <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Sem projeto</SelectItem>
                      {projects.filter((p) => !p.archived).map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
                      <SelectItem value="new">+ Novo projeto…</SelectItem>
                    </SelectContent>
                  </Select>
                  {form.project === "new" && (
                    <Input aria-label="Nome do novo projeto" placeholder="Nome do projeto" maxLength={80} value={form.newProject} onChange={(e) => set("newProject", e.target.value)} />
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-sm">
                <label className="flex items-center gap-2">
                  <Checkbox checked={form.divisible} onCheckedChange={(c) => set("divisible", c === true)} />
                  Dá para dividir em sessões
                </label>
                {form.divisible && (
                  <label className="flex items-center gap-2">
                    Sessão mínima
                    <Input type="number" min={5} max={600} step={5} className="h-8 w-20" value={form.minSession} onChange={(e) => set("minSession", e.target.value)} aria-label="Sessão mínima em minutos" />
                    min
                  </label>
                )}
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="tarefa-notas">Notas</Label>
                <Textarea id="tarefa-notas" rows={2} maxLength={4000} value={form.notes} onChange={(e) => set("notes", e.target.value)} />
              </div>
            </>
          )}

          {errors.form && <p role="alert" className="text-sm text-destructive">{errors.form}</p>}

          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
            {!task && (
              <Button type="button" variant="secondary" disabled={pending} onClick={() => submit(true)}>
                Salvar e adicionar outra
              </Button>
            )}
            <Button type="submit" disabled={pending}>{pending ? "Salvando…" : "Salvar"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
