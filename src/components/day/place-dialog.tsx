"use client";

import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { placeOccurrenceAction } from "@/app/(app)/day-actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatMinutes } from "@/lib/labels";
import type { UnplacedView } from "./types";

/** Encaixe manual de uma tarefa de casa sem horário. */
export function PlaceDialog({ item, defaultDate, onClose }: { item: UnplacedView | null; defaultDate: string; onClose: () => void }) {
  const [date, setDate] = useState(defaultDate);
  const [time, setTime] = useState("");
  const [warnings, setWarnings] = useState<string[] | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    setDate(defaultDate);
    setTime("");
    setWarnings(null);
  }, [item, defaultDate]);

  if (!item) return null;

  const place = (useTime: boolean, force = false) =>
    start(async () => {
      const r = await placeOccurrenceAction({ occurrenceId: item.occurrenceId, date, start: useTime ? time : null }, force);
      if (r.ok) {
        toast.success(r.message ?? "Encaixada.");
        onClose();
      } else if (r.warnings) setWarnings(r.warnings);
      else toast.error(r.error ?? "Não foi possível encaixar.");
    });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Encaixar “{item.title}”</DialogTitle>
          <DialogDescription>Duração: {formatMinutes(item.durationMin)}. Escolha o dia e, se quiser, um horário livre.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="enc-dia">Dia</Label>
            <Input id="enc-dia" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <Button type="button" variant="outline" disabled={pending} onClick={() => place(false)}>
            No bloco Casa desse dia
          </Button>
          <div className="grid gap-1.5">
            <Label htmlFor="enc-hora">Ou num horário livre</Label>
            <div className="flex gap-2">
              <Input id="enc-hora" type="time" step={300} value={time} onChange={(e) => setTime(e.target.value)} />
              <Button type="button" disabled={pending || !time} onClick={() => place(true)}>
                Encaixar
              </Button>
            </div>
          </div>
          {warnings && (
            <div role="alert" className="rounded-md border border-amber-300 bg-amber-50 p-2 text-sm text-amber-950">
              <p>Esse horário {warnings.join("; ")}.</p>
              <Button className="mt-2" size="xs" disabled={pending} onClick={() => place(true, true)}>
                Encaixar mesmo assim
              </Button>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
