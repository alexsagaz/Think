"use client";

import { ChevronDown, Loader2, Plus, Sparkles, Undo2, X } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { suggestTaskAction } from "@/app/(app)/ai-actions";
import { clearReleasedAction, saveTaskAction } from "@/app/(app)/task-actions";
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
import { ENERGY_LABEL, formatMinutes, PRIORITY_LABEL } from "@/lib/labels";
import { FOLLOW_UP_LABEL, FOLLOW_UP_STATUSES, MAX_DEPS, MAX_STEPS, stepsProgress, type FollowUpStatus } from "@/lib/scheduler/follow-up";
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
  // "Mais detalhes" (decisão 83)
  followUp: FollowUpStatus;
  waitingFor: string;
  waitingSince: string;
  followUpOn: string;
  blockedReason: string;
  nextAction: string;
  doneCriteria: string;
  waitDays: string;
  startOn: string;
  steps: { id?: string; title: string; minutes: string; done: boolean }[];
  /** Ids das tarefas das quais esta depende (Fase 2). */
  dependsOn: string[];
}

/** Tarefa que pode ser escolhida como dependência. */
export interface DepOption {
  id: string;
  title: string;
  projectName: string | null;
  done: boolean;
}

function todayIso() {
  return localPartsOf(new Date().toISOString()).date;
}

