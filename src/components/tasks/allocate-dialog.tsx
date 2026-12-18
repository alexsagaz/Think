"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { planTaskAction } from "@/app/(app)/today-actions";
import type { TaskView } from "@/components/day/types";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatShortDate, WEEKDAY_SHORT } from "@/lib/labels";
import { addDays, isoWeekday } from "@/lib/scheduler/time";

/**
 * Planejar a tarefa para um dia (decisão 70), com horário opcional. Substitui o
 * encaixe em blocos, que saiu com a rotina por capacidade.
 */
export function AllocateDialog({ task, today, onClose }: { task: TaskView | null; today: string; onClose: () => void }) {
  const [date, setDate] = useState(task?.plannedFor && task.plannedFor >= today ? task.plannedFor : today);
  const [time, setTime] = useState(task?.plannedTime ?? "");
  const [pending, start] = useTransition();
  if (!task) return null;

  const save = (d: string | null) =>
    start(async () => {
      const r = await planTaskAction({ taskId: task.id, date: d, time: d && time ? time : null });
      if (r.ok) {
        toast.success(r.message ?? "Planejada.");
        onClose();
      } else toast.error(r.error ?? "Não foi possível planejar.");
    });

  const quick = [today, addDays(today, 1), addDays(today, 2)];
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Planejar “{task.title}”</DialogTitle>
          <DialogDescription>Escolha o dia. O horário é opcional; a tarefa entra no plano do dia, que respeita a capacidade.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap gap-1.5">
          {quick.map((d, i) => (
            <Button key={d} size="sm" variant={date === d ? "default" : "outline"} onClick={() => setDate(d)}>
              {i === 0 ? "Hoje" : i === 1 ? "Amanhã" : `${WEEKDAY_SHORT[isoWeekday(d)]} ${formatShortDate(d)}`}
            </Button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div className="grid gap-1.5">
            <Label htmlFor="plan-data">Dia</Label>
            <Input id="plan-data" type="date" value={date} min={today} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="plan-hora">Horário (opcional)</Label>
            <Input id="plan-hora" type="time" step={300} value={time} onChange={(e) => setTime(e.target.value)} />
          </div>
        </div>
        <DialogFooter className="gap-2">
          {task.plannedFor && (
            <Button variant="ghost" disabled={pending} onClick={() => save(null)}>
              Tirar do plano
            </Button>
          )}
          <Button disabled={pending || !date} onClick={() => save(date)}>
            Planejar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
