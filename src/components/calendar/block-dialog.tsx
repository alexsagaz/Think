"use client";

import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { deleteBlockAction, saveBlockAction } from "@/app/(app)/actions";
import type { ConflictView } from "@/app/(app)/action-types";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ENERGY_LABEL, KIND_DESCRIPTION, KIND_LABEL, THEME_LABEL, WEEKDAY_SHORT } from "@/lib/labels";
import { formatHHMM } from "@/lib/scheduler/time";
import {
  BLOCK_KINDS,
  ENERGY_LEVELS,
  THEMES,
  type BlockKind,
  type EnergyLevel,
  type Theme,
  type Weekday,
} from "@/lib/scheduler/types";
import { cn } from "@/lib/utils";
import { ConflictList } from "./conflict-list";
import type { BlockView, NewBlockDraft, ProfileView } from "./types";

interface FormState {
  id?: string;
  profileId: string;
  title: string;
  allDays: boolean;
  weekdays: Weekday[];
  start: string;
  end: string;
  kind: BlockKind;
  theme: Theme | "none";
  energy: `${EnergyLevel}` | "none";
  acceptsTasks: boolean;
  active: boolean;
  isHabit: boolean;
  notes: string;
}

function initialState(block: BlockView | null, draft: NewBlockDraft | null): FormState {
  if (block) {
    return {
      id: block.id,
      profileId: block.profileId,
      title: block.title,
      allDays: block.weekdays === null,
      weekdays: block.weekdays ?? block.appliesTo,
      start: formatHHMM(block.start),
      end: formatHHMM(block.end),
      kind: block.kind,
      theme: block.theme ?? "none",
      energy: block.energyLevel ? (String(block.energyLevel) as `${EnergyLevel}`) : "none",
      acceptsTasks: block.acceptsTasks,
      active: block.active,
      isHabit: block.isHabit,
      notes: block.notes ?? "",
    };
  }
  return {
    profileId: draft?.profileId ?? "",
    title: "",
    allDays: draft?.weekdays == null,
    weekdays: draft?.weekdays ?? [],
    start: formatHHMM(draft?.start ?? 600),
    end: formatHHMM(draft?.end ?? 660),
    kind: "remanejavel_dia",
    theme: "none",
    energy: "none",
    acceptsTasks: false,
    active: true,
    isHabit: false,
    notes: "",
  };
}

export interface BlockDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  profiles: ProfileView[];
  /** Bloco existente (edição) ou `null` (criação). */
  block: BlockView | null;
  draft?: NewBlockDraft | null;
}

