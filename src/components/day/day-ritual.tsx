"use client";

import { Moon } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { closeDayAction } from "@/app/(app)/planning-actions";
import { LoadBar } from "@/components/planning/load-bar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatMinutes } from "@/lib/labels";
import { formatHHMM } from "@/lib/scheduler/time";
import { OutcomeControl } from "./outcome-control";
import type { DayPlanView, ItemView } from "./types";

/** "Planejar o dia" (carga, vagos, lembretes) e "Encerrar o dia". */
export function DayRitual({ plan, reminders, vagos }: { plan: DayPlanView; reminders: number; vagos: number }) {
  const [closing, setClosing] = useState(false);
  const [pending, start] = useTransition();
  const { plannedMin, capacityMin, freeMin, over } = plan.load;
  const open: ItemView[] = [...plan.blocks.flatMap((b) => b.children), ...plan.loose].filter((i) => i.status === "planejado");

  const close = () =>
    start(async () => {
      const r = await closeDayAction({ date: plan.date });
      if (r.ok) {
        toast.success(r.message ?? "Dia encerrado.");
        setClosing(false);
      } else toast.error(r.error ?? "Não foi possível encerrar.");
    });

  return (
    <section aria-labelledby="plano-dia" className="grid gap-3 rounded-lg border bg-card p-4">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="plano-dia" className="text-xl">Plano do dia</h2>
        <Button size="sm" variant="ghost" onClick={() => setClosing(true)}>
          <Moon /> Encerrar o dia
        </Button>
      </div>
      <LoadBar planned={plannedMin} capacity={capacityMin} />
      <ul className="grid gap-1 text-sm">
        <li className={reminders ? "" : "text-muted-foreground"}>
          {reminders ? `☐ ${reminders} ${reminders === 1 ? "lembrete" : "lembretes"} para hoje` : "✓ Nenhum lembrete pendente"}
        </li>
        <li className={vagos ? "" : "text-muted-foreground"}>
          {vagos ? `☐ ${vagos} ${vagos === 1 ? "bloco vago" : "blocos vagos"}: defina o que fazer em cada um` : "✓ Todos os blocos de hoje têm o que fazer"}
        </li>
        <li className={over ? "text-area-terracota" : "text-muted-foreground"}>
          {over
            ? `⚠ Passou ${formatMinutes(plannedMin - capacityMin)} do tempo dos blocos. Vale tirar algo do dia (pode voltar para a fila).`
            : `✓ Sobram ${formatMinutes(freeMin)} livres nos blocos`}
        </li>
      </ul>

      <Dialog open={closing} onOpenChange={setClosing}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Encerrar o dia</DialogTitle>
            <DialogDescription>Marque o que aconteceu. O que ficar sem registro volta para a fila — sem culpa.</DialogDescription>
          </DialogHeader>
          {open.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nada pendente hoje.</p>
          ) : (
            <ul className="grid grid-cols-[minmax(0,1fr)] gap-1">
              {open.map((i) => (
                <li key={i.id} className="flex flex-wrap items-center gap-2 py-1.5 text-sm rule-dotted">
                  <span className="w-12 shrink-0 text-xs text-muted-foreground">{formatHHMM(i.start)}</span>
                  <span className="min-w-0 flex-1 truncate">{i.title}</span>
                  <OutcomeControl target={{ kind: "item", itemId: i.id }} status={i.status} compact />
                </li>
              ))}
            </ul>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setClosing(false)}>Fechar</Button>
            <Button onClick={close} disabled={pending}>{open.length ? "Mandar o resto de volta para a fila" : "Encerrar"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
