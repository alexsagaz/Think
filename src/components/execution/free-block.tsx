"use client";

import { Bell, Check, Footprints, Home, Play, Trash2, X } from "lucide-react";
import { startTransition, useEffect, useOptimistic, useState } from "react";
import { toast } from "sonner";
import { discardBlockAction, finishBlockAction, setBlockDoneAction } from "@/app/(app)/execution-actions";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useNowMinutes } from "@/lib/client/use-now";
import type { FreeBlock } from "@/lib/db/execution";
import { formatMinutes } from "@/lib/labels";
import { blockElapsedMs, nextAnchorAfter, toggleDone } from "@/lib/scheduler/free-block";
import { formatClock } from "@/lib/scheduler/pomodoro";
import { formatHHMM, localPartsOf } from "@/lib/scheduler/time";
import { cn } from "@/lib/utils";

export const PENDING_BLOCK_ID = "pendente";

export interface BlockView extends FreeBlock {
  /** Títulos das tarefas do bloco, na ordem de `taskIds`. */
  titles: Record<string, string>;
}

const draftKey = (id: string) => `execucao:bloco:${id}`;

function readDraft(id: string): string {
  try {
    return localStorage.getItem(draftKey(id)) ?? "";
  } catch {
    return "";
  }
}

function writeDraft(id: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(draftKey(id));
    else localStorage.setItem(draftKey(id), value);
  } catch {
    // armazenamento indisponível: segue sem rascunho
  }
}

