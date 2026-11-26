"use client";

import { Plus } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { createAreaAction, updateAreaAction } from "@/app/(app)/capture-actions";
import { AREA_CLASSES, AREA_COLOR_LABEL } from "@/components/calendar/block-style";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AREA_COLORS, type Area, type AreaColor } from "@/lib/scheduler/types";
import { cn } from "@/lib/utils";

function ColorSelect({ value, onChange }: { value: AreaColor; onChange: (c: AreaColor) => void }) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as AreaColor)}>
      <SelectTrigger size="sm" className="w-32" aria-label="Cor">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {AREA_COLORS.map((c) => (
          <SelectItem key={c} value={c}>
            <span className={cn("inline-block size-2.5 rounded-full", AREA_CLASSES[c].dot)} /> {AREA_COLOR_LABEL[c]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function AreaRow({ area }: { area: Area }) {
  const [form, setForm] = useState({ name: area.name, color: area.color, icon: area.icon ?? "", archived: area.archived, hiddenInStats: area.hiddenInStats });
  const [pending, start] = useTransition();
  const dirty =
    form.name !== area.name || form.color !== area.color || form.icon !== (area.icon ?? "") || form.archived !== area.archived || form.hiddenInStats !== area.hiddenInStats;
  const save = () =>
    start(async () => {
      const r = await updateAreaAction({ id: area.id, ...form, icon: form.icon || null });
      if (r.ok) toast.success(r.message ?? "Salvo.");
      else toast.error(r.error ?? "Não foi possível salvar.");
    });
  return (
    <li className={cn("flex flex-wrap items-center gap-2 py-2 text-sm rule-dotted last:border-b-0", form.archived && "opacity-55")}>
      <span className={cn("size-2.5 shrink-0 rounded-full", AREA_CLASSES[form.color].dot)} aria-hidden />
      <Input className="h-8 w-14 px-2 text-center" maxLength={8} value={form.icon} onChange={(e) => setForm({ ...form, icon: e.target.value })} placeholder="ícone" aria-label="Ícone (opcional)" />
      <Input className="h-8 min-w-36 flex-1" maxLength={60} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} aria-label="Nome da área" />
      <ColorSelect value={form.color} onChange={(c) => setForm({ ...form, color: c })} />
      <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Checkbox checked={form.hiddenInStats} onCheckedChange={(c) => setForm({ ...form, hiddenInStats: c === true })} />
        fora dos indicadores
      </label>
      <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Checkbox checked={form.archived} onCheckedChange={(c) => setForm({ ...form, archived: c === true })} />
        arquivada
      </label>
      {dirty && (
        <Button size="sm" disabled={pending || !form.name.trim()} onClick={save}>
          Salvar
        </Button>
      )}
    </li>
  );
}

export function AreasManager({ areas }: { areas: Area[] }) {
  const [name, setName] = useState("");
  const [color, setColor] = useState<AreaColor>("areia");
  const [pending, start] = useTransition();
  const add = () =>
    start(async () => {
      const r = await createAreaAction({ name, color, icon: null });
      if (r.ok) {
        toast.success(r.message ?? "Área criada.");
        setName("");
      } else toast.error(r.error ?? "Não foi possível criar.");
    });
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
      <ul className="grid grid-cols-[minmax(0,1fr)] rounded-lg border bg-card px-3 sm:px-4">
        {areas.map((a) => <AreaRow key={a.id} area={a} />)}
      </ul>
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) add();
        }}
      >
        <Input className="h-8 min-w-40 flex-1" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="Nova área (ex.: Finanças)" aria-label="Nova área" />
        <ColorSelect value={color} onChange={setColor} />
        <Button type="submit" size="sm" variant="outline" disabled={pending || !name.trim()}>
          <Plus /> Criar área
        </Button>
      </form>
      <p className="text-xs text-muted-foreground">
        Áreas são etiquetas: organizam tarefas, projetos, ideias e blocos. “Fora dos indicadores” esconde a área do Registro.
      </p>
    </div>
  );
}
