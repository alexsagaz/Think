"use client";

import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { addIdeaAction } from "@/app/(app)/capture-actions";
import { AreaSelect } from "@/components/areas/area-ui";
import type { AreaView } from "@/components/calendar/types";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export function IdeaFormDialog({ open, onOpenChange, areas, initialTitle = "" }: { open: boolean; onOpenChange: (o: boolean) => void; areas: AreaView[]; initialTitle?: string }) {
  const [title, setTitle] = useState(initialTitle);
  const [areaId, setAreaId] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const [pending, start] = useTransition();

  useEffect(() => {
    if (open) {
      setTitle(initialTitle);
      setAreaId(null);
      setNotes("");
    }
  }, [open, initialTitle]);

  const save = () =>
    start(async () => {
      const r = await addIdeaAction({ title, areaId, notes });
      if (r.ok) {
        toast.success(r.message ?? "Ideia guardada.");
        onOpenChange(false);
      } else toast.error(r.error ?? "Não foi possível guardar.");
    });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Nova ideia</DialogTitle>
          <DialogDescription>Fica no banco de ideias. Depois pode virar tarefa ou projeto.</DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <div className="grid gap-1.5">
            <Label htmlFor="ideia-titulo">Ideia</Label>
            <Input id="ideia-titulo" autoFocus maxLength={300} value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="grid gap-1.5">
            <Label>Área</Label>
            <AreaSelect areas={areas} value={areaId} onChange={setAreaId} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="ideia-notas">Notas (opcional)</Label>
            <Textarea id="ideia-notas" rows={3} maxLength={4000} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
            <Button type="submit" disabled={pending || !title.trim()}>Guardar ideia</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
