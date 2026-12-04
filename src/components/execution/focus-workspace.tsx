"use client";

import { Coffee, Pause, Play, Square, Trash2, X } from "lucide-react";
import { startTransition, useEffect, useMemo, useOptimistic, useRef, useState } from "react";
import { toast } from "sonner";
import {
  addInterruptionAction,
  discardFocusAction,
  finishFocusAction,
  saveStepsAction,
  startFocusAction,
} from "@/app/(app)/execution-actions";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { ExecTask, FocusSession, Interruption, Step } from "@/lib/db/execution";
import { formatMinutes } from "@/lib/labels";
import {
  breakState,
  clampDuration,
  focusState,
  formatClock,
  type BreakPhase,
  type FocusPhase,
  type ProjectProgress,
} from "@/lib/scheduler/pomodoro";
import { formatHHMM, localPartsOf } from "@/lib/scheduler/time";
import { cn } from "@/lib/utils";

export interface ExecTaskView extends ExecTask {
  projectName: string | null;
  /** Minuto do dia em que a tarefa está encaixada hoje, se estiver. */
  todayAt: number | null;
  /** Está no plano de hoje (decisão 70), com ou sem horário. */
  inPlan: boolean;
}

export interface SessionView extends FocusSession {
  taskTitle: string;
}

type BreakTimer = { startMs: number; min: number };

const PENDING_ID = "pendente";

// Preferências deste aparelho (conveniência; não precisam ir para o banco).
const LS = {
  autoBreak: "execucao:pausa-automatica",
  sound: "execucao:som",
  breakTimer: "execucao:pausa",
  draft: (sessionId: string) => `execucao:notas:${sessionId}`,
};

function readLS<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

function writeLS(key: string, value: unknown) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // armazenamento indisponível (aba anônima etc.): segue sem lembrar
  }
}

/** Um aviso sonoro curto e suave no fim do foco ou da pausa (sem alarme insistente). */
function softChime() {
  try {
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = 660;
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.12, ctx.currentTime + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 1.2);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 1.3);
    osc.onended = () => void ctx.close();
  } catch {
    // sem áudio disponível
  }
}

function sortQueue(a: ExecTaskView, b: ExecTaskView) {
  return a.priority - b.priority || (a.deadlineAt ?? "9").localeCompare(b.deadlineAt ?? "9");
}

const isToday = (t: ExecTaskView) => t.todayAt !== null || t.inPlan;
const byTodayTime = (a: ExecTaskView, b: ExecTaskView) => (a.todayAt ?? 9999) - (b.todayAt ?? 9999);

function defaultTaskId(tasks: readonly ExecTaskView[]): string | null {
  const today = tasks.filter(isToday).sort(byTodayTime);
  return (today[0] ?? [...tasks].sort(sortQueue)[0])?.id ?? null;
}

function sessionLabel(s: { sessionCount: number; doneMin: number }) {
  if (s.sessionCount === 0) return "nenhuma sessão ainda";
  return `${s.sessionCount} ${s.sessionCount === 1 ? "sessão" : "sessões"} · ${formatMinutes(s.doneMin)}`;
}

