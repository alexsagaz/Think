"use client";

import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { allocateTaskAction, getAllocationOptionsAction, type AllocationOption } from "@/app/(app)/day-actions";
import type { TaskView } from "@/components/day/types";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatMinutes } from "@/lib/labels";
import { formatHHMM } from "@/lib/scheduler/time";

export function AllocateDialog({ task, today, onClose }: { task: TaskView | null; today: string; onClose: () => void }) {
  const [date, setDate] = useState(today);
  const [options, setOptions] = useState<AllocationOption[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ blockId: string; warnings: string[] } | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    if (!task) return;
    setOptions(null);
    setConfirm(null);
    getAllocationOptionsAction({ taskId: task.id, date }).then((r) => {
      if (r.ok) {
        setOptions(r.data);
        setError(null);
      } else setError(r.error);
    });
  }, [task, date]);

  if (!task) return null;

  const allocate = (blockId: string, force = false) =>
    start(async () => {
      const r = await allocateTaskAction({ taskId: task.id, blockId, date }, force);
      if (r.ok) {
        toast.success(r.message ?? "Encaixada.");
        onClose();
      } else if (r.warnings) setConfirm({ blockId, warnings: r.warnings });
      else toast.error(r.error ?? "Não foi possível encaixar.");
    });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Encaixar “{task.title}”</DialogTitle>
          <DialogDescription>Escolha o dia e um bloco. Os blocos compatíveis aparecem primeiro.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-1.5">
          <Label htmlFor="enc-data">Dia</Label>
          <Input id="enc-data" type="date" value={date} min={today} onChange={(e) => setDate(e.target.value)} />
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        {confirm && (
          <div role="alert" className="rounded-md border border-tema-casa/60 bg-secondary p-2 text-sm text-ink">
            <p>Esta tarefa {confirm.warnings.join("; ")}.</p>
            <Button className="mt-2" size="xs" disabled={pending} onClick={() => allocate(confirm.blockId, true)}>
              Encaixar mesmo assim
            </Button>
          </div>
        )}
        {!options ? (
          <p className="text-sm text-muted-foreground">Carregando blocos…</p>
        ) : options.length === 0 ? (
          <p className="text-sm text-muted-foreground">Esse dia não tem blocos que recebem tarefas.</p>
        ) : (
          <ul className="grid grid-cols-[minmax(0,1fr)] gap-1">
            {[...options].sort((a, b) => a.issues.length - b.issues.length || a.start - b.start).map((o) => (
              <li key={o.blockId} className="flex items-center gap-2 rounded-md border px-2 py-1.5 text-sm">
                <span className="min-w-0">
                  <span className="block truncate font-medium">{o.title}</span>
                  <span className="block text-xs text-muted-foreground">
                    {formatHHMM(o.start)}–{formatHHMM(o.end)} · {formatMinutes(o.freeMinutes)} livres
                  </span>
                  {o.issues.length > 0 && <span className="block text-xs text-muted-foreground italic">{o.issues.join("; ")}</span>}
                </span>
                <Button className="ml-auto" size="xs" variant={o.issues.length ? "ghost" : "outline"} disabled={pending} onClick={() => allocate(o.blockId)}>
                  Encaixar
                </Button>
              </li>
            ))}
          </ul>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Fechar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
