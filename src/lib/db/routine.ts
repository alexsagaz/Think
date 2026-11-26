/**
 * Acesso a dados da rotina (perfis, blocos, recorrências e preferências).
 * Todas as respostas são validadas com zod; o RLS garante o isolamento por usuária.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { RecurringActivity, Routine, UserPreferences, Weekday } from "@/lib/scheduler/types";
import { toSeedPayload } from "@/lib/seed/rotina-base";
import { DbError, toDbError } from "./errors";
import {
  blockRowSchema,
  preferencesRowSchema,
  profileRowSchema,
  recurringRowSchema,
  type ValidBlockInput,
} from "./schemas";

const BLOCK_COLUMNS =
  "id, profile_id, title, weekdays, start_time, end_time, kind, theme, energy_level, accepts_tasks, active, notes, is_habit";

function parseRows<T>(schema: z.ZodType<T>, rows: unknown, action: string): T[] {
  const parsed = z.array(schema).safeParse(rows ?? []);
  if (!parsed.success) throw new DbError(`${action}: resposta do banco em formato inesperado.`, parsed.error);
  return parsed.data;
}

export async function loadRoutine(db: SupabaseClient): Promise<Routine> {
  const [profiles, blocks] = await Promise.all([
    db.from("routine_profiles").select("id, key, name, weekdays").order("created_at"),
    db.from("routine_blocks").select(BLOCK_COLUMNS).order("start_time"),
  ]);
  if (profiles.error) throw toDbError("Carregar perfis", profiles.error);
  if (blocks.error) throw toDbError("Carregar blocos", blocks.error);
  return {
    profiles: parseRows(profileRowSchema, profiles.data, "Carregar perfis"),
    blocks: parseRows(blockRowSchema, blocks.data, "Carregar blocos"),
  };
}

export async function loadRecurring(db: SupabaseClient): Promise<RecurringActivity[]> {
  const { data, error } = await db
    .from("recurring_activities")
    .select(
      "id, title, theme, kind, weekdays, times_per_week, target_interval_days, duration_min, energy_level, notes, active",
    )
    .order("created_at");
  if (error) throw toDbError("Carregar recorrências", error);
  return parseRows(recurringRowSchema, data, "Carregar recorrências");
}

export async function loadPreferences(db: SupabaseClient): Promise<UserPreferences | null> {
  const { data, error } = await db
    .from("user_preferences")
    .select("timezone, energy_curve, study_focus_min, study_break_min, default_min_session_min")
    .maybeSingle();
  if (error) throw toDbError("Carregar preferências", error);
  if (!data) return null;
  const parsed = preferencesRowSchema.safeParse(data);
  if (!parsed.success) throw new DbError("Carregar preferências: formato inesperado.", parsed.error);
  return parsed.data;
}

/** Grava a rotina-base se a usuária ainda não tiver nenhuma. Retorna `true` se gravou. */
export async function ensureRotinaBase(db: SupabaseClient): Promise<boolean> {
  const existing = await db.from("routine_profiles").select("id", { count: "exact", head: true });
  if (existing.error) throw toDbError("Verificar rotina", existing.error);
  if ((existing.count ?? 0) > 0) return false;
  const { data, error } = await db.rpc("aplicar_rotina_base", { payload: toSeedPayload() });
  if (error) throw toDbError("Criar rotina-base", error);
  return data === true;
}

function blockToRow(input: ValidBlockInput) {
  return {
    profile_id: input.profileId,
    title: input.title,
    weekdays: input.weekdays,
    start_time: input.start,
    end_time: input.end,
    kind: input.kind,
    theme: input.theme,
    energy_level: input.energyLevel,
    accepts_tasks: input.acceptsTasks,
    active: input.active,
    notes: input.notes,
    is_habit: input.isHabit,
  };
}

export async function insertBlock(db: SupabaseClient, input: ValidBlockInput): Promise<string> {
  const { data, error } = await db.from("routine_blocks").insert(blockToRow(input)).select("id").single();
  if (error) throw toDbError("Criar bloco", error);
  return z.object({ id: z.uuid() }).parse(data).id;
}

export async function updateBlock(db: SupabaseClient, id: string, input: ValidBlockInput): Promise<void> {
  const { data, error } = await db.from("routine_blocks").update(blockToRow(input)).eq("id", id).select("id");
  if (error) throw toDbError("Salvar bloco", error);
  if (!data || data.length === 0) throw new DbError("Salvar bloco: bloco não encontrado.");
}

export async function updateBlockTime(db: SupabaseClient, id: string, start: string, end: string): Promise<void> {
  const { data, error } = await db
    .from("routine_blocks")
    .update({ start_time: start, end_time: end })
    .eq("id", id)
    .select("id");
  if (error) throw toDbError("Mover bloco", error);
  if (!data || data.length === 0) throw new DbError("Mover bloco: bloco não encontrado.");
}

export async function setBlockActive(db: SupabaseClient, id: string, active: boolean): Promise<void> {
  const { data, error } = await db.from("routine_blocks").update({ active }).eq("id", id).select("id");
  if (error) throw toDbError("Atualizar bloco", error);
  if (!data || data.length === 0) throw new DbError("Atualizar bloco: bloco não encontrado.");
}

export async function deleteBlock(db: SupabaseClient, id: string): Promise<void> {
  const { data, error } = await db.from("routine_blocks").delete().eq("id", id).select("id");
  if (error) throw toDbError("Excluir bloco", error);
  if (!data || data.length === 0) throw new DbError("Excluir bloco: bloco não encontrado.");
}

/** Separa um dia de um bloco compartilhado (cópia só para aquele dia, com o novo horário). */
export async function splitBlock(
  db: SupabaseClient,
  params: { blockId: string; weekday: Weekday; start: string; end: string },
): Promise<string> {
  const { data, error } = await db.rpc("dividir_bloco", {
    p_block_id: params.blockId,
    p_weekday: params.weekday,
    p_start: params.start,
    p_end: params.end,
  });
  if (error) throw toDbError("Mover bloco", error);
  return z.uuid().parse(data);
}

/** Atribui um dia da semana a um perfil (removendo-o dos demais) numa transação. */
export async function assignWeekday(db: SupabaseClient, weekday: Weekday, profileId: string): Promise<void> {
  const { error } = await db.rpc("atribuir_dia_perfil", { p_weekday: weekday, p_profile_id: profileId });
  if (error) throw toDbError("Atribuir dia", error);
}
