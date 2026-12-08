"use client";

import { Bell, CalendarClock, ChevronDown, ChevronUp, Plus, X } from "lucide-react";
import { startTransition, useOptimistic, useState, type FormEvent } from "react";
import { toast } from "sonner";
import type { ActionResult } from "@/app/(app)/action-types";
import { setReminderDoneAction } from "@/app/(app)/capture-actions";
import { setTaskStatusAction } from "@/app/(app)/task-actions";
import { addAppointmentAction, deleteAppointmentAction, planTaskAction, quickPlanAction, setDayCapacityAction } from "@/app/(app)/today-actions";
import { LEVEL_BG } from "@/components/planning/week-board";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { formatLongDate, formatMinutes, formatShortDate, WEEKDAY_LONG, WEEKDAY_SHORT } from "@/lib/labels";
import { agendaReduce, daySummary, type AgendaDay, type AgendaPatch, type AgendaState } from "@/lib/scheduler/agenda";
import { CAPACITY_LABEL, CAPACITY_LEVELS, planLoad, type CapacitySettings } from "@/lib/scheduler/flex";
import { formatHHMM, isoWeekday, parseHHMM } from "@/lib/scheduler/time";
import { cn } from "@/lib/utils";

const WEEK_HEAD = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];

type Run = (patch: AgendaPatch, action: () => Promise<ActionResult>) => void;

function useAgenda(initial: AgendaState): [AgendaState, Run] {
  const [state, apply] = useOptimistic<AgendaState, AgendaPatch>(initial, agendaReduce);
  const run: Run = (patch, action) =>
    startTransition(async () => {
      apply(patch);
      const r = await action();
      if (!r.ok) toast.error(r.error ?? "Não foi possível salvar. A tela voltou ao estado anterior.");
      else if (r.message) toast.success(r.message);
    });
  return [state, run];
}

interface BoardProps {
  initial: AgendaState;
  settings: CapacitySettings;
  today: string;
}

