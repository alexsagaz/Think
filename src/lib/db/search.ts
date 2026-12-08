/** Busca geral (Ctrl/Cmd+K) pela função `buscar` do banco (decisão 76). */
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { DbError, toDbError } from "./errors";

export const SEARCH_TYPES = ["nota", "tarefa", "projeto", "lembrete"] as const;
export type SearchType = (typeof SEARCH_TYPES)[number];

export interface SearchHit {
  type: SearchType;
  id: string;
  title: string;
  /** Tipo da nota, status da tarefa ou do projeto, ou data do lembrete. */
  detail: string | null;
}

const hit = z
  .object({ tipo: z.enum(SEARCH_TYPES), id: z.uuid(), titulo: z.string(), detalhe: z.string().nullable() })
  .transform((r): SearchHit => ({ type: r.tipo, id: r.id, title: r.titulo, detail: r.detalhe }));

export async function search(db: SupabaseClient, text: string, limit = 20): Promise<SearchHit[]> {
  const { data, error } = await db.rpc("buscar", { p_texto: text, p_limite: limit });
  if (error) throw toDbError("Buscar", error);
  const r = z.array(hit).safeParse(data ?? []);
  if (!r.success) throw new DbError("Buscar: resposta do banco em formato inesperado.", r.error);
  return r.data;
}
