"use client";

import { Plus, X } from "lucide-react";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { createProjectAction } from "@/app/(app)/capture-actions";
import { AreaSelect } from "@/components/areas/area-ui";
import type { AreaView } from "@/components/calendar/types";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function ProjectFormDialog({
  open,
  onOpenChange,
  areas,
  initialName = "",
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  areas: AreaView[];
  initialName?: string;
}) {
  const [name, setName] = useState(initialName);
  const [areaId, setAreaId] = useState<string | null>(null);
  const [goal, setGoal] = useState("");
  const [steps, setSteps] = useState<string[]>([""]);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    if (open) {
      setName(initialName);
      setAreaId(null);
      setGoal("");
      setSteps([""]);
      setError(null);
    }
  }, [open, initialName]);

  const save = () =>
    start(async () => {
      const r = await createProjectAction({ name, areaId, goal, steps: steps.map((s) => s.trim()).filter(Boolean) });
      if (r.ok) {
        toast.success(r.message ?? "Projeto criado.");
        onOpenChange(false);
      } else setError(r.error ?? "Não foi possível criar.");
    });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Novo projeto</DialogTitle>
          <DialogDescription>Um projeto tem um fim. Os primeiros passos viram tarefas do projeto.</DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <div className="grid gap-1.5">
            <Label htmlFor="proj-nome">Nome</Label>
            <Input id="proj-nome" autoFocus maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: coleção de bastidores de março" />
          </div>
          <div className="grid gap-1.5">
            <Label>Área</Label>
            <AreaSelect areas={areas} value={areaId} onChange={setAreaId} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="proj-obj">Objetivo (opcional)</Label>
            <Input id="proj-obj" maxLength={500} value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="Como vou saber que terminou?" />
          </div>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium">Primeiros passos</span>
            {steps.map((s, i) => (
              <div key={i} className="flex gap-2">
                <Input
                  aria-label={`Passo ${i + 1}`}
                  maxLength={200}
                  value={s}
                  placeholder={i === 0 ? "Ex.: separar as peças" : ""}
                  onChange={(e) => setSteps(steps.map((x, j) => (j === i ? e.target.value : x)))}
                />
                {steps.length > 1 && (
                  <Button type="button" size="icon-sm" variant="ghost" aria-label="Remover passo" onClick={() => setSteps(steps.filter((_, j) => j !== i))}>
                    <X />
                  </Button>
                )}
              </div>
            ))}
            {steps.length < 10 && (
              <Button type="button" variant="ghost" size="sm" className="justify-self-start" onClick={() => setSteps([...steps, ""])}>
                <Plus /> Passo
              </Button>
            )}
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
            <Button type="submit" disabled={pending || !name.trim()}>Criar projeto</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
