"use client";

/**
 * Cobranças do dia (decisão 83): tarefas aguardando alguém com "cobrar em"
 * até hoje. "Recebi" volta a tarefa para em andamento; "Mais tarde" remarca.
 */
import { Check, Clock } from "lucide-react";
import { startTransition, useOptimistic, useState } from "react";
import { toast } from "sonner";
import { followUpQuickAction } from "@/app/(app)/task-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatShortDate } from "@/lib/labels";
import { followUpText, type FollowUpDue } from "@/lib/scheduler/follow-up";
import { addDays } from "@/lib/scheduler/time";

export function FollowUpsToday({ items: serverItems, today }: { items: FollowUpDue[]; today: string }) {
  const [items, remove] = useOptimistic(serverItems, (list, id: string) => list.filter((i) => i.id !== id));
  const [later, setLater] = useState<{ id: string; date: string } | null>(null);

  if (items.length === 0) return null;

  const act = (id: string, input: Parameters<typeof followUpQuickAction>[0]) =>
    startTransition(async () => {
      remove(id);
      setLater(null);
      const r = await followUpQuickAction(input);
      if (r.ok) toast.success(r.message ?? "Feito.");
      else toast.error(r.error ?? "Não foi possível salvar.");
    });

  return (
    <section aria-labelledby="cobrancas" className="grid grid-cols-[minmax(0,1fr)] gap-2 rounded-3xl bg-card p-4 ring-1 ring-rule sm:p-5">
      <h2 id="cobrancas" className="text-xl">
        Cobranças
      </h2>
      <ul className="grid grid-cols-[minmax(0,1fr)] divide-y divide-rule">
        {items.map((d) => (
          <li key={d.id} className="grid gap-2 py-2">
            <div className="min-w-0">
              <p className="text-[15px] leading-snug font-semibold break-words">{followUpText(d)}</p>
              <p className="text-xs text-muted-foreground">
                {d.lateDays === 0 ? "Combinado para hoje." : `Era para ${formatShortDate(d.followUpOn)} (${d.lateDays} ${d.lateDays === 1 ? "dia" : "dias"} atrás).`}
              </p>
            </div>
            {later?.id === d.id ? (
              <form
                className="flex flex-wrap items-center gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (later.date > today) act(d.id, { taskId: d.id, action: "adiar", followUpOn: later.date });
                }}
              >
                <label className="text-sm text-muted-foreground" htmlFor={`cobrar-${d.id}`}>
                  Cobrar de novo em
                </label>
                <Input id={`cobrar-${d.id}`} type="date" min={addDays(today, 1)} className="h-8 w-40" value={later.date} onChange={(e) => setLater({ id: d.id, date: e.target.value })} />
                <Button type="submit" size="sm" disabled={!later.date || later.date <= today}>
                  Remarcar
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => setLater(null)}>
                  Cancelar
                </Button>
              </form>
            ) : (
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => act(d.id, { taskId: d.id, action: "recebi" })}>
                  <Check /> Recebi
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setLater({ id: d.id, date: addDays(today, 3) })}>
                  <Clock /> Mais tarde
                </Button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