/** Visão Mês (decisão 80): cada dia com nível, compromissos, tarefas e lembretes; tocar abre o painel. */
export function MonthAgenda({ initial, settings, today, weeks }: BoardProps & { weeks: { date: string; inMonth: boolean }[][] }) {
  const [state, run] = useAgenda(initial);
  const [open, setOpen] = useState<string | null>(null);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
      <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-bold text-muted-foreground" aria-hidden>
        {WEEK_HEAD.map((d) => (
          <span key={d}>{d}</span>
        ))}
      </div>
      <div className="grid gap-1">
        {weeks.map((w) => (
          <div key={w[0]!.date} className="grid grid-cols-7 gap-1">
            {w.map((c) => {
              const d = state.days[c.date];
              if (!d) return <span key={c.date} />;
              const sum = daySummary(d);
              const items = [
                ...d.appointments.map((a) => ({ key: a.id, text: `${formatHHMM(a.start)} ${a.title}`, cls: "bg-laranja/40" })),
                ...d.tasks.filter((t) => !t.done).map((t) => ({ key: t.id, text: t.title, cls: "bg-soft" })),
                ...d.reminders.filter((r) => !r.done).map((r) => ({ key: r.id, text: r.title, cls: "bg-chiclete/30" })),
              ];
              const label = [
                `${WEEKDAY_LONG[isoWeekday(c.date)]}, ${formatLongDate(c.date)}`,
                CAPACITY_LABEL[d.level].toLowerCase(),
                sum.appointments ? `${sum.appointments} compromisso(s)` : "",
                sum.openTasks ? `${sum.openTasks} tarefa(s)` : "",
                sum.openReminders ? `${sum.openReminders} lembrete(s)` : "",
              ]
                .filter(Boolean)
                .join(", ");
              return (
                <button
                  key={c.date}
                  type="button"
                  aria-label={label}
                  onClick={() => setOpen(c.date)}
                  className={cn(
                    "relative grid min-h-16 min-w-0 content-start gap-0.5 overflow-hidden rounded-xl p-1 pb-1.5 text-left text-xs ring-1 ring-rule transition-colors hover:ring-oliva-profundo sm:min-h-24 sm:p-1.5",
                    c.inMonth ? "bg-card" : "bg-transparent opacity-50",
                    c.date < today && "opacity-60",
                    c.date === today && "ring-2 ring-oliva-profundo",
                  )}
                >
                  <span className="flex items-center gap-1">
                    <span className={cn("font-bold tabular-nums", c.date === today && "rounded-full bg-amarelo px-1.5")}>{Number(c.date.slice(8))}</span>
                  </span>
                  {d.level !== settings.defaultLevel && (
                    <span className={cn("absolute inset-x-0 bottom-0 h-1", LEVEL_BG[d.level])} title={CAPACITY_LABEL[d.level]} aria-hidden />
                  )}
                  {/* Celular: pontinhos. Tela maior: até 3 linhas. */}
                  <span className="flex flex-wrap gap-0.5 sm:hidden" aria-hidden>
                    {sum.appointments > 0 && <i className="size-1.5 rounded-full bg-laranja" />}
                    {sum.openTasks > 0 && <i className="size-1.5 rounded-full bg-oliva" />}
                    {sum.openReminders > 0 && <i className="size-1.5 rounded-full bg-chiclete" />}
                  </span>
                  <span className="hidden min-w-0 gap-0.5 sm:grid" aria-hidden>
                    {items.slice(0, 3).map((i) => (
                      <span key={i.key} className={cn("truncate rounded px-1 text-[11px] leading-4", i.cls)}>
                        {i.text}
                      </span>
                    ))}
                    {items.length > 3 && <span className="px-1 text-[11px] text-muted-foreground">+{items.length - 3}</span>}
                  </span>
                </button>
              );
            })}
          </div>
        ))}
      </div>
      <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1">
          <i className="size-2 rounded-full bg-laranja" /> compromisso
        </span>
        <span className="inline-flex items-center gap-1">
          <i className="size-2 rounded-full bg-oliva" /> tarefa
        </span>
        <span className="inline-flex items-center gap-1">
          <i className="size-2 rounded-full bg-chiclete" /> lembrete
        </span>
        <span>A faixa embaixo marca o dia com ritmo diferente do padrão ({CAPACITY_LABEL[settings.defaultLevel].toLowerCase()}). Toque num dia para planejar.</span>
      </p>
      <DayPanel state={state} run={run} date={open} onClose={() => setOpen(null)} settings={settings} today={today} />
    </div>
  );
}

/** Faixa de dias para as visões Dia e Semana: resumo de cada dia e o mesmo painel. */
export function DayStrip({ initial, settings, today }: BoardProps) {
  const [state, run] = useAgenda(initial);
  const [open, setOpen] = useState<string | null>(null);
  const days = Object.values(state.days).sort((a, b) => a.date.localeCompare(b.date));

  return (
    <div className={cn("grid gap-1", days.length > 1 ? "grid-cols-4 sm:grid-cols-7" : "grid-cols-1")}>
      {days.map((d) => {
        const sum = daySummary(d);
        const load = planLoad(d.tasks, d.level, settings);
        return (
          <button
            key={d.date}
            type="button"
            onClick={() => setOpen(d.date)}
            className={cn(
              "grid min-w-0 gap-0.5 rounded-2xl bg-card px-2 py-1.5 text-left text-xs ring-1 ring-rule hover:ring-oliva-profundo",
              d.date === today && "ring-2 ring-oliva-profundo",
              d.date < today && "opacity-60",
            )}
          >
            <span className="flex items-center gap-1 font-bold">
              {WEEKDAY_SHORT[isoWeekday(d.date)]} {Number(d.date.slice(8))}
              <span className={cn("ml-auto size-2 shrink-0 rounded-full", LEVEL_BG[d.level])} aria-hidden />
            </span>
            <span className="truncate text-muted-foreground">
              {sum.empty ? "livre" : [sum.appointments && `${sum.appointments} comp.`, sum.openTasks && `${sum.openTasks} tar.`, sum.openReminders && `${sum.openReminders} lem.`].filter(Boolean).join(" · ")}
            </span>
            <span className={cn("truncate tabular-nums", load.over ? "font-bold text-framboesa" : "text-muted-foreground")}>
              {formatMinutes(load.plannedMin)} / {formatMinutes(load.capacityMin)}
            </span>
            <span className="text-[11px] font-semibold text-oliva-profundo">{days.length > 1 ? "planejar" : "Planejar este dia"}</span>
          </button>
        );
      })}
      <DayPanel state={state} run={run} date={open} onClose={() => setOpen(null)} settings={settings} today={today} />
    </div>
  );
}

