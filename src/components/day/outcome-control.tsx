"use client";

import { Check, MoreHorizontal } from "lucide-react";
import { startTransition, useOptimistic, useState } from "react";
import { toast } from "sonner";
import { markBlockAction, registerExecutionAction } from "@/app/(app)/day-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ITEM_STATUS_LABEL, OUTCOME_LABEL } from "@/lib/labels";
import type { ItemStatus, Outcome } from "@/lib/scheduler/types";
import { cn } from "@/lib/utils";

export type OutcomeTarget = { kind: "item"; itemId: string } | { kind: "block"; blockId: string; date: string };

const STATUS_STYLE: Record<ItemStatus, string> = {
  planejado: "",
  concluido: "bg-card text-tema-hobby border-tema-hobby/50",
  parcial: "bg-card text-tema-estudos border-tema-estudos/50",
  adiado: "bg-stone-100 text-stone-700 border-stone-200",
  cancelado: "bg-stone-100 text-stone-600 border-stone-200",
  nao_iniciado: "bg-stone-100 text-stone-700 border-stone-200",
};

const OUTCOME_TO_STATUS: Record<Outcome, ItemStatus> = {
  concluida: "concluido",
  parcial: "parcial",
  adiada: "adiado",
  cancelada: "cancelado",
  nao_iniciada: "nao_iniciado",
};

/** Registro rápido do que aconteceu (não punitivo: parcial é avanço, cancelar não é falha). */
export function OutcomeControl({ target, status: serverStatus, compact = false }: { target: OutcomeTarget; status: ItemStatus | null; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const [minutes, setMinutes] = useState("");
  // Resposta imediata: o novo status aparece na hora; o servidor confirma depois (decisão 53).
  const [status, setOptimisticStatus] = useOptimistic(serverStatus);
  const [pending, setPending] = useOptimistic(false);

  const record = (outcome: Outcome) => {
    const actualMin = minutes ? Number(minutes) : null;
    setOpen(false);
    setMinutes("");
    startTransition(async () => {
      setOptimisticStatus(OUTCOME_TO_STATUS[outcome]);
      setPending(true);
      const result =
        target.kind === "item"
          ? await registerExecutionAction({ itemId: target.itemId, outcome, actualMin })
          : await markBlockAction({ blockId: target.blockId, date: target.date, outcome, actualMin });
      if (result.ok) toast.success(result.message ?? "Registrado.");
      else toast.error(result.error ?? "Não foi possível registrar. A tela voltou ao estado anterior.");
    });
  };

  if (status && status !== "planejado" && !open) {
    return (
      <span className="flex items-center gap-1">
        <span className={cn("rounded border px-1.5 py-0.5 text-xs", STATUS_STYLE[status], pending && "opacity-70")} aria-busy={pending}>{ITEM_STATUS_LABEL[status]}</span>
        <button type="button" className="text-xs text-muted-foreground underline underline-offset-2" onClick={() => setOpen(true)}>
          alterar
        </button>
      </span>
    );
  }

  return (
    <span className="flex flex-wrap items-center gap-1">
      <Button type="button" size="xs" variant="outline" disabled={pending} onClick={() => record("concluida")} aria-label="Marcar como feito">
        <Check /> {compact ? "" : "Feito"}
      </Button>
      {!open ? (
        <Button type="button" size="icon-xs" variant="ghost" onClick={() => setOpen(true)} aria-label="Outros registros">
          <MoreHorizontal />
        </Button>
      ) : (
        <>
          {(["parcial", "adiada", "nao_iniciada", "cancelada"] as const).map((o) => (
            <Button key={o} type="button" size="xs" variant="ghost" disabled={pending} onClick={() => record(o)}>
              {OUTCOME_LABEL[o]}
            </Button>
          ))}
          <Input
            type="number"
            min={0}
            max={1440}
            inputMode="numeric"
            placeholder="min"
            value={minutes}
            onChange={(e) => setMinutes(e.target.value)}
            className="h-6 w-16 px-1.5 text-xs"
            aria-label="Duração real em minutos (opcional)"
          />
          <Button type="button" size="xs" variant="ghost" onClick={() => setOpen(false)}>
            fechar
          </Button>
        </>
      )}
    </span>
  );
}