export function FocusWorkspace({
  tasks,
  progress,
  openSession,
  todaySessions,
  defaults,
  initialTaskId = null,
}: {
  initialTaskId?: string | null;
  tasks: ExecTaskView[];
  progress: Record<string, ProjectProgress>;
  openSession: SessionView | null;
  todaySessions: SessionView[];
  defaults: { focusMin: number; breakMin: number };
}) {
  // Resposta imediata: iniciar e encerrar mudam a tela na hora (decisão 53).
  const [session, setOptimisticSession] = useOptimistic(openSession);
  const [interruptions, addOptimisticInterruption] = useOptimistic(
    openSession?.interruptions ?? [],
    (list: Interruption[], item: Interruption) => [...list, item],
  );
  const [selectedId, setSelectedId] = useState<string | null>(
    () => openSession?.taskId ?? (initialTaskId && tasks.some((t) => t.id === initialTaskId) ? initialTaskId : defaultTaskId(tasks)),
  );
  const [focusMin, setFocusMin] = useState(String(defaults.focusMin));
  const [breakMin, setBreakMin] = useState(String(defaults.breakMin));
  const [autoBreak, setAutoBreak] = useState(true);
  const [sound, setSound] = useState(true);
  const [breakTimer, setBreakTimer] = useState<BreakTimer | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [finishing, setFinishing] = useState(false);
  const [notes, setNotes] = useState("");
  const [conclude, setConclude] = useState(false);
  const [interruption, setInterruption] = useState("");
  const [filter, setFilter] = useState("");
  const originalTitle = useRef<string | null>(null);

  // Preferências do aparelho e pausa em andamento (depois da hidratação).
  useEffect(() => {
    setAutoBreak(readLS(LS.autoBreak, true));
    setSound(readLS(LS.sound, true));
    setBreakTimer(readLS<BreakTimer | null>(LS.breakTimer, null));
    originalTitle.current = document.title;
    return () => {
      if (originalTitle.current) document.title = originalTitle.current;
    };
  }, []);

  // Rascunho das anotações da sessão (sobrevive a recarregar a página).
  const openId = openSession?.id ?? null;
  useEffect(() => {
    if (openId) setNotes(readLS(LS.draft(openId), ""));
  }, [openId]);

  const running = session !== null || breakTimer !== null;
  useEffect(() => {
    if (!running) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [running]);

  const focus = session ? focusState(Date.parse(session.startedAt), session.plannedMin ?? defaults.focusMin, now) : null;
  const pause = breakTimer ? breakState(breakTimer.startMs, breakTimer.min, now) : null;

  const startBreak = () => {
    const b = { startMs: Date.now(), min: clampDuration(Number(breakMin), "pausa") ?? defaults.breakMin };
    setBreakTimer(b);
    writeLS(LS.breakTimer, b);
  };
  const endBreak = () => {
    setBreakTimer(null);
    writeLS(LS.breakTimer, null);
  };

  // Fim do foco: aviso suave, painel de registro e pausa automática (se ligada).
  const focusPhase: FocusPhase | null = focus?.phase ?? null;
  const prevFocus = useRef<FocusPhase | null>(null);
  useEffect(() => {
    if (prevFocus.current === "foco" && focusPhase === "fim_foco") {
      if (sound) softChime();
      setFinishing(true);
      if (autoBreak) startBreak();
    }
    prevFocus.current = focusPhase;
  }, [focusPhase]);

  const breakPhase: BreakPhase | null = pause?.phase ?? null;
  const prevBreak = useRef<BreakPhase | null>(null);
  useEffect(() => {
    if (prevBreak.current === "pausa" && breakPhase === "fim_pausa" && sound) softChime();
    prevBreak.current = breakPhase;
  }, [breakPhase, sound]);

  // Tempo restante no título da aba.
  useEffect(() => {
    if (!originalTitle.current) return;
    if (focus?.phase === "foco") document.title = `${formatClock(focus.remainingMs)} · Foco`;
    else if (pause?.phase === "pausa") document.title = `${formatClock(pause.remainingMs)} · Pausa`;
    else document.title = originalTitle.current;
  }, [focus?.phase, focus?.remainingMs, pause?.phase, pause?.remainingMs]);

  const activeTaskId = session?.taskId ?? selectedId;
  const active = tasks.find((t) => t.id === activeTaskId) ?? null;
  const activeTitle = active?.title ?? session?.taskTitle ?? null;
  const activeProgress = active?.projectId ? progress[active.projectId] : undefined;

  const start = () => {
    if (!active) {
      toast.error("Escolha uma tarefa para começar.");
      return;
    }
    const planned = clampDuration(Number(focusMin), "foco");
    if (planned === null) {
      toast.error("O foco precisa ter de 1 a 180 minutos.");
      return;
    }
    endBreak();
    setFinishing(false);
    setConclude(false);
    setNotes("");
    const task = active;
    startTransition(async () => {
      setOptimisticSession({
        id: PENDING_ID,
        taskId: task.id,
        taskTitle: task.title,
        startedAt: new Date().toISOString(),
        endedAt: null,
        plannedMin: planned,
        minutes: 0,
        interruptions: [],
        notes: null,
      });
      const r = await startFocusAction({ taskId: task.id, plannedMin: planned });
      if (!r.ok) toast.error(r.error ?? "Não foi possível iniciar. A tela voltou ao estado anterior.");
    });
  };

  const finish = () => {
    if (!session || session.id === PENDING_ID) return;
    const id = session.id;
    const n = notes;
    const c = conclude;
    setFinishing(false);
    startTransition(async () => {
      setOptimisticSession(null);
      const r = await finishFocusAction({ sessionId: id, notes: n, conclude: c });
      if (r.ok) {
        writeLS(LS.draft(id), null);
        toast.success(r.message ?? "Sessão encerrada.");
        setNotes("");
        setConclude(false);
        if (c) setSelectedId(null);
      } else {
        toast.error(r.error ?? "Não foi possível encerrar. A sessão continua aberta.");
        setFinishing(true);
      }
    });
  };

  const discard = () => {
    if (!session || session.id === PENDING_ID) return;
    const id = session.id;
    setFinishing(false);
    startTransition(async () => {
      setOptimisticSession(null);
      const r = await discardFocusAction({ sessionId: id });
      if (r.ok) {
        writeLS(LS.draft(id), null);
        toast.success(r.message ?? "Sessão descartada.");
      } else toast.error(r.error ?? "Não foi possível descartar.");
    });
  };

  const addInterruption = (e: React.FormEvent) => {
    e.preventDefault();
    const note = interruption.trim();
    if (!note || !session || session.id === PENDING_ID) return;
    setInterruption("");
    const id = session.id;
    startTransition(async () => {
      addOptimisticInterruption({ at: new Date().toISOString(), note });
      const r = await addInterruptionAction({ sessionId: id, note });
      if (!r.ok) {
        toast.error(r.error ?? "Não foi possível registrar a interrupção.");
        setInterruption(note);
      }
    });
  };

  const { today, queue } = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const match = (t: ExecTaskView) => !q || t.title.toLowerCase().includes(q) || (t.projectName ?? "").toLowerCase().includes(q);
    return {
      today: tasks.filter((t) => isToday(t) && match(t)).sort(byTodayTime),
      queue: tasks.filter((t) => !isToday(t) && match(t)).sort(sortQueue),
    };
  }, [tasks, filter]);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
      {/* Coluna da sessão */}
      <section className="grid grid-cols-[minmax(0,1fr)] content-start gap-4 rounded-xl border bg-card p-4" aria-labelledby="sessao">
        <div className="min-w-0">
          <p className="text-xs uppercase tracking-wide text-muted-foreground" id="sessao">
            {session ? "Em foco" : pause ? "Pausa" : "Próxima sessão"}
          </p>
          <h2 className="truncate text-xl">{activeTitle ?? "Escolha uma tarefa"}</h2>
          {active && (
            <p className="text-xs text-muted-foreground">
              {[active.projectName, sessionLabel(active), active.estimatedMin ? `estimativa ${formatMinutes(active.estimatedMin)}` : null]
                .filter(Boolean)
                .join(" · ")}
            </p>
          )}
          {activeProgress && active?.projectName && (
            <div className="mt-2 grid gap-1">
              <div className="h-1.5 overflow-hidden rounded-full bg-secondary" aria-hidden>
                <div className="h-full rounded-full bg-primary" style={{ width: `${Math.round(activeProgress.ratio * 100)}%` }} />
              </div>
              <p className="text-xs text-muted-foreground">
                Projeto: {activeProgress.done} de {activeProgress.total} tarefas concluídas · {formatMinutes(activeProgress.minutes)} registrados
              </p>
            </div>
          )}
        </div>

        {/* Relógio */}
        <div className="grid justify-items-center gap-2 py-2">
          <div role="timer" className="font-serif text-6xl tabular-nums sm:text-7xl" aria-label="Tempo restante">
            {focus ? formatClock(focus.remainingMs) : pause ? formatClock(pause.remainingMs) : formatClock((clampDuration(Number(focusMin), "foco") ?? defaults.focusMin) * 60_000)}
          </div>
          {(focus || pause) && (
            <div className="h-1 w-full max-w-xs overflow-hidden rounded-full bg-secondary" aria-hidden>
              <div className={cn("h-full rounded-full", focus ? "bg-primary" : "bg-muted-foreground")} style={{ width: `${Math.round((focus ?? pause)!.progress * 100)}%` }} />
            </div>
          )}
          <p className="text-sm text-muted-foreground">
            {focus?.phase === "foco" && "Foco. Uma coisa de cada vez."}
            {focus?.phase === "fim_foco" && "Tempo de foco concluído. Registre como foi."}
            {!focus && pause?.phase === "pausa" && "Pausa. Levante, beba água, olhe longe."}
            {!focus && pause?.phase === "fim_pausa" && "Pausa terminada. Quando quiser, comece outra sessão."}
            {!focus && !pause && "Pronta quando você estiver."}
          </p>
        </div>

        {/* Controles */}
        {!session ? (
          <div className="grid gap-3">
            <div className="flex flex-wrap items-end gap-3">
              <div className="grid gap-1">
                <Label htmlFor="foco-min" className="text-xs">Foco (min)</Label>
                <Input id="foco-min" type="number" inputMode="numeric" min={1} max={180} className="w-20" value={focusMin} onChange={(e) => setFocusMin(e.target.value)} />
              </div>
              <div className="grid gap-1">
                <Label htmlFor="pausa-min" className="text-xs">Pausa (min)</Label>
                <Input id="pausa-min" type="number" inputMode="numeric" min={1} max={60} className="w-20" value={breakMin} onChange={(e) => setBreakMin(e.target.value)} />
              </div>
              <Button onClick={start} disabled={!active} className="ml-auto">
                <Play /> Iniciar foco
              </Button>
            </div>
            <div className="flex flex-wrap gap-4 text-sm">
              <label className="flex items-center gap-2">
                <Checkbox checked={autoBreak} onCheckedChange={(c) => { setAutoBreak(c === true); writeLS(LS.autoBreak, c === true); }} />
                Pausa automática no fim do foco
              </label>
              <label className="flex items-center gap-2">
                <Checkbox checked={sound} onCheckedChange={(c) => { setSound(c === true); writeLS(LS.sound, c === true); }} />
                Som suave ao terminar
              </label>
            </div>
            {pause && (
              <div className="flex flex-wrap gap-2">
                <Button variant="ghost" size="sm" onClick={endBreak}>
                  <X /> {pause.phase === "pausa" ? "Encerrar pausa" : "Fechar"}
                </Button>
              </div>
            )}
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            {!finishing && (
              <Button variant="outline" onClick={() => setFinishing(true)} disabled={session.id === PENDING_ID}>
                <Square /> Encerrar sessão
              </Button>
            )}
            {focus?.phase === "fim_foco" && !pause && (
              <Button variant="ghost" onClick={startBreak}>
                <Coffee /> Começar pausa
              </Button>
            )}
            {pause && (
              <Button variant="ghost" onClick={endBreak}>
                <Pause /> {pause.phase === "pausa" ? "Encerrar pausa" : "Fechar pausa"}
              </Button>
            )}
            <Button variant="ghost" className="ml-auto text-muted-foreground" onClick={discard} disabled={session.id === PENDING_ID} title="Descartar sessão iniciada por engano (não conta tempo)">
              <Trash2 /> Descartar
            </Button>
          </div>
        )}

        {/* Registro do fim da sessão */}
        {session && finishing && (
          <div className="grid gap-3 rounded-lg border border-dashed p-3">
            <Label htmlFor="notas-sessao">Anotações da sessão (opcional)</Label>
            <Textarea
              id="notas-sessao"
              rows={3}
              maxLength={1000}
              value={notes}
              onChange={(e) => {
                setNotes(e.target.value);
                writeLS(LS.draft(session.id), e.target.value);
              }}
              placeholder="O que avançou, onde parou, o que fazer na próxima sessão…"
            />
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={conclude} onCheckedChange={(c) => setConclude(c === true)} />
              Terminei esta tarefa
            </label>
            <div className="flex flex-wrap gap-2">
              <Button onClick={finish}>Registrar e encerrar</Button>
              {focus?.phase === "foco" && (
                <Button variant="ghost" onClick={() => setFinishing(false)}>
                  Continuar focando
                </Button>
              )}
            </div>
          </div>
        )}

        {/* Interrupções */}
        {session && (
          <div className="grid gap-2">
            <form onSubmit={addInterruption} className="flex gap-2">
              <Input
                value={interruption}
                maxLength={200}
                onChange={(e) => setInterruption(e.target.value)}
                placeholder="Interrupção ou pensamento solto (Enter)"
                aria-label="Registrar interrupção"
                disabled={session.id === PENDING_ID}
              />
              <Button type="submit" variant="outline" disabled={!interruption.trim() || session.id === PENDING_ID}>
                Anotar
              </Button>
            </form>
            {interruptions.length > 0 && (
              <ul className="grid gap-1 text-sm text-muted-foreground">
                {interruptions.map((i, idx) => (
                  <li key={`${i.at}-${idx}`} className="flex gap-2">
                    <span className="w-11 shrink-0 tabular-nums">{formatHHMM(localPartsOf(i.at).minutes)}</span>
                    <span className="min-w-0 break-words">{i.note}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* Subpassos */}
        {active && <StepsEditor key={active.id} taskId={active.id} steps={active.steps} />}
      </section>

      {/* Coluna da escolha e do histórico */}
      <div className="grid grid-cols-[minmax(0,1fr)] content-start gap-4">
        {!session && (
          <section className="grid grid-cols-[minmax(0,1fr)] gap-2" aria-labelledby="escolher">
            <h2 id="escolher" className="text-lg">Escolher tarefa</h2>
            {tasks.length > 6 && (
              <Input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Buscar por tarefa ou projeto" aria-label="Buscar tarefa" />
            )}
            {tasks.length === 0 ? (
              <p className="rounded-lg border bg-card px-3 py-6 text-center text-sm text-muted-foreground">
                Nenhuma tarefa na fila. Capture uma tarefa (tecla N) e ela aparece aqui.
              </p>
            ) : (
              <>
                <TaskGroup title="Plano de hoje" tasks={today} selectedId={selectedId} onSelect={setSelectedId} showTime />
                <TaskGroup title="Fila" tasks={queue} selectedId={selectedId} onSelect={setSelectedId} />
              </>
            )}
          </section>
        )}

        <section className="grid grid-cols-[minmax(0,1fr)] gap-2" aria-labelledby="historico">
          <h2 id="historico" className="text-lg">Sessões de hoje</h2>
          {todaySessions.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhuma sessão registrada hoje.</p>
          ) : (
            <>
              <p className="text-xs text-muted-foreground">
                {todaySessions.length} {todaySessions.length === 1 ? "sessão" : "sessões"} · {formatMinutes(todaySessions.reduce((s, x) => s + x.minutes, 0))} de foco
              </p>
              <ul className="grid grid-cols-[minmax(0,1fr)] rounded-lg border bg-card px-3">
                {todaySessions.map((s) => (
                  <li key={s.id} className="grid grid-cols-[minmax(0,1fr)] gap-0.5 py-2 text-sm rule-dotted last:border-b-0">
                    <span className="flex gap-2">
                      <span className="w-24 shrink-0 text-xs text-muted-foreground tabular-nums">
                        {formatHHMM(localPartsOf(s.startedAt).minutes)}–{s.endedAt ? formatHHMM(localPartsOf(s.endedAt).minutes) : "…"}
                      </span>
                      <span className="min-w-0 flex-1 truncate">{s.taskTitle}</span>
                      <span className="text-xs text-muted-foreground">{formatMinutes(s.minutes)}</span>
                    </span>
                    {(s.notes || s.interruptions.length > 0) && (
                      <span className="truncate pl-26 text-xs text-muted-foreground">
                        {[s.interruptions.length ? `${s.interruptions.length} interrupç${s.interruptions.length === 1 ? "ão" : "ões"}` : null, s.notes].filter(Boolean).join(" · ")}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

function TaskGroup({
  title,
  tasks,
  selectedId,
  onSelect,
  showTime = false,
}: {
  title: string;
  tasks: ExecTaskView[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  showTime?: boolean;
}) {
  if (tasks.length === 0) return null;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-1">
      <h3 className="text-xs uppercase tracking-wide text-muted-foreground">{title}</h3>
      <ul className="grid grid-cols-[minmax(0,1fr)] gap-1" role="listbox" aria-label={title}>
        {tasks.map((t) => (
          <li key={t.id}>
            <button
              type="button"
              role="option"
              aria-selected={t.id === selectedId}
              onClick={() => onSelect(t.id)}
              className={cn(
                "grid w-full grid-cols-[minmax(0,1fr)] rounded-lg border px-3 py-2 text-left text-sm transition-colors",
                t.id === selectedId ? "border-primary bg-secondary" : "bg-card hover:bg-accent",
              )}
            >
              <span className="flex gap-2">
                {showTime && t.todayAt !== null && <span className="text-xs text-muted-foreground tabular-nums">{formatHHMM(t.todayAt)}</span>}
                <span className="min-w-0 flex-1 truncate">{t.title}</span>
              </span>
              <span className="truncate text-xs text-muted-foreground">{[t.projectName, sessionLabel(t)].filter(Boolean).join(" · ")}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Subpassos da tarefa: marcar, acrescentar e remover respondem na hora. */
function StepsEditor({ taskId, steps: serverSteps }: { taskId: string; steps: Step[] }) {
  const [steps, setOptimisticSteps] = useOptimistic(serverSteps);
  const [text, setText] = useState("");

  const save = (next: Step[]) =>
    startTransition(async () => {
      setOptimisticSteps(next);
      const r = await saveStepsAction({ taskId, steps: next });
      if (!r.ok) toast.error(r.error ?? "Não foi possível salvar os subpassos.");
    });

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t || steps.length >= 12) return;
    setText("");
    save([...steps, { text: t, done: false }]);
  };

  const done = steps.filter((s) => s.done).length;
  return (
    <div className="grid gap-2">
      <h3 className="text-sm font-medium">
        Subpassos {steps.length > 0 && <span className="font-normal text-muted-foreground">({done}/{steps.length})</span>}
      </h3>
      {steps.length > 0 && (
        <ul className="grid gap-1">
          {steps.map((s, idx) => (
            <li key={`${idx}-${s.text}`} className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={s.done}
                onCheckedChange={(c) => save(steps.map((x, i) => (i === idx ? { ...x, done: c === true } : x)))}
                aria-label={`Feito: ${s.text}`}
              />
              <span className={cn("min-w-0 flex-1 break-words", s.done && "text-muted-foreground line-through")}>{s.text}</span>
              <Button size="icon-xs" variant="ghost" aria-label={`Remover ${s.text}`} onClick={() => save(steps.filter((_, i) => i !== idx))}>
                <X />
              </Button>
            </li>
          ))}
        </ul>
      )}
      {steps.length < 12 && (
        <form onSubmit={add} className="flex gap-2">
          <Input value={text} maxLength={200} onChange={(e) => setText(e.target.value)} placeholder="Acrescentar subpasso (Enter)" aria-label="Novo subpasso" />
          <Button type="submit" variant="outline" disabled={!text.trim()}>
            Acrescentar
          </Button>
        </form>
      )}
    </div>
  );
}
