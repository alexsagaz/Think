"use client";

import { Trash2 } from "lucide-react";
import { startTransition, useOptimistic, useState, useTransition } from "react";
import { toast } from "sonner";
import { addReminderAction, deleteReminderAction, setReminderDoneAction } from "@/app/(app)/capture-actions";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import type { Reminder } from "@/lib/db/capture";
import { formatShortDate, WEEKDAY_SHORT } from "@/lib/labels";
import { isoWeekday } from "@/lib/scheduler/time";

/** Linha de lembrete. Marcar e excluir respondem na hora (decisão 53). */
export function ReminderRow({ r: serverReminder, today }: { r: Reminder; today: string }) {
  const [r, patch] = useOptimistic(serverReminder, (cur: Reminder, change: Partial<Reminder> & { removed?: boolean }) => ({ ...cur, ...change }));
  const removed = (r as Reminder & { removed?: boolean }).removed === true;
  const run = (change: Partial<Reminder> & { removed?: boolean }, action: () => Promise<{ ok: boolean; error?: string }>) =>
    startTransition(async () => {
      patch(change);
      const result = await action();
      if (!result.ok) toast.error(result.error ?? "Não foi possível salvar. A tela voltou ao estado anterior.");
    });
  if (removed) return null;
  return (
    <li className="flex items-center gap-3 py-2 text-sm rule-dotted last:border-b-0">
      <Checkbox checked={r.done} onCheckedChange={(c) => run({ done: c === true }, () => setReminderDoneAction({ id: r.id, done: c === true }))} aria-label={`Feito: ${r.title}`} />
      <span className="w-20 shrink-0 text-xs text-muted-foreground">
        {r.remindOn === today ? "hoje" : `${WEEKDAY_SHORT[isoWeekday(r.remindOn)]} ${formatShortDate(r.remindOn)}`}
        {r.remindAt ? ` ${r.remindAt}` : ""}
      </span>
      <span className={`min-w-0 flex-1 truncate ${r.done ? "text-muted-foreground line-through" : ""} ${!r.done && r.remindOn < today ? "italic" : ""}`}>{r.title}</span>
      <Button size="icon-xs" variant="ghost" aria-label={`Excluir ${r.title}`} onClick={() => run({ removed: true }, () => deleteReminderAction({ id: r.id }))}>
        <Trash2 />
      </Button>
    </li>
  );
}

export function ReminderList({ reminders, today }: { reminders: Reminder[]; today: string }) {
  const [title, setTitle] = useState("");
  const [day, setDay] = useState(today);
  const [time, setTime] = useState("");
  const [pending, start] = useTransition();
  const add = () =>
    start(async () => {
      const r = await addReminderAction({ title, remindOn: day, remindAt: time || null });
      if (r.ok) {
        toast.success(r.message ?? "Lembrete criado.");
        setTitle("");
        setTime("");
      } else toast.error(r.error ?? "Não foi possível criar.");
    });
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (title.trim()) add();
        }}
      >
        <Input className="min-w-40 flex-1" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} placeholder="Lembrar de…" aria-label="Novo lembrete" />
        <Input className="w-40" type="date" value={day} onChange={(e) => setDay(e.target.value)} aria-label="Dia" />
        <Input className="w-28" type="time" step={300} value={time} onChange={(e) => setTime(e.target.value)} aria-label="Hora (opcional)" />
        <Button type="submit" disabled={pending || !title.trim()}>Criar</Button>
      </form>
      <p className="text-xs text-muted-foreground">Os lembretes aparecem no Hoje na data marcada. Avisos no celular chegam com o app instalável (Fase 4).</p>
      {reminders.length === 0 ? (
        <p className="rounded-lg border bg-card px-3 py-6 text-center text-sm text-muted-foreground">Nenhum lembrete.</p>
      ) : (
        <ul className="grid grid-cols-[minmax(0,1fr)] rounded-lg border bg-card px-3 sm:px-4">
          {reminders.map((r) => <ReminderRow key={r.id} r={r} today={today} />)}
        </ul>
      )}
    </div>
  );
}
