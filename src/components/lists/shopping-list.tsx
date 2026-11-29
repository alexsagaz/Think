"use client";

import { useState, useTransition } from "react";
import { useOptimisticList } from "@/lib/client/use-optimistic-list";
import { toast } from "sonner";
import { addShoppingAction, clearBoughtAction, setShoppingDoneAction } from "@/app/(app)/capture-actions";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import type { ShoppingItem } from "@/lib/db/capture";

export function ShoppingList({ items: serverItems }: { items: ShoppingItem[] }) {
  // Marcar como comprado responde na hora (decisão 53).
  const { items, mutate } = useOptimisticList(serverItems);
  const [title, setTitle] = useState("");
  const [pending, start] = useTransition();
  const add = () =>
    start(async () => {
      const r = await addShoppingAction({ title });
      if (r.ok) setTitle("");
      else toast.error(r.error ?? "Não foi possível adicionar.");
    });
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (title.trim()) add();
        }}
      >
        <Input value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} placeholder="Adicionar item" aria-label="Novo item de compra" />
        <Button type="submit" disabled={pending || !title.trim()}>Adicionar</Button>
      </form>
      {items.length === 0 ? (
        <p className="rounded-lg border bg-card px-3 py-6 text-center text-sm text-muted-foreground">A lista está vazia.</p>
      ) : (
        <ul className="grid grid-cols-[minmax(0,1fr)] rounded-lg border bg-card px-3 sm:px-4">
          {items.map((i) => (
            <li key={i.id} className="flex items-center gap-3 py-2 text-sm rule-dotted last:border-b-0">
              <Checkbox
                checked={i.done}
                onCheckedChange={(c) => mutate({ id: i.id, change: { done: c === true } }, () => setShoppingDoneAction({ id: i.id, done: c === true }))}
                aria-label={`Comprado: ${i.title}`}
              />
              <span className={i.done ? "text-muted-foreground line-through" : ""}>{i.title}</span>
            </li>
          ))}
        </ul>
      )}
      {items.some((i) => i.done) && (
        <Button variant="ghost" size="sm" className="justify-self-start" onClick={() => start(async () => void (await clearBoughtAction()))}>
          Limpar itens comprados
        </Button>
      )}
    </div>
  );
}