/** A seção "Mais detalhes" começa aberta quando a tarefa já usa algum desses campos. */
function hasDetails(f: FormState) {
  return f.followUp !== "nao_iniciada" || !!(f.nextAction || f.doneCriteria || f.waitDays || f.startOn || f.steps.length || f.dependsOn.length);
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
    followUp: task?.followUpStatus ?? "nao_iniciada",
    waitingFor: task?.waitingFor ?? "",
    waitingSince: task?.waitingSince ?? "",
    followUpOn: task?.followUpOn ?? "",
    blockedReason: task?.blockedReason ?? "",
    nextAction: task?.nextAction ?? "",
    doneCriteria: task?.doneCriteria ?? "",
    waitDays: task?.waitDays != null ? String(task.waitDays) : "",
    startOn: task?.startOn ?? "",
    steps: (task?.steps ?? []).map((st) => ({ id: st.id, title: st.title, minutes: st.estimatedMin ? String(st.estimatedMin) : "", done: st.done })),
    dependsOn: (task?.dependsOn ?? []).map((d) => d.id),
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
  depOptions,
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
  /** Tarefas que podem virar dependência. Sem a lista, o formulário não mostra nem mexe nas dependências. */
  depOptions?: DepOption[];
}) {
  const [form, setForm] = useState<FormState>(() => initial(task, initialTitle, projectId));
  const [expanded, setExpanded] = useState(!compact);
  const [details, setDetails] = useState(() => hasDetails(initial(task, initialTitle, projectId)));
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
      setDetails(hasDetails(initial(task, initialTitle, projectId)));
      setErrors({});
      setAiNote(null);
      // Abriu a tarefa: o aviso "Liberada" some (decisão 83, Fase 2).
      if (task?.releasedAt) void clearReleasedAction({ id: task.id });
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
        details: {
          followUpStatus: form.followUp,
          waitingFor: form.waitingFor,
          waitingSince: form.waitingSince || null,
          followUpOn: form.followUpOn || null,
          blockedReason: form.blockedReason,
          nextAction: form.nextAction,
          doneCriteria: form.doneCriteria,
          waitDays: form.waitDays ? Number(form.waitDays) : null,
          startOn: form.startOn || null,
        },
        steps: form.steps
          .filter((st) => st.title.trim())
          .map((st) => ({ id: st.id, title: st.title, estimatedMin: st.minutes ? Number(st.minutes) : null, done: st.done })),
        dependsOn: depOptions ? form.dependsOn : undefined,
      });
      if (r.ok) {
        toast.success(r.message ?? "Salvo.");
        if (keepOpen) {
          setForm(initial(null));
          titleRef.current?.focus();
        } else onOpenChange(false);
      } else {
        const fe = r.fieldErrors ?? (r.error && /ciclo/i.test(r.error) ? { dependsOn: r.error } : { form: r.error ?? "Não foi possível salvar." });
        // Erro dentro de "Mais detalhes": abre a seção para ela ver o campo.
        if (["waitingFor", "blockedReason", "nextAction", "doneCriteria", "waitDays", "steps", "details", "dependsOn"].some((k) => fe[k])) {
          setExpanded(true);
          setDetails(true);
        }
        setErrors(fe);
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
              <MoreDetails open={details} onToggle={() => setDetails((d) => !d)} form={form} set={set} setForm={setForm} err={err} taskId={task?.id ?? null} depOptions={depOptions} knownDeps={task?.dependsOn ?? []} />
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

type SetField = <K extends keyof FormState>(k: K, v: FormState[K]) => void;

/** Seção recolhível "Mais detalhes" (decisão 83): situação, etapas e planejamento. Tudo opcional. */
function MoreDetails({
  open,
  onToggle,
  form,
  set,
  setForm,
  err,
  taskId,
  depOptions,
  knownDeps,
}: {
  open: boolean;
  onToggle: () => void;
  form: FormState;
  set: SetField;
  setForm: React.Dispatch<React.SetStateAction<FormState>>;
  err: (k: string) => React.ReactNode;
  taskId: string | null;
  depOptions?: DepOption[];
  knownDeps: { id: string; title: string; done: boolean }[];
}) {
  const steps = form.steps;
  const setStep = (i: number, patch: Partial<FormState["steps"][number]>) => setForm((f) => ({ ...f, steps: f.steps.map((st, j) => (j === i ? { ...st, ...patch } : st)) }));
  const progress = stepsProgress(steps.filter((st) => st.title.trim()).map((st) => ({ done: st.done, estimatedMin: st.minutes ? Number(st.minutes) : null })));

  return (
    <div className="grid gap-3 rounded-2xl border border-border/70 p-3">
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex items-center justify-between gap-2 text-left text-sm font-medium">
        <span>
          Mais detalhes{" "}
          {!open && <span className="font-normal text-muted-foreground">(situação, etapas, próxima ação…)</span>}
        </span>
        <ChevronDown className={`size-4 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {open && (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label>Situação</Label>
              <Select
                value={form.followUp}
                onValueChange={(v) => {
                  set("followUp", v as FollowUpStatus);
                  if (v === "aguardando" && !form.waitingSince) set("waitingSince", todayIso());
                }}
              >
                <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {FOLLOW_UP_STATUSES.map((st) => <SelectItem key={st} value={st}>{FOLLOW_UP_LABEL[st]}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="tarefa-proxima">Próxima ação</Label>
              <Input id="tarefa-proxima" maxLength={200} value={form.nextAction} onChange={(e) => set("nextAction", e.target.value)} placeholder="Ex.: mandar e-mail para a contadora" />
            </div>
            {form.followUp === "aguardando" && (
              <>
                <div className="grid gap-1.5 sm:col-span-2">
                  <Label htmlFor="tarefa-quem">Aguardando quem</Label>
                  <Input id="tarefa-quem" maxLength={80} value={form.waitingFor} onChange={(e) => set("waitingFor", e.target.value)} placeholder="Ex.: a contadora" />
                  {err("waitingFor")}
                </div>
                <div className="grid grid-cols-2 gap-2 sm:col-span-2">
                  <div className="grid gap-1.5">
                    <Label htmlFor="tarefa-desde">Desde</Label>
                    <Input id="tarefa-desde" type="date" value={form.waitingSince} onChange={(e) => set("waitingSince", e.target.value)} />
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="tarefa-cobrar">Cobrar em</Label>
                    <Input id="tarefa-cobrar" type="date" value={form.followUpOn} onChange={(e) => set("followUpOn", e.target.value)} />
                  </div>
                </div>
              </>
            )}
            {form.followUp === "bloqueada" && (
              <div className="grid gap-1.5 sm:col-span-2">
                <Label htmlFor="tarefa-motivo">Bloqueada por quê{depOptions ? " (ou escolha abaixo de qual tarefa ela depende)" : ""}</Label>
                <Input id="tarefa-motivo" maxLength={300} value={form.blockedReason} onChange={(e) => set("blockedReason", e.target.value)} placeholder="Ex.: falta a senha do portal" />
                {err("blockedReason")}
              </div>
            )}
          </div>

          {depOptions && <DependsOnPicker taskId={taskId} value={form.dependsOn} onChange={(v) => set("dependsOn", v)} options={depOptions} known={knownDeps} err={err} />}

          <div className="grid gap-2">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <Label>Etapas</Label>
              {progress.total > 0 && (
                <span className="text-xs text-muted-foreground">
                  {progress.done}/{progress.total} feitas
                  {progress.totalMin != null && ` · soma ${formatMinutes(progress.totalMin)}${progress.unestimated ? " (parcial)" : ""}, só referência`}
                </span>
              )}
            </div>
            {steps.map((st, i) => (
              <div key={st.id ?? `nova-${i}`} className="flex items-center gap-2">
                <Checkbox checked={st.done} onCheckedChange={(c) => setStep(i, { done: c === true })} aria-label={`Etapa ${i + 1} feita`} />
                <Input className="min-w-0 flex-1" maxLength={200} value={st.title} onChange={(e) => setStep(i, { title: e.target.value })} aria-label={`Etapa ${i + 1}`} placeholder={`Etapa ${i + 1}`} />
                <Input className="w-20 shrink-0" type="number" min={1} max={600} inputMode="numeric" value={st.minutes} onChange={(e) => setStep(i, { minutes: e.target.value })} aria-label={`Minutos da etapa ${i + 1}`} placeholder="min" />
                <Button type="button" size="icon-sm" variant="ghost" aria-label={`Remover etapa ${i + 1}`} onClick={() => setForm((f) => ({ ...f, steps: f.steps.filter((_, j) => j !== i) }))}>
                  <X />
                </Button>
              </div>
            ))}
            {steps.length < MAX_STEPS && (
              <Button type="button" variant="ghost" size="sm" className="justify-self-start" onClick={() => setForm((f) => ({ ...f, steps: [...f.steps, { title: "", minutes: "", done: false }] }))}>
                <Plus /> Etapa
              </Button>
            )}
            {err("steps")}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="tarefa-inicio">Início sugerido</Label>
              <Input id="tarefa-inicio" type="date" value={form.startOn} onChange={(e) => set("startOn", e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="tarefa-espera">Espera estimada (dias)</Label>
              <Input id="tarefa-espera" type="number" min={0} max={365} inputMode="numeric" value={form.waitDays} onChange={(e) => set("waitDays", e.target.value)} />
              {err("waitDays")}
            </div>
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor="tarefa-criterio">Critério de conclusão</Label>
              <Textarea id="tarefa-criterio" rows={2} maxLength={1000} value={form.doneCriteria} onChange={(e) => set("doneCriteria", e.target.value)} placeholder="Como você vai saber que terminou?" />
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/** "Depende de" (Fase 2): escolhe tarefas de qualquer projeto. O banco recusa ciclos. */
function DependsOnPicker({
  taskId,
  value,
  onChange,
  options,
  known,
  err,
}: {
  taskId: string | null;
  value: string[];
  onChange: (v: string[]) => void;
  options: DepOption[];
  known: { id: string; title: string; done: boolean }[];
  err: (k: string) => React.ReactNode;
}) {
  const byId = new Map<string, { title: string; done: boolean }>();
  for (const k of known) byId.set(k.id, k);
  for (const o of options) byId.set(o.id, o);
  const available = options
    .filter((o) => o.id !== taskId && !o.done && !value.includes(o.id))
    .sort((a, b) => (a.projectName ?? "").localeCompare(b.projectName ?? "", "pt-BR") || a.title.localeCompare(b.title, "pt-BR"));

  return (
    <div className="grid min-w-0 gap-2">
      <Label>Depende de</Label>
      {value.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {value.map((id) => {
            const d = byId.get(id);
            return (
              <li key={id} className="flex max-w-full items-center gap-1 rounded-full bg-muted py-0.5 pl-2.5 pr-1 text-xs">
                <span className={`truncate ${d?.done ? "text-muted-foreground line-through" : ""}`}>{d?.title ?? "Tarefa"}</span>
                <Button type="button" size="icon-xs" variant="ghost" aria-label={`Tirar a dependência ${d?.title ?? ""}`} onClick={() => onChange(value.filter((v) => v !== id))}>
                  <X />
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      {value.length < MAX_DEPS && available.length > 0 && (
        <Select value="" onValueChange={(v) => v && onChange([...value, v])}>
          <SelectTrigger className="w-full min-w-0" aria-label="Adicionar dependência">
            <SelectValue placeholder="+ Escolher tarefa…" />
          </SelectTrigger>
          <SelectContent>
            {available.map((o) => (
              <SelectItem key={o.id} value={o.id}>
                {o.title}
                {o.projectName ? <span className="text-muted-foreground"> · {o.projectName}</span> : null}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      {value.length === 0 && available.length === 0 && <p className="text-xs text-muted-foreground">Não há outras tarefas abertas para escolher.</p>}
      {err("dependsOn")}
    </div>
  );
}
