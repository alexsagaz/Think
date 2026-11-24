/**
 * Schemas zod das linhas do banco (validação em tempo de execução de tudo que
 * volta do Supabase) e das entradas das Server Actions.
 */
import { z } from "zod";
import { endsAfterStart, isValidHHMM, parseHHMM } from "@/lib/scheduler/time";
import {
  BLOCK_KINDS,
  ENERGY_LEVELS,
  THEMES,
  WEEKDAYS,
  type RecurringActivity,
  type RoutineBlock,
  type RoutineProfile,
  type UserPreferences,
  type Weekday,
} from "@/lib/scheduler/types";

export const weekdaySchema = z.literal(WEEKDAYS);
export const energySchema = z.literal(ENERGY_LEVELS);
export const kindSchema = z.enum(BLOCK_KINDS);
export const themeSchema = z.enum(THEMES);
const hhmmSchema = z.string().refine(isValidHHMM, "Horário inválido (use HH:MM)");

function sortWeekdays(days: Weekday[]): Weekday[] {
  return [...new Set(days)].sort((a, b) => a - b);
}

// ---------- Linhas do banco ----------

export const profileRowSchema = z
  .object({
    id: z.uuid(),
    key: z.string(),
    name: z.string(),
    weekdays: z.array(weekdaySchema),
  })
  .transform((r): RoutineProfile => ({ id: r.id, key: r.key, name: r.name, weekdays: sortWeekdays(r.weekdays) }));

export const blockRowSchema = z
  .object({
    id: z.uuid(),
    profile_id: z.uuid(),
    title: z.string(),
    weekdays: z.array(weekdaySchema).nullable(),
    start_time: hhmmSchema,
    end_time: hhmmSchema,
    kind: kindSchema,
    theme: themeSchema.nullable(),
    energy_level: energySchema.nullable(),
    accepts_tasks: z.boolean(),
    active: z.boolean(),
    notes: z.string().nullable(),
  })
  .transform(
    (r): RoutineBlock => ({
      id: r.id,
      profileId: r.profile_id,
      title: r.title,
      weekdays: r.weekdays ? sortWeekdays(r.weekdays) : null,
      start: parseHHMM(r.start_time),
      end: parseHHMM(r.end_time),
      kind: r.kind,
      theme: r.theme,
      energyLevel: r.energy_level,
      acceptsTasks: r.accepts_tasks,
      active: r.active,
      notes: r.notes,
    }),
  );

export const recurringRowSchema = z
  .object({
    id: z.uuid(),
    title: z.string(),
    theme: themeSchema.nullable(),
    kind: kindSchema,
    weekdays: z.array(weekdaySchema),
    times_per_week: z.number().int().nullable(),
    target_interval_days: z.number().int().nullable(),
    duration_min: z.number().int(),
    energy_level: energySchema.nullable(),
    notes: z.string().nullable(),
    active: z.boolean(),
  })
  .transform(
    (r): RecurringActivity => ({
      id: r.id,
      title: r.title,
      theme: r.theme,
      kind: r.kind,
      weekdays: sortWeekdays(r.weekdays),
      timesPerWeek: r.times_per_week,
      targetIntervalDays: r.target_interval_days,
      durationMin: r.duration_min,
      energyLevel: r.energy_level,
      notes: r.notes,
      active: r.active,
    }),
  );

export const preferencesRowSchema = z
  .object({
    timezone: z.string(),
    energy_curve: z.array(z.object({ start: hhmmSchema, end: hhmmSchema, level: energySchema })),
    study_focus_min: z.number().int(),
    study_break_min: z.number().int(),
    default_min_session_min: z.number().int(),
  })
  .transform(
    (r): UserPreferences => ({
      timezone: r.timezone,
      energyCurve: r.energy_curve.map((band) => ({
        start: parseHHMM(band.start),
        end: parseHHMM(band.end),
        level: band.level,
      })),
      studyFocusMin: r.study_focus_min,
      studyBreakMin: r.study_break_min,
      defaultMinSessionMin: r.default_min_session_min,
    }),
  );

// ---------- Entradas das ações ----------

const titleSchema = z.string().trim().min(1, "Informe um título.").max(120, "Use no máximo 120 caracteres.");

export const blockInputSchema = z
  .object({
    id: z.uuid().optional(),
    profileId: z.uuid("Escolha um perfil."),
    title: titleSchema,
    weekdays: z.array(weekdaySchema).min(1, "Escolha pelo menos um dia.").nullable(),
    start: hhmmSchema,
    end: hhmmSchema,
    kind: kindSchema,
    theme: themeSchema.nullable(),
    energyLevel: energySchema.nullable(),
    acceptsTasks: z.boolean(),
    active: z.boolean(),
    notes: z
      .string()
      .trim()
      .max(1000, "Use no máximo 1000 caracteres.")
      .nullable()
      .transform((v) => (v ? v : null)),
  })
  .refine((v) => endsAfterStart(v.start, v.end), {
    message: "O fim precisa ser depois do início.",
    path: ["end"],
  });
export type BlockInput = z.input<typeof blockInputSchema>;
export type ValidBlockInput = z.output<typeof blockInputSchema>;

export const moveBlockInputSchema = z
  .object({
    blockId: z.uuid(),
    weekday: weekdaySchema,
    start: hhmmSchema,
    end: hhmmSchema,
    /** "perfil": todos os dias em que o bloco vale; "dia": só neste dia da semana. */
    scope: z.enum(["perfil", "dia"]),
  })
  .refine((v) => endsAfterStart(v.start, v.end), {
    message: "O fim precisa ser depois do início.",
    path: ["end"],
  });
export type MoveBlockInput = z.input<typeof moveBlockInputSchema>;

export const assignWeekdayInputSchema = z.object({
  weekday: weekdaySchema,
  profileId: z.uuid(),
});

export const blockIdSchema = z.object({ blockId: z.uuid() });

export const toggleActiveInputSchema = z.object({ blockId: z.uuid(), active: z.boolean() });
