"use client";

import { Undo2 } from "lucide-react";
import { restoreInboxAction } from "@/app/(app)/capture-actions";
import { Button } from "@/components/ui/button";
import type { InboxItem } from "@/lib/db/capture";
import { formatShortDate } from "@/lib/labels";
import { useOptimisticList } from "@/lib/client/use-optimistic-list";
import { localPartsOf } from "@/lib/scheduler/time";

/** Itens arquivados na triagem (decisão 75): ficam aqui e podem voltar para a caixa. */
export function ArchivedInbox({ items: serverItems }: { items: InboxItem[] }) {
  const { items, isPending, mutate } = useOptimisticList(serverItems);
  if (items.length === 0) return null;
  return (
    <details className="rounded-3xl bg-card px-4 py-3 ring-1 ring-rule">
      <summary className="cursor-pointer text-sm font-semibold">Arquivados ({items.length})</summary>
      <ul className="mt-2 grid grid-cols-[minmax(0,1fr)]">
        {items.map((i) => (
          <li key={i.id} className="flex items-center gap-2 py-1.5 text-sm rule-dotted last:border-b-0">
            <span className="min-w-0 flex-1 break-words">{i.text}</span>
            <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{formatShortDate(localPartsOf(i.createdAt).date)}</span>
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={`Voltar para a triagem: ${i.text}`}
              title="Voltar para a triagem"
              disabled={isPending(i.id)}
              onClick={() => mutate({ id: i.id, remove: true }, () => restoreInboxAction({ id: i.id }), "Voltou para a triagem.")}
            >
              <Undo2 />
            </Button>
          </li>
        ))}
      </ul>
    </details>
  );
}
