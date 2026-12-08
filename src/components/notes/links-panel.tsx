"use client";

import {
  FileText,
  FolderKanban,
  ListTodo,
  Plus,
  Search,
  X,
} from "lucide-react";
import Link from "next/link";
import { startTransition, useMemo, useOptimistic, useState } from "react";
import { toast } from "sonner";
import { addLinkAction, removeLinkAction } from "@/app/(app)/notes-actions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { LinkType } from "@/lib/db/notes";
import { cn } from "@/lib/utils";

/** Um registro que pode ser ligado (nota, tarefa ou projeto). */
export interface RefOption {
  type: LinkType;
  id: string;
  title: string;
  /** Tarefa concluída, nota arquivada etc.: aparece mais apagado. */
  muted?: boolean;
}

export interface LinkedView extends RefOption {
  linkId: string;
}

const TYPE_LABEL: Record<LinkType, string> = {
  nota: "Notas",
  tarefa: "Tarefas",
  projeto: "Projetos",
};
const TYPE_ICON = {
  nota: FileText,
  tarefa: ListTodo,
  projeto: FolderKanban,
} as const;

export function hrefOf(r: { type: LinkType; id: string }): string {
  if (r.type === "nota") return `/notas/${r.id}`;
  if (r.type === "projeto") return `/projetos/${r.id}`;
  return `/execucao?tarefa=${r.id}`;
}

type Patch = { add: LinkedView } | { remove: string };

function reduce(list: LinkedView[], p: Patch): LinkedView[] {
  return "add" in p
    ? [...list, p.add]
    : list.filter((l) => l.linkId !== p.remove);
}

/**
 * Ligações de um registro com notas, tarefas e projetos (decisão 75). Vale nos
 * dois sentidos: o que liga aqui aparece também do outro lado.
 */
export function LinksPanel({
  self,
  linked,
  options,
  types = ["nota", "tarefa", "projeto"],
  title = "Ligações",
  action,
}: {
  self: { type: LinkType; id: string };
  linked: LinkedView[];
  options: RefOption[];
  types?: LinkType[];
  title?: string;
  /** Botão extra no cabeçalho (ex.: criar nota já ligada). */
  action?: React.ReactNode;
}) {
  const [shown, apply] = useOptimistic(linked, reduce);
  const [picking, setPicking] = useState(false);
  const [query, setQuery] = useState("");

  const taken = useMemo(
    () => new Set(shown.map((l) => `${l.type}:${l.id}`)),
    [shown],
  );
  const q = query.trim().toLowerCase();
  const candidates = options
    .filter(
      (o) =>
        types.includes(o.type) &&
        !(o.type === self.type && o.id === self.id) &&
        !taken.has(`${o.type}:${o.id}`),
    )
    .filter((o) => !q || o.title.toLowerCase().includes(q))
    .slice(0, 40);

  const add = (o: RefOption) => {
    setPicking(false);
    setQuery("");
    startTransition(async () => {
      apply({ add: { ...o, linkId: `temp-${o.type}-${o.id}` } });
      const r = await addLinkAction({ a: self, b: { type: o.type, id: o.id } });
      if (!r.ok) toast.error(r.error ?? "Não foi possível ligar.");
    });
  };

  const remove = (l: LinkedView) =>
    startTransition(async () => {
      apply({ remove: l.linkId });
      const r = await removeLinkAction({ linkId: l.linkId });
      if (!r.ok) toast.error(r.error ?? "Não foi possível desfazer.");
    });

  return (
    <section
      aria-label={title}
      className="grid grid-cols-[minmax(0,1fr)] gap-2"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg">{title}</h2>
        <span className="flex gap-1">
          {action}
          <Button size="sm" variant="outline" onClick={() => setPicking(true)}>
            <Plus /> Ligar
          </Button>
        </span>
      </div>
      {shown.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nada ligado ainda.</p>
      ) : (
        <ul className="grid grid-cols-[minmax(0,1fr)] gap-1">
          {shown.map((l) => {
            const Icon = TYPE_ICON[l.type];
            const temp = l.linkId.startsWith("temp-");
            return (
              <li
                key={l.linkId}
                className="flex items-center gap-2 rounded-xl bg-card px-3 py-1.5 text-sm ring-1 ring-rule"
              >
                <Icon className="size-4 shrink-0" aria-hidden />
                <Link
                  href={hrefOf(l)}
                  className={cn(
                    "min-w-0 flex-1 truncate hover:underline",
                    l.muted &&
                      "text-muted-foreground line-through decoration-1",
                  )}
                >
                  {l.title}
                </Link>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={`Desfazer ligação com ${l.title}`}
                  disabled={temp}
                  onClick={() => remove(l)}
                >
                  <X />
                </Button>
              </li>
            );
          })}
        </ul>
      )}

      <Dialog open={picking} onOpenChange={setPicking}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Ligar a…</DialogTitle>
            <DialogDescription>
              A ligação aparece dos dois lados.
            </DialogDescription>
          </DialogHeader>
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              autoFocus
              placeholder="Procurar pelo nome"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="pl-8"
              aria-label="Procurar registro"
            />
          </div>
          <div className="grid max-h-80 gap-3 overflow-y-auto">
            {types.map((t) => {
              const list = candidates.filter((c) => c.type === t);
              if (list.length === 0) return null;
              const Icon = TYPE_ICON[t];
              return (
                <div key={t} className="grid gap-1">
                  <h3 className="text-xs font-semibold text-muted-foreground">
                    {TYPE_LABEL[t]}
                  </h3>
                  {list.map((o) => (
                    <button
                      key={`${o.type}:${o.id}`}
                      type="button"
                      onClick={() => add(o)}
                      className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-soft"
                    >
                      <Icon className="size-4 shrink-0" aria-hidden />
                      <span
                        className={cn(
                          "min-w-0 flex-1 truncate",
                          o.muted && "text-muted-foreground",
                        )}
                      >
                        {o.title}
                      </span>
                    </button>
                  ))}
                </div>
              );
            })}
            {candidates.length === 0 && (
              <p className="text-sm text-muted-foreground">Nada encontrado.</p>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
