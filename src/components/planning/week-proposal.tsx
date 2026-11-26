"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { decideProposalAction, proposeWeekAction } from "@/app/(app)/planning-actions";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import type { Proposal } from "@/lib/db/planning";
import { formatMinutes, formatShortDate, WEEKDAY_SHORT } from "@/lib/labels";
import { UNPLACED_LABEL } from "@/lib/scheduler/place-occurrences";
import { formatHHMM, isoWeekday } from "@/lib/scheduler/time";

export function WeekProposal({ weekStart, proposal }: { weekStart: string; proposal: Proposal | null }) {
  const [selected, setSelected] = useState<Set<string>>(() => new Set(proposal?.payload.items.map((i) => i.key) ?? []));
  const [pending, start] = useTransition();

  const generate = () =>
    start(async () => {
      const r = await proposeWeekAction({ date: weekStart });
      if (r.ok) toast.success(r.message ?? "Proposta gerada.");
      else toast.error(r.error ?? "Não foi possível gerar.");
    });

  const decide = (keys: string[]) =>
    start(async () => {
      if (!proposal) return;
      const r = await decideProposalAction({ proposalId: proposal.id, keys });
      if (r.ok) toast.success(r.message ?? "Feito.");
      else toast.error(r.error ?? "Não foi possível concluir.");
    });

  if (!proposal) {
    return (
      <div className="grid gap-2 rounded-lg border bg-card p-4 text-sm">
        <p>O app gera as tarefas de casa da semana (plantas, roupas, limpeza) e propõe um horário nos blocos Casa. Nada entra na agenda antes de você aprovar.</p>
        <div>
          <Button onClick={generate} disabled={pending}>{pending ? "Gerando…" : "Gerar proposta da semana"}</Button>
        </div>
      </div>
    );
  }

  const { items, unplaced, capacity_min, needed_min } = proposal.payload;
  const byDay = new Map<string, typeof items>();
  for (const i of items) byDay.set(i.planned_date, [...(byDay.get(i.planned_date) ?? []), i]);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <p className="rounded-md border bg-muted/40 px-3 py-2 text-sm">
        Tempo livre nos blocos Casa: <strong>{formatMinutes(capacity_min)}</strong> · tarefas de casa pedem <strong>{formatMinutes(needed_min)}</strong>.
        {needed_min > capacity_min && " O que não couber fica sem horário, e você pode encaixar à mão."}
      </p>

      {items.length > 0 && (
        <section className="grid grid-cols-[minmax(0,1fr)] gap-2" aria-labelledby="propostos">
          <h2 id="propostos" className="font-medium">Horários propostos</h2>
          {[...byDay.entries()].sort().map(([date, list]) => (
            <div key={date} className="rounded-lg border bg-card">
              <div className="border-b px-3 py-1.5 text-sm font-medium">
                {WEEKDAY_SHORT[isoWeekday(date)]} {formatShortDate(date)}
              </div>
              <ul className="divide-y">
                {list.sort((a, b) => a.start - b.start).map((i) => (
                  <li key={i.key} className="flex items-center gap-3 px-3 py-1.5 text-sm">
                    <Checkbox
                      checked={selected.has(i.key)}
                      onCheckedChange={(c) => {
                        const next = new Set(selected);
                        if (c === true) next.add(i.key);
                        else next.delete(i.key);
                        setSelected(next);
                      }}
                      aria-label={`Aprovar ${i.title}`}
                    />
                    <span className="w-24 shrink-0 tabular-nums text-xs text-muted-foreground">{formatHHMM(i.start)}–{formatHHMM(i.end)}</span>
                    <span className="min-w-0 flex-1 truncate">{i.title}</span>
                    {i.planned_date !== i.original_date && (
                      <span className="text-xs text-muted-foreground">era {WEEKDAY_SHORT[isoWeekday(i.original_date)]}</span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      )}

      {unplaced.length > 0 && (
        <section className="grid grid-cols-[minmax(0,1fr)] gap-1.5" aria-labelledby="sem-horario">
          <h2 id="sem-horario" className="font-medium">Sem horário ({unplaced.length})</h2>
          <ul className="grid grid-cols-[minmax(0,1fr)] gap-1">
            {unplaced.map((u) => (
              <li key={u.key} className="rounded-md border border-dashed bg-card px-3 py-1.5 text-sm">
                {u.title} <span className="text-xs text-muted-foreground">· {WEEKDAY_SHORT[isoWeekday(u.planned_date)]} {formatShortDate(u.planned_date)} · {formatMinutes(u.duration_min)} · {UNPLACED_LABEL[u.reason]}</span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">Ao aprovar, elas ficam na lista “sem horário” do Hoje para encaixe manual.</p>
        </section>
      )}

      <div className="flex flex-wrap gap-2">
        <Button onClick={() => decide([...selected])} disabled={pending || selected.size === 0}>
          Aprovar selecionados ({selected.size})
        </Button>
        <Button variant="outline" onClick={() => decide(items.map((i) => i.key))} disabled={pending || items.length === 0}>
          Aprovar tudo
        </Button>
        <Button variant="ghost" onClick={() => decide([])} disabled={pending}>
          Rejeitar
        </Button>
        <Button variant="ghost" onClick={generate} disabled={pending}>
          Gerar de novo
        </Button>
      </div>
    </div>
  );
}
