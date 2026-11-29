"use client";

import { startTransition, useOptimistic } from "react";
import { toast } from "sonner";
import { applyListPatch, applyPending, type ListPatch } from "./optimistic";

type Result = { ok: boolean; message?: string; error?: string };

const EMPTY: ReadonlySet<string> = new Set();

/**
 * Lista com resposta imediata: `mutate` aplica a mudança na tela e chama a
 * ação do servidor numa transição. Erros aparecem num aviso e a tela volta
 * para os dados reais. Só o item em andamento fica marcado como "aguardando".
 */
export function useOptimisticList<T extends { id: string }>(items: T[]) {
  const [shown, apply] = useOptimistic(items, applyListPatch<T>);
  const [pending, setPending] = useOptimistic(EMPTY, applyPending);

  const mutate = (patch: ListPatch<T>, action: () => Promise<Result>, successMessage?: string) => {
    startTransition(async () => {
      apply(patch);
      setPending({ id: patch.id, on: true });
      const result = await action();
      if (!result.ok) toast.error(result.error ?? "Não foi possível salvar. A tela voltou ao estado anterior.");
      else if (successMessage !== undefined) toast.success(result.message ?? successMessage);
    });
  };

  return { items: shown, isPending: (id: string) => pending.has(id), mutate };
}
