/**
 * Regras puras do bloco livre (decisão 77): cronômetro que conta para cima,
 * aviso do próximo compromisso e divisão do tempo entre as tarefas.
 */
import type { Anchor } from "./flex";
import type { Minutes } from "./types";

/** Limite do bloco (igual ao do banco): um bloco esquecido aberto não vira um dia inteiro. */
export const MAX_BLOCK_MIN = 720;

/** Tempo decorrido do bloco, em ms, entre 0 e o limite. */
export function blockElapsedMs(startMs: number, nowMs: number): number {
  return Math.min(Math.max(nowMs - startMs, 0), MAX_BLOCK_MIN * 60_000);
}

/** Próximo compromisso ou trabalho que começa depois de agora (para o aviso discreto). */
export function nextAnchorAfter(anchors: readonly Pick<Anchor, "title" | "start">[], now: Minutes): { title: string; start: Minutes; inMin: Minutes } | null {
  const next = anchors.filter((a) => a.start > now).sort((a, b) => a.start - b.start)[0];
  return next ? { title: next.title, start: next.start, inMin: next.start - now } : null;
}

/** Divide os minutos em partes iguais; as primeiras tarefas ficam com o que sobra (igual ao banco). */
export function splitMinutes(total: number, parts: number): number[] {
  if (parts <= 0) return [];
  const base = Math.floor(Math.max(total, 0) / parts);
  const rest = Math.max(total, 0) % parts;
  return Array.from({ length: parts }, (_, i) => base + (i < rest ? 1 : 0));
}

/** Marca ou desmarca uma tarefa como feita, mantendo só ids do bloco. */
export function toggleDone(taskIds: readonly string[], doneIds: readonly string[], id: string): string[] {
  const done = new Set(doneIds);
  if (done.has(id)) done.delete(id);
  else done.add(id);
  return taskIds.filter((t) => done.has(t));
}