/** Montagem do bloco: as tarefas escolhidas na lista ao lado. */
export function FreeBlockSetup({
  selected,
  onRemove,
  onStart,
  max,
}: {
  selected: { id: string; title: string }[];
  onRemove: (id: string) => void;
  onStart: () => void;
  max: number;
}) {
  return (
    <section className="grid grid-cols-[minmax(0,1fr)] content-start gap-4 rounded-xl border bg-card p-4" aria-labelledby="bloco-livre">
      <div>
        <p className="text-xs uppercase tracking-wide text-muted-foreground">Bloco livre</p>
        <h2 id="bloco-livre" className="text-xl">
          Várias coisas, um tempo só
        </h2>
        <p className="text-sm text-muted-foreground">
          Para saídas e afazeres no mesmo caminho. O cronômetro conta para cima, sem hora para acabar. Não conta como foco.
        </p>
      </div>
      {selected.length === 0 ? (
        <p className="rounded-lg border border-dashed px-3 py-6 text-center text-sm text-muted-foreground">Escolha as tarefas na lista (até {max}).</p>
      ) : (
        <ul className="grid grid-cols-[minmax(0,1fr)] gap-1">
          {selected.map((t) => (
            <li key={t.id} className="flex items-center gap-2 rounded-lg bg-secondary px-3 py-2 text-sm">
              <span className="min-w-0 flex-1 break-words">{t.title}</span>
              <Button size="icon-xs" variant="ghost" aria-label={`Tirar do bloco: ${t.title}`} onClick={() => onRemove(t.id)}>
                <X />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <Button onClick={onStart} disabled={selected.length === 0} className="justify-self-start">
        <Play /> Começar bloco livre
      </Button>
    </section>
  );
}

/** Bloco em andamento: cronômetro, tarefas para marcar, aviso do próximo compromisso e "Voltei". */
export function FreeBlockRunning({
  block,
  anchors,
  initialNow,
  onClosed,
}: {
  block: BlockView;
  anchors: { title: string; start: number }[];
  initialNow: number;
  /** Tira o bloco da tela de forma otimista (chamado dentro da transição). */
  onClosed: () => void;
}) {
  const pending = block.id === PENDING_BLOCK_ID;
  // Marcação salva (sem recarregar a página) e a otimista por cima dela.
  const [savedDone, setSavedDone] = useState(block.doneIds);
  const [doneIds, setOptimisticDone] = useOptimistic(savedDone);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const nowMin = useNowMinutes(initialNow);
  const [notes, setNotes] = useState("");

  useEffect(() => {
    if (!pending) setNotes(readDraft(block.id));
  }, [block.id, pending]);

  useEffect(() => {
    setNowMs(Date.now());
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const elapsed = blockElapsedMs(Date.parse(block.startedAt), nowMs);

  // Tempo decorrido no título da aba.
  useEffect(() => {
    const original = document.title;
    return () => {
      document.title = original;
    };
  }, []);
  useEffect(() => {
    document.title = `${formatClock(elapsed)} · Bloco livre`;
  }, [elapsed]);

  const next = nextAnchorAfter(anchors, nowMin);

  const toggle = (id: string) => {
    if (pending) return;
    const nextDone = toggleDone(block.taskIds, doneIds, id);
    startTransition(async () => {
      setOptimisticDone(nextDone);
      const r = await setBlockDoneAction({ blockId: block.id, doneIds: nextDone });
      if (!r.ok) toast.error(r.error ?? "Não foi possível marcar. A tela voltou ao estado anterior.");
      else setSavedDone(nextDone);
    });
  };

  const finish = () => {
    if (pending) return;
    const n = notes;
    startTransition(async () => {
      onClosed();
      const r = await finishBlockAction({ blockId: block.id, notes: n });
      if (r.ok) {
        writeDraft(block.id, null);
        toast.success(r.message ?? "Bloco registrado.");
      } else toast.error(r.error ?? "Não foi possível encerrar. O bloco continua aberto.");
    });
  };

  const discard = () => {
    if (pending) return;
    startTransition(async () => {
      onClosed();
      const r = await discardBlockAction({ blockId: block.id });
      if (r.ok) {
        writeDraft(block.id, null);
        toast.success(r.message ?? "Bloco descartado.");
      } else toast.error(r.error ?? "Não foi possível descartar.");
    });
  };

  const doneCount = doneIds.length;
  const startedAt = formatHHMM(localPartsOf(block.startedAt).minutes);

  return (
    <section className="grid grid-cols-[minmax(0,1fr)] content-start gap-4 rounded-xl border bg-card p-4" aria-labelledby="bloco-andamento">
      <div>
        <p className="flex items-center gap-1.5 text-xs uppercase tracking-wide text-muted-foreground">
          <Footprints className="size-3.5" aria-hidden /> Bloco livre em andamento
        </p>
        <h2 id="bloco-andamento" className="text-xl">
          {block.taskIds.length === 1 ? (block.titles[block.taskIds[0]!] ?? "Tarefa") : `${block.taskIds.length} tarefas`}
        </h2>
      </div>

      <div className="grid justify-items-center gap-1 py-2">
        <div role="timer" aria-label="Tempo decorrido" className="font-serif text-6xl tabular-nums sm:text-7xl">
          {formatClock(elapsed)}
        </div>
        <p className="text-sm text-muted-foreground">
          Saiu às {startedAt} · {formatMinutes(Math.floor(elapsed / 60_000))} até agora
        </p>
      </div>

      {next && (
        <p className="flex items-center gap-2 rounded-lg bg-secondary px-3 py-2 text-sm">
          <Bell className="size-4 shrink-0" aria-hidden />
          <span className="min-w-0">
            Às {formatHHMM(next.start)} você tem <b className="break-words">{next.title}</b> (em {formatMinutes(next.inMin)}).
          </span>
        </p>
      )}

      <div className="grid gap-2">
        <h3 className="text-sm font-medium">
          Tarefas <span className="font-normal text-muted-foreground">({doneCount}/{block.taskIds.length})</span>
        </h3>
        <ul className="grid grid-cols-[minmax(0,1fr)] gap-1">
          {block.taskIds.map((id) => {
            const done = doneIds.includes(id);
            const title = block.titles[id] ?? "Tarefa";
            return (
              <li key={id} className="flex items-center gap-3 rounded-lg px-1 py-1">
                <button
                  type="button"
                  onClick={() => toggle(id)}
                  disabled={pending}
                  aria-pressed={done}
                  aria-label={done ? `Desmarcar: ${title}` : `Feito: ${title}`}
                  className={cn(
                    "grid size-7 shrink-0 place-items-center rounded-full border-2 border-oliva-profundo transition-colors",
                    done && "animate-[bloom_.35s_ease-out] border-chiclete bg-chiclete",
                  )}
                >
                  {done && <Check className="size-4" aria-hidden />}
                </button>
                <span className={cn("min-w-0 flex-1 text-sm break-words", done && "text-muted-foreground line-through")}>{title}</span>
              </li>
            );
          })}
        </ul>
        <p className="text-xs text-muted-foreground">Ao voltar, as marcadas ficam concluídas e as outras continuam na fila.</p>
      </div>

      <div className="grid gap-1">
        <Label htmlFor="notas-bloco" className="text-xs">
          Anotações (opcional)
        </Label>
        <Textarea
          id="notas-bloco"
          rows={2}
          maxLength={1000}
          value={notes}
          disabled={pending}
          onChange={(e) => {
            setNotes(e.target.value);
            writeDraft(block.id, e.target.value);
          }}
          placeholder="Algo para lembrar (ex.: trocar o produto na semana que vem)"
        />
      </div>

      <div className="flex flex-wrap gap-2">
        <Button onClick={finish} disabled={pending}>
          <Home /> Voltei
        </Button>
        <Button variant="ghost" className="ml-auto text-muted-foreground" onClick={discard} disabled={pending} title="Descartar bloco começado por engano (não conta tempo)">
          <Trash2 /> Descartar
        </Button>
      </div>
    </section>
  );
}
