/**
 * Regras puras da resposta otimista (decisão 53): aplicam na tela, na hora,
 * a mudança que o servidor ainda vai confirmar. Se o servidor recusar, a tela
 * volta sozinha para os dados reais (o React descarta o estado otimista).
 */
export type ListPatch<T> = { id: string; change: Partial<T> } | { id: string; remove: true };

export function applyListPatch<T extends { id: string }>(items: readonly T[], patch: ListPatch<T>): T[] {
  if ("remove" in patch) return items.filter((item) => item.id !== patch.id);
  return items.map((item) => (item.id === patch.id ? { ...item, ...patch.change } : item));
}

export type PendingChange = { id: string; on: boolean };

/** Conjunto de ids com uma ação em andamento ("aguardando" por item, não da lista toda). */
export function applyPending(set: ReadonlySet<string>, change: PendingChange): ReadonlySet<string> {
  const next = new Set(set);
  if (change.on) next.add(change.id);
  else next.delete(change.id);
  return next;
}
