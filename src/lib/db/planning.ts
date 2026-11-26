/** Propostas de planejamento (nada entra na agenda sem aprovação). */
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { toDbError } from "./errors";

export const proposalPayloadSchema = z.object({
  items: z.array(
    z.object({
      key: z.string(),
      activity_id: z.uuid(),
      original_date: z.string(),
      planned_date: z.string(),
      block_id: z.uuid().nullable(),
      start_at: z.string(),
      end_at: z.string(),
      title: z.string(),
      start: z.number(),
      end: z.number(),
      duration_min: z.number(),
    }),
  ),
  unplaced: z.array(
    z.object({
      key: z.string(),
      activity_id: z.uuid(),
      original_date: z.string(),
      planned_date: z.string(),
      title: z.string(),
      duration_min: z.number(),
      reason: z.enum(["sem_bloco_casa", "energia", "sem_tempo"]),
    }),
  ),
  capacity_min: z.number(),
  needed_min: z.number(),
});
export type ProposalPayload = z.infer<typeof proposalPayloadSchema>;

export interface Proposal {
  id: string;
  rangeStart: string;
  rangeEnd: string;
  status: string;
  payload: ProposalPayload;
}

const rowSchema = z.object({
  id: z.uuid(),
  range_start: z.string(),
  range_end: z.string(),
  status: z.string(),
  payload: proposalPayloadSchema,
});

export async function loadPendingProposal(db: SupabaseClient, weekStart: string): Promise<Proposal | null> {
  const { data, error } = await db
    .from("planning_proposals")
    .select("id, range_start, range_end, status, payload")
    .eq("type", "semana")
    .eq("status", "pendente")
    .eq("range_start", weekStart)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw toDbError("Carregar proposta", error);
  if (!data) return null;
  const r = rowSchema.safeParse(data);
  if (!r.success) return null;
  return { id: r.data.id, rangeStart: r.data.range_start, rangeEnd: r.data.range_end, status: r.data.status, payload: r.data.payload };
}

export async function createProposal(
  db: SupabaseClient,
  p: { weekStart: string; weekEnd: string; payload: ProposalPayload },
): Promise<string> {
  const expire = await db
    .from("planning_proposals")
    .update({ status: "expirada", decided_at: new Date().toISOString() })
    .eq("type", "semana")
    .eq("status", "pendente")
    .eq("range_start", p.weekStart);
  if (expire.error) throw toDbError("Gerar proposta", expire.error);
  const { data, error } = await db
    .from("planning_proposals")
    .insert({ type: "semana", range_start: p.weekStart, range_end: p.weekEnd, payload: p.payload })
    .select("id")
    .single();
  if (error) throw toDbError("Gerar proposta", error);
  return z.object({ id: z.uuid() }).parse(data).id;
}

export async function decideProposal(db: SupabaseClient, id: string, keys: string[]): Promise<number> {
  const { data, error } = await db.rpc("aprovar_proposta", { p_proposal_id: id, p_keys: keys });
  if (error) throw toDbError("Aprovar proposta", error);
  return z.number().parse(data);
}