export function BlockDialog({ open, onOpenChange, profiles, block, draft = null }: BlockDialogProps) {
  const [form, setForm] = useState<FormState>(() => initialState(block, draft));
  const [conflicts, setConflicts] = useState<ConflictView[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (open) {
      setForm(initialState(block, draft));
      setConflicts(null);
      setError(null);
      setFieldErrors({});
      setConfirmDelete(false);
    }
  }, [open, block, draft]);

  const profile = profiles.find((p) => p.id === form.profileId) ?? null;
  const update = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setConflicts(null);
  };

  const submit = (force: boolean) => {
    setError(null);
    setFieldErrors({});
    startTransition(async () => {
      const result = await saveBlockAction(
        {
          id: form.id,
          profileId: form.profileId,
          title: form.title,
          weekdays: form.allDays ? null : form.weekdays,
          start: form.start,
          end: form.end,
          kind: form.kind,
          theme: form.theme === "none" ? null : form.theme,
          energyLevel: form.energy === "none" ? null : (Number(form.energy) as EnergyLevel),
          acceptsTasks: form.acceptsTasks,
          active: form.active,
          isHabit: form.isHabit,
          notes: form.notes,
        },
        force,
      );
      if (result.ok) {
        toast.success(result.message ?? "Salvo.");
        onOpenChange(false);
      } else if (result.conflicts) {
        setConflicts(result.conflicts);
      } else {
        setError(result.error ?? "Não foi possível salvar.");
        setFieldErrors(result.fieldErrors ?? {});
      }
    });
  };

  const remove = () => {
    if (!form.id) return;
    startTransition(async () => {
      const result = await deleteBlockAction({ blockId: form.id! });
      if (result.ok) {
        toast.success(result.message ?? "Excluído.");
        onOpenChange(false);
      } else {
        setError(result.error ?? "Não foi possível excluir.");
      }
    });
  };

  const toggleDay = (day: Weekday) =>
    update("weekdays", form.weekdays.includes(day) ? form.weekdays.filter((d) => d !== day) : [...form.weekdays, day].sort());

  const err = (key: string) => (fieldErrors[key] ? <p className="text-xs text-destructive">{fieldErrors[key]}</p> : null);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{form.id ? "Editar bloco" : "Novo bloco"}</DialogTitle>
          <DialogDescription>
            Alterações valem para o modelo semanal{profile ? ` do perfil “${profile.name}”` : ""}.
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
            <Label htmlFor="bloco-titulo">Título</Label>
            <Input
              id="bloco-titulo"
              value={form.title}
              onChange={(e) => update("title", e.target.value)}
              maxLength={120}
              required
              aria-invalid={Boolean(fieldErrors.title)}
            />
            {err("title")}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="bloco-inicio">Início</Label>
              <Input
                id="bloco-inicio"
                type="time"
                step={300}
                value={form.start}
                onChange={(e) => update("start", e.target.value)}
                required
                aria-invalid={Boolean(fieldErrors.start)}
              />
              {err("start")}
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="bloco-fim">Fim</Label>
              <Input
                id="bloco-fim"
                type="time"
                step={300}
                value={form.end}
                onChange={(e) => update("end", e.target.value)}
                required
                aria-invalid={Boolean(fieldErrors.end)}
              />
              {err("end")}
            </div>
          </div>

          <div className="grid gap-1.5">
            <Label>Perfil</Label>
            <Select
              value={form.profileId}
              onValueChange={(v) => setForm((f) => ({ ...f, profileId: v, allDays: true, weekdays: [] }))}
            >
              <SelectTrigger aria-invalid={Boolean(fieldErrors.profileId)}>
                <SelectValue placeholder="Escolha um perfil" />
              </SelectTrigger>
              <SelectContent>
                {profiles.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {err("profileId")}
          </div>

          {profile && (
            <fieldset className="grid gap-2">
              <legend className="mb-1 text-sm font-medium">Dias</legend>
              <label className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={form.allDays}
                  onCheckedChange={(c) =>
                    setForm((f) => ({ ...f, allDays: c === true, weekdays: c === true ? [] : profile.weekdays }))
                  }
                />
                Todos os dias do perfil
              </label>
              {!form.allDays && (
                <div className="flex flex-wrap gap-1.5">
                  {profile.weekdays.map((day) => (
                    <button
                      key={day}
                      type="button"
                      onClick={() => toggleDay(day)}
                      aria-pressed={form.weekdays.includes(day)}
                      className={cn(
                        "rounded-md border px-2.5 py-1 text-sm",
                        form.weekdays.includes(day) ? "border-primary bg-primary text-primary-foreground" : "bg-background",
                      )}
                    >
                      {WEEKDAY_SHORT[day]}
                    </button>
                  ))}
                </div>
              )}
              {err("weekdays")}
            </fieldset>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label>Tipo</Label>
              <Select value={form.kind} onValueChange={(v) => update("kind", v as BlockKind)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {BLOCK_KINDS.map((k) => (
                    <SelectItem key={k} value={k}>
                      {KIND_LABEL[k]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">{KIND_DESCRIPTION[form.kind]}</p>
            </div>
            <div className="grid gap-1.5">
              <Label>Tema</Label>
              <Select value={form.theme} onValueChange={(v) => update("theme", v as FormState["theme"])}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Sem tema</SelectItem>
                  {THEMES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {THEME_LABEL[t]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label>Energia do bloco</Label>
              <Select value={form.energy} onValueChange={(v) => update("energy", v as FormState["energy"])}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Sem rótulo</SelectItem>
                  {ENERGY_LEVELS.map((e) => (
                    <SelectItem key={e} value={String(e)}>
                      {e} — {ENERGY_LABEL[e]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col justify-end gap-2 pb-1 text-sm">
              <label className="flex items-center gap-2">
                <Checkbox checked={form.acceptsTasks} onCheckedChange={(c) => update("acceptsTasks", c === true)} />
                Bloco produtivo (aceita tarefas)
              </label>
              <label className="flex items-center gap-2">
                <Checkbox checked={form.active} onCheckedChange={(c) => update("active", c === true)} />
                Ativo
              </label>
              <label className="flex items-center gap-2">
                <Checkbox checked={form.isHabit} onCheckedChange={(c) => update("isHabit", c === true)} />
                Acompanhar como hábito
              </label>
            </div>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="bloco-obs">Observações</Label>
            <Textarea
              id="bloco-obs"
              value={form.notes}
              onChange={(e) => update("notes", e.target.value)}
              maxLength={1000}
              rows={2}
            />
          </div>

          {conflicts && <ConflictList conflicts={conflicts} />}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}

          <DialogFooter className="gap-2 sm:justify-between">
            <div>
              {form.id &&
                (confirmDelete ? (
                  <div className="flex gap-2">
                    <Button type="button" variant="destructive" size="sm" onClick={remove} disabled={pending}>
                      Confirmar exclusão
                    </Button>
                    <Button type="button" variant="ghost" size="sm" onClick={() => setConfirmDelete(false)}>
                      Manter
                    </Button>
                  </div>
                ) : (
                  <Button type="button" variant="ghost" size="sm" onClick={() => setConfirmDelete(true)}>
                    Excluir
                  </Button>
                ))}
            </div>
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancelar
              </Button>
              {conflicts ? (
                <Button type="button" onClick={() => submit(true)} disabled={pending}>
                  Salvar mesmo assim
                </Button>
              ) : (
                <Button type="submit" disabled={pending}>
                  {pending ? "Salvando…" : "Salvar"}
                </Button>
              )}
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