function DayPanel({
  state,
  run,
  date,
  onClose,
  settings,
  today,
}: {
  state: AgendaState;
  run: Run;
  date: string | null;
  onClose: () => void;
  settings: CapacitySettings;
  today: string;
}) {
  const day = date ? state.days[date] : undefined;
  return (
    <Dialog open={!!day} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        {day && <DayPanelBody key={day.date} day={day} queue={state.queue} run={run} settings={settings} today={today} inDialog />}
      </DialogContent>
    </Dialog>
  );
}

/** Planejar dia (decisão 81): o mesmo painel da agenda, direto na página. */
export function DayPlanner({ initial, settings, today, date }: BoardProps & { date: string }) {
  const [state, run] = useAgenda(initial);
  const day = state.days[date];
  if (!day) return null;
  return (
    <div className="rounded-3xl bg-card p-4 ring-1 ring-rule sm:p-5">
      <DayPanelBody day={day} queue={state.queue} run={run} settings={settings} today={today} inDialog={false} />
    </div>
  );
}

function DayPanelBody({
  day,
  queue,
  run,
  settings,
  today,
  inDialog,
}: {
  day: AgendaDay;
  queue: AgendaState["queue"];
  run: Run;
  settings: CapacitySettings;
  today: string;
  inDialog: boolean;
}) {
  const past = day.date < today;
  const load = planLoad(day.tasks, day.level, settings);
  const [taskTitle, setTaskTitle] = useState("");
  const [appt, setAppt] = useState({ title: "", start: "09:00", end: "10:00" });
  const [showQueue, setShowQueue] = useState(false);
  const [filter, setFilter] = useState("");

  const f = filter.trim().toLocaleLowerCase("pt-BR");
  const shownQueue = queue.filter((t) => !f || t.title.toLocaleLowerCase("pt-BR").includes(f)).slice(0, 30);
  const title = `${WEEKDAY_LONG[isoWeekday(day.date)]}, ${formatShortDate(day.date)}${day.date === today ? " · hoje" : ""}`;
  const loadText =
    load.capacityMin === 0
      ? "Dia de folga."
      : `${formatMinutes(load.plannedMin)} planejado de ${formatMinutes(load.capacityMin)}${load.over ? ": passou, vale aliviar." : "."}`;

  function addTask(e: FormEvent) {
    e.preventDefault();
    const title = taskTitle.trim();
    if (!title) return;
    setTaskTitle("");
    run(
      { type: "add-task", date: day.date, task: { id: `tmp-${Date.now()}`, title, estimatedMin: null, doneMin: 0, plannedTime: null, done: false, projectName: null, deadline: null } },
      () => quickPlanAction({ title, date: day.date }),
    );
  }

  function addAppt(e: FormEvent) {
    e.preventDefault();
    const title = appt.title.trim();
    if (!title) return toast.error("Dê um nome ao compromisso.");
    if (!appt.start || !appt.end || appt.end <= appt.start) return toast.error("O fim precisa ser depois do início.");
    setAppt({ title: "", start: appt.start, end: appt.end });
    run(
      { type: "add-appointment", date: day.date, appointment: { id: `tmp-${Date.now()}`, title, start: parseHHMM(appt.start), end: parseHHMM(appt.end) } },
      () => addAppointmentAction({ title, date: day.date, start: appt.start, end: appt.end }),
    );
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      {inDialog ? (
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{loadText}</DialogDescription>
        </DialogHeader>
      ) : (
        <div>
          <h2 className="text-xl first-letter:uppercase">{title}</h2>
          <p className="text-sm text-muted-foreground">{loadText}</p>
        </div>
      )}

      <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="Ritmo do dia">
        {CAPACITY_LEVELS.map((l) => (
          <button
            key={l}
            type="button"
            role="radio"
            aria-checked={day.level === l}
            disabled={past}
            onClick={() => day.level !== l && run({ type: "level", date: day.date, level: l }, () => setDayCapacityAction({ date: day.date, level: l }))}
            className={cn("rounded-full px-3 py-1 text-xs font-semibold disabled:opacity-60", day.level === l ? LEVEL_BG[l] : "bg-soft text-muted-foreground")}
          >
            {CAPACITY_LABEL[l]}
          </button>
        ))}
      </div>

      <section aria-labelledby="painel-comp" className="grid gap-2">
        <h3 id="painel-comp" className="flex items-center gap-1.5 text-sm font-extrabold">
          <CalendarClock className="size-4" aria-hidden /> Compromissos
        </h3>
        {day.appointments.length === 0 ? (
          <p className="text-xs text-muted-foreground">Nenhum.</p>
        ) : (
          <ul className="grid gap-1">
            {day.appointments.map((a) => (
              <li key={a.id} className="flex items-center gap-2 rounded-xl bg-laranja/20 px-3 py-1.5 text-sm">
                <span className="shrink-0 text-xs font-bold tabular-nums">
                  {formatHHMM(a.start)}–{formatHHMM(a.end)}
                </span>
                <span className="min-w-0 flex-1 truncate">{a.title}</span>
                {!a.id.startsWith("tmp-") && (
                  <button
                    type="button"
                    className="shrink-0 rounded-full p-1 hover:bg-card"
                    aria-label={`Excluir ${a.title}`}
                    onClick={() => run({ type: "remove-appointment", id: a.id }, () => deleteAppointmentAction({ id: a.id }))}
                  >
                    <X className="size-3.5" aria-hidden />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        {!past && (
          <form onSubmit={addAppt} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-1 sm:grid-cols-[minmax(0,1fr)_auto_auto_auto]">
            <Input value={appt.title} onChange={(e) => setAppt({ ...appt, title: e.target.value })} placeholder="Novo compromisso" aria-label="Nome do compromisso" maxLength={200} className="col-span-3 sm:col-span-1" />
            <Input type="time" value={appt.start} onChange={(e) => setAppt({ ...appt, start: e.target.value })} aria-label="Início" className="px-1.5 sm:w-[5.5rem]" />
            <Input type="time" value={appt.end} onChange={(e) => setAppt({ ...appt, end: e.target.value })} aria-label="Fim" className="px-1.5 sm:w-[5.5rem]" />
            <Button type="submit" size="icon-sm" aria-label="Adicionar compromisso">
              <Plus />
            </Button>
          </form>
        )}
      </section>

      <section aria-labelledby="painel-tarefas" className="grid gap-2">
        <h3 id="painel-tarefas" className="text-sm font-extrabold">
          Tarefas do dia
        </h3>
        {day.tasks.length === 0 ? (
          <p className="text-xs text-muted-foreground">Nenhuma tarefa neste dia.</p>
        ) : (
          <ul className="grid gap-1">
            {day.tasks.map((t) => {
              const tmp = t.id.startsWith("tmp-");
              return (
                <li key={t.id} className="flex items-center gap-2 rounded-xl bg-soft px-3 py-1.5 text-sm">
                  <Checkbox
                    checked={t.done}
                    disabled={tmp}
                    aria-label={t.done ? `Reabrir ${t.title}` : `Concluir ${t.title}`}
                    onCheckedChange={(v) =>
                      run({ type: "done", id: t.id, done: v === true }, () => setTaskStatusAction({ taskId: t.id, status: v === true ? "concluida" : "na_fila" }))
                    }
                  />
                  <span className={cn("min-w-0 flex-1", t.done && "line-through opacity-60")}>
                    <span className="block truncate">{t.title}</span>
                    {(t.projectName || t.plannedTime || t.deadline) && (
                      <span className="flex flex-wrap gap-x-2 text-[11px] text-muted-foreground">
                        {t.plannedTime && <span>{t.plannedTime}</span>}
                        {t.projectName && <span>{t.projectName}</span>}
                        {t.deadline && <span>prazo {formatShortDate(t.deadline)}</span>}
                      </span>
                    )}
                  </span>
                  {t.estimatedMin != null && <span className="shrink-0 text-xs text-muted-foreground">{formatMinutes(t.estimatedMin)}</span>}
                  {!t.done && !tmp && (
                    <button
                      type="button"
                      className="shrink-0 rounded-full p-1 hover:bg-card"
                      aria-label={`Tirar ${t.title} do dia`}
                      onClick={() => run({ type: "move", id: t.id, to: null }, () => planTaskAction({ taskId: t.id, date: null }))}
                    >
                      <X className="size-3.5" aria-hidden />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {!past && (
          <>
            <form onSubmit={addTask} className="flex gap-1">
              <Input value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} placeholder="Nova tarefa neste dia" aria-label="Nova tarefa" maxLength={200} />
              <Button type="submit" size="icon-sm" aria-label="Adicionar tarefa">
                <Plus />
              </Button>
            </form>
            <Button type="button" variant="ghost" size="sm" className="justify-self-start" onClick={() => setShowQueue((v) => !v)} aria-expanded={showQueue}>
              {showQueue ? <ChevronUp /> : <ChevronDown />} Puxar da fila ({queue.length})
            </Button>
            {showQueue && (
              <div className="grid gap-1 rounded-2xl bg-soft p-2">
                <Input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filtrar…" aria-label="Filtrar a fila" className="bg-card" />
                {shownQueue.length === 0 ? (
                  <p className="py-3 text-center text-xs text-muted-foreground">{queue.length === 0 ? "A fila está vazia." : "Nada com esse filtro."}</p>
                ) : (
                  <ul className="grid gap-0.5">
                    {shownQueue.map((t) => (
                      <li key={t.id}>
                        <button
                          type="button"
                          className="flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-left text-sm hover:bg-card"
                          onClick={() => run({ type: "move", id: t.id, to: day.date }, () => planTaskAction({ taskId: t.id, date: day.date }))}
                        >
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-semibold">{t.title}</span>
                            <span className="flex flex-wrap gap-x-2 text-[11px] text-muted-foreground">
                              <span>{t.estimatedMin != null ? formatMinutes(Math.max(t.estimatedMin - t.doneMin, 0)) : "sem estimativa"}</span>
                              {t.projectName && <span>{t.projectName}</span>}
                              {t.deadline && <span>prazo {formatShortDate(t.deadline)}</span>}
                            </span>
                          </span>
                          <Plus className="size-4 shrink-0" aria-hidden />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </>
        )}
      </section>

      {day.reminders.length > 0 && (
        <section aria-labelledby="painel-lembretes" className="grid gap-2">
          <h3 id="painel-lembretes" className="flex items-center gap-1.5 text-sm font-extrabold">
            <Bell className="size-4" aria-hidden /> Lembretes
          </h3>
          <ul className="grid gap-1">
            {day.reminders.map((r) => (
              <li key={r.id} className="flex items-center gap-2 rounded-xl bg-chiclete/20 px-3 py-1.5 text-sm">
                <Checkbox
                  checked={r.done}
                  aria-label={r.done ? `Reabrir ${r.title}` : `Marcar ${r.title}`}
                  onCheckedChange={(v) => run({ type: "reminder", id: r.id, done: v === true }, () => setReminderDoneAction({ id: r.id, done: v === true }))}
                />
                <span className={cn("min-w-0 flex-1 truncate", r.done && "line-through opacity-60")}>{r.title}</span>
                {r.time && <span className="shrink-0 text-xs tabular-nums">{r.time}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
