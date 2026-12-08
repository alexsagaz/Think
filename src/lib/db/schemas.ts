/**
 * Schemas zod das linhas do banco (validação em tempo de execução de tudo que
 * volta do Supabase) e das entradas das Server Actions.
 */
import { z } from "zod";
import { isValidColor } from "@/lib/colors";
import { endsAfterStart, isValidHHMM, parseHHMM } from "@/lib/scheduler/time";
import {
  BLOCK_KINDS,
  ENERGY_LEVELS,
  ITEM_SOURCES,
  ITEM_STATUSES,
  OCCURRENCE_STATUSES,
  OUTCOMES,
  TASK_STATUSES,
  THEMES,
  WEEKDAYS,
  type Area,
  type Occurrence,
  type RecurringActivity,
  type Task,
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
    is_habit: z.boolean(),
    area_id: z.uuid().nullable().optional(),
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
      isHabit: r.is_habit,
      areaId: r.area_id ?? null,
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
    area_id: z.uuid().nullable().optional(),
    preferred_time: z.string().nullable().optional(),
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
      areaId: r.area_id ?? null,
      preferredTime: r.preferred_time ? r.preferred_time.slice(0, 5) : null,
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
    areaId: z.uuid().nullable(),
    energyLevel: energySchema.nullable(),
    acceptsTasks: z.boolean(),
    active: z.boolean(),
    isHabit: z.boolean().default(false),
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

// ---------- Fase 2A ----------

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const PROJECT_STATUSES = ["ideia", "ativo", "pausado", "concluido"] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export const projectRowSchema = z
  .object({
    id: z.uuid(),
    name: z.string(),
    archived: z.boolean(),
    status: z.enum(PROJECT_STATUSES),
    goal: z.string().nullable(),
    notes: z.string().nullable(),
    area_id: z.uuid().nullable(),
    color: z.string().nullable().optional(),
  })
  .transform((r) => ({
    id: r.id,
    name: r.name,
    archived: r.archived,
    status: r.status,
    goal: r.goal,
    notes: r.notes,
    areaId: r.area_id,
    /** Cor própria (decisão 79); sem cor, usa a da área. */
    color: r.color && isValidColor(r.color) ? r.color : null,
  }));

export const areaRowSchema = z
  .object({
    id: z.uuid(),
    name: z.string(),
    color: z.string().refine(isValidColor),
    icon: z.string().nullable(),
    position: z.number().int(),
    archived: z.boolean(),
    hidden_in_stats: z.boolean(),
    legacy_theme: z.string().nullable(),
    parent_id: z.uuid().nullable().optional(),
  })
  .transform(
    (r): Area => ({
      id: r.id,
      name: r.name,
      color: r.color,
      icon: r.icon,
      position: r.position,
      archived: r.archived,
      hiddenInStats: r.hidden_in_stats,
      legacyTheme: r.legacy_theme,
      parentId: r.parent_id ?? null,
    }),
  );
export type Project = z.output<typeof projectRowSchema>;

export const taskRowSchema = z
  .object({
    id: z.uuid(),
    title: z.string(),
    notes: z.string().nullable(),
    theme: themeSchema.nullable(),
    area_id: z.uuid().nullable(),
    project_id: z.uuid().nullable(),
    priority: z.number().int(),
    energy_level: energySchema.nullable(),
    estimated_min: z.number().int().nullable(),
    deadline_at: z.string().nullable(),
    divisibility: z.enum(["nao_divisivel", "divisivel"]),
    min_session_min: z.number().int().nullable(),
    status: z.enum(TASK_STATUSES),
    times_postponed: z.number().int(),
    queued_at: z.string(),
    planned_for: isoDate.nullable().optional(),
    planned_time: z.string().nullable().optional(),
    plan_position: z.number().int().optional(),
    completed_at: z.string().nullable().optional(),
    task_sessions: z.array(z.object({ minutes: z.number().int() })).optional(),
  })
  .transform(
    (r): Task => ({
      id: r.id,
      title: r.title,
      notes: r.notes,
      theme: r.theme,
      areaId: r.area_id,
      projectId: r.project_id,
      priority: r.priority,
      energyLevel: r.energy_level,
      estimatedMin: r.estimated_min,
      deadlineAt: r.deadline_at,
      divisibility: r.divisibility,
      minSessionMin: r.min_session_min,
      status: r.status,
      timesPostponed: r.times_postponed,
      queuedAt: r.queued_at,
      doneMin: (r.task_sessions ?? []).reduce((s, x) => s + x.minutes, 0),
      plannedFor: r.planned_for ?? null,
      plannedTime: r.planned_time ? r.planned_time.slice(0, 5) : null,
      planPosition: r.plan_position ?? 0,
      completedAt: r.completed_at ?? null,
    }),
  );

export const checklistSchema = z
  .array(z.object({ text: z.string().trim().min(1).max(140), done: z.boolean() }))
  .max(4, "Use no máximo 4 passos.");

/** Linha de scheduled_items (start/end convertidos para minutos locais depois). */
export const itemRowSchema = z.object({
  id: z.uuid(),
  date: isoDate,
  start_at: z.string(),
  end_at: z.string(),
  source: z.enum(ITEM_SOURCES),
  routine_block_id: z.uuid().nullable(),
  task_id: z.uuid().nullable(),
  occurrence_id: z.uuid().nullable(),
  title: z.string(),
  theme: themeSchema.nullable(),
  status: z.enum(ITEM_STATUSES),
  focus: z.string().nullable(),
  checklist: z.unknown(),
});
export type ItemRow = z.output<typeof itemRowSchema>;

export const occurrenceRowSchema = z
  .object({
    id: z.uuid(),
    activity_id: z.uuid(),
    original_date: isoDate,
    planned_date: isoDate,
    status: z.enum(OCCURRENCE_STATUSES),
    planned_time: z.string().nullable().optional(),
  })
  .transform(
    (r): Occurrence => ({
      id: r.id,
      activityId: r.activity_id,
      originalDate: r.original_date,
      plannedDate: r.planned_date,
      status: r.status,
      plannedTime: r.planned_time ? r.planned_time.slice(0, 5) : null,
    }),
  );

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .optional()
    .transform((v) => (v ? v : null));

export const taskInputSchema = z.object({
  id: z.uuid().optional(),
  title: z.string().trim().min(1, "Informe um título.").max(200, "Use no máximo 200 caracteres."),
  notes: optionalText(4000),
  areaId: z.uuid().nullable().optional().transform((v) => v ?? null),
  projectId: z.uuid().nullable().optional().transform((v) => v ?? null),
  newProjectName: optionalText(80),
  priority: z.number().int().min(1).max(5).default(3),
  energyLevel: energySchema.nullable().optional().transform((v) => v ?? null),
  estimatedMin: z.number().int().min(5, "Mínimo de 5 min.").max(1440).nullable().optional().transform((v) => v ?? null),
  deadline: isoDate.nullable().optional().transform((v) => v ?? null),
  divisibility: z.enum(["nao_divisivel", "divisivel"]).default("nao_divisivel"),
  minSessionMin: z.number().int().min(5).max(600).nullable().optional().transform((v) => v ?? null),
});
export type TaskInput = z.input<typeof taskInputSchema>;

export const blockPlanInputSchema = z.object({
  blockId: z.uuid(),
  date: isoDate,
  focus: optionalText(300),
  checklist: checklistSchema,
});
export type BlockPlanInput = z.input<typeof blockPlanInputSchema>;

export const allocateInputSchema = z.object({
  taskId: z.uuid(),
  blockId: z.uuid(),
  date: isoDate,
});

export const placeAtInputSchema = z.object({
  itemKind: z.enum(["tarefa", "ocorrencia"]),
  id: z.uuid(),
  date: isoDate,
  start: hhmmSchema,
  blockId: z.uuid().nullable(),
});

export const executionInputSchema = z.object({
  itemId: z.uuid(),
  outcome: z.enum(OUTCOMES),
  actualMin: z.number().int().min(0).max(1440).nullable().optional().transform((v) => v ?? null),
  notes: optionalText(1000),
});

export const blockExecutionInputSchema = z.object({
  blockId: z.uuid(),
  date: isoDate,
  outcome: z.enum(OUTCOMES),
  actualMin: z.number().int().min(0).max(1440).nullable().optional().transform((v) => v ?? null),
});
