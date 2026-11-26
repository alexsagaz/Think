"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { saveWeekFocusAction } from "@/app/(app)/planning-actions";
import { AreaDot } from "@/components/areas/area-ui";
import type { AreaView } from "@/components/calendar/types";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

export function WeekFocus({
  weekStart,
  projects,
  areas,
  initial,
}: {
  weekStart: string;
  projects: { id: string; name: string; area: AreaView | null }[];
  areas: AreaView[];
  initial: { projectIds: string[]; areaIds: string[]; note: string };
}) {
  const [projectIds, setProjectIds] = useState(new Set(initial.projectIds));
  const [areaIds, setAreaIds] = useState(new Set(initial.areaIds));
  const [note, setNote] = useState(initial.note);
  const [pending, start] = useTransition();
  const toggle = (set: Set<string>, id: string, upd: (s: Set<string>) => void) => {
    const n = new Set(set);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    upd(n);
  };
  const save = () =>
    start(async () => {
      const r = await saveWeekFocusAction({ weekStart, focusProjectIds: [...projectIds], focusAreaIds: [...areaIds], note });
      if (r.ok) toast.success(r.message ?? "Salvo.");
      else toast.error(r.error ?? "Não foi possível salvar.");
    });
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <div className="grid gap-1.5">
        <h3 className="text-lg">Áreas em destaque</h3>
        <div className="flex flex-wrap gap-1.5">
          {areas.map((a) => (
            <button
              key={a.id}
              type="button"
              aria-pressed={areaIds.has(a.id)}
              onClick={() => toggle(areaIds, a.id, setAreaIds)}
              className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-sm", areaIds.has(a.id) ? "border-ink bg-secondary" : "text-muted-foreground")}
            >
              <AreaDot area={a} /> {a.name}
            </button>
          ))}
        </div>
      </div>
      <div className="grid gap-1.5">
        <h3 className="text-lg">Projetos em foco</h3>
        {projects.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhum projeto ativo. Crie pela captura (“Projeto”).</p>
        ) : (
          <ul className="grid grid-cols-[minmax(0,1fr)] rounded-lg border bg-card px-3">
            {projects.map((p) => (
              <li key={p.id} className="flex items-center gap-3 py-2 text-sm rule-dotted last:border-b-0">
                <Checkbox checked={projectIds.has(p.id)} onCheckedChange={() => toggle(projectIds, p.id, setProjectIds)} aria-label={`Foco: ${p.name}`} />
                <AreaDot area={p.area} />
                <span className="truncate">{p.name}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="grid gap-1.5">
        <h3 className="text-lg">Uma frase para a semana (opcional)</h3>
        <Textarea rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex.: terminar as peças da coleção sem atropelar o descanso" />
      </div>
      <div>
        <Button onClick={save} disabled={pending}>Salvar foco</Button>
      </div>
    </div>
  );
}
