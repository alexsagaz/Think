"use client";

import { Plus } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { createAreaAction, updateAreaAction } from "@/app/(app)/capture-actions";
import { mergeAreaAction, setAreaParentAction } from "@/app/(app)/life-actions";
import { ColorDot, ColorPicker } from "./color-picker";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import type { Area, AreaColor } from "@/lib/scheduler/types";
import { cn } from "@/lib/utils";

const SELECT = "h-8 max-w-40 rounded-md border bg-card px-2 text-xs";

function AreaRow({ area, all }: { area: Area; all: Area[] }) {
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
  const [mergeTo, setMergeTo] = useState("");
  const hasChildren = all.some((a) => a.parentId === area.id);
  // Mãe possível: área ativa de primeiro nível que não seja ela mesma.
  const parents = all.filter((a) => a.id !== area.id && a.parentId === null && !a.archived);
  const others = all.filter((a) => a.id !== area.id && !a.archived);
  const target = others.find((a) => a.id === mergeTo);
  const act = (fn: () => Promise<{ ok: boolean; error?: string; message?: string }>) =>
    start(async () => {
      const r = await fn();
      if (r.ok) toast.success(r.message ?? "Salvo.");
      else toast.error(r.error ?? "Não foi possível salvar.");
    });
  return (
    <li className={cn("flex flex-wrap items-center gap-2 py-2 text-sm rule-dotted last:border-b-0", form.archived && "opacity-55", area.parentId && "pl-6")}>
      <ColorDot color={form.color} />
      <Input className="h-8 w-14 px-2 text-center" maxLength={8} value={form.icon} onChange={(e) => setForm({ ...form, icon: e.target.value })} placeholder="ícone" aria-label="Ícone (opcional)" />
      <Input className="h-8 min-w-36 flex-1" maxLength={60} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} aria-label="Nome da área" />
      <ColorPicker value={form.color} onChange={(c) => c && setForm({ ...form, color: c })} />
      <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Checkbox checked={form.hiddenInStats} onCheckedChange={(c) => setForm({ ...form, hiddenInStats: c === true })} />
        fora da roda e dos indicadores
      </label>
      {!area.archived && (
        <select
          className={SELECT}
          aria-label={`Área-mãe de ${area.name}`}
          value={area.parentId ?? ""}
          disabled={pending || hasChildren}
          title={hasChildren ? "Esta área tem subáreas" : "Tornar subárea de…"}
          onChange={(e) => act(() => setAreaParentAction({ id: area.id, parentId: e.target.value || null }))}
        >
          <option value="">área principal</option>
          {parents.map((p) => (
            <option key={p.id} value={p.id}>
              subárea de {p.name}
            </option>
          ))}
        </select>
      )}
      {!area.archived && (
        <select className={SELECT} aria-label={`Mesclar ${area.name} em outra área`} value={mergeTo} disabled={pending} onChange={(e) => setMergeTo(e.target.value)}>
          <option value="">mesclar em…</option>
          {others.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
      )}
      {target && (
        <span className="flex w-full flex-wrap items-center gap-2 rounded-xl bg-amarelo/30 px-3 py-2 text-xs">
          Passar tudo de “{area.name}” para “{target.name}” e arquivar “{area.name}”? Nada é apagado.
          <Button size="sm" disabled={pending} onClick={() => act(() => mergeAreaAction({ originId: area.id, targetId: target.id }))}>
            Mesclar
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setMergeTo("")}>
            Cancelar
          </Button>
        </span>
      )}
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

/** Mães seguidas das suas subáreas; arquivadas no fim. */
function ordered(areas: Area[]): Area[] {
  const byPos = [...areas].sort((a, b) => a.position - b.position || a.name.localeCompare(b.name, "pt-BR"));
  const tops = byPos.filter((a) => !a.archived && (a.parentId === null || !areas.some((p) => p.id === a.parentId)));
  const out = tops.flatMap((t) => [t, ...byPos.filter((c) => c.parentId === t.id && !c.archived)]);
  return [...out, ...byPos.filter((a) => !out.includes(a))];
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
        {ordered(areas).map((a) => (
          <AreaRow key={a.id} area={a} all={areas} />
        ))}
      </ul>
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) add();
        }}
      >
        <Input className="h-8 min-w-40 flex-1" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="Nova área (ex.: Finanças)" aria-label="Nova área" />
        <ColorPicker value={color} onChange={(c) => c && setColor(c)} />
        <Button type="submit" size="sm" variant="outline" disabled={pending || !name.trim()}>
          <Plus /> Criar área
        </Button>
      </form>
      <p className="text-xs text-muted-foreground">
        Áreas são etiquetas: organizam tarefas, projetos, ideias e blocos. Uma subárea soma o tempo e as tarefas na área-mãe. “Fora da roda e dos indicadores” esconde a área da roda da vida e do Registro. “Mesclar em…” passa tudo para outra área e arquiva esta.
      </p>
    </div>
  );
}
