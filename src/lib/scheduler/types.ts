/**
 * Tipos de domínio compartilhados pelas regras puras de agendamento.
 * Sem dependências de rede, banco ou IA.
 */

/** Dia da semana ISO: 1 = segunda … 7 = domingo. */
export const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;
export type Weekday = (typeof WEEKDAYS)[number];

/** Níveis de flexibilidade de um bloco. */
export const BLOCK_KINDS = [
  "ancora_fixa",
  "referencia_visual",
  "remanejavel_dia",
  "remanejavel_semana",
] as const;
export type BlockKind = (typeof BLOCK_KINDS)[number];

export const THEMES = [
  "conteudo",
  "artesanato",
  "edicao",
  "hobby",
  "estudos",
  "casa",
  "pessoal",
] as const;
export type Theme = (typeof THEMES)[number];

/** Energia: 1 = muito baixa … 5 = muito alta. */
export const ENERGY_LEVELS = [1, 2, 3, 4, 5] as const;
export type EnergyLevel = (typeof ENERGY_LEVELS)[number];

export const PROFILE_KEYS = ["standard", "thursday_exception", "weekend_light"] as const;
export type ProfileKey = (typeof PROFILE_KEYS)[number];

/** Minutos desde 00:00 (0–1440). */
export type Minutes = number;

export interface RoutineProfile {
  id: string;
  key: string;
  name: string;
  /** Dias atribuídos a este perfil. Cada dia pertence a no máximo um perfil. */
  weekdays: Weekday[];
}

export interface RoutineBlock {
  id: string;
  profileId: string;
  title: string;
  /** `null` = vale para todos os dias do perfil. */
  weekdays: Weekday[] | null;
  start: Minutes;
  end: Minutes;
  kind: BlockKind;
  theme: Theme | null;
  energyLevel: EnergyLevel | null;
  acceptsTasks: boolean;
  active: boolean;
  notes: string | null;
}

export interface Routine {
  profiles: RoutineProfile[];
  blocks: RoutineBlock[];
}

/** Faixa da curva de energia disponível ao longo do dia. */
export interface EnergyBand {
  start: Minutes;
  end: Minutes;
  level: EnergyLevel;
}

/** Atividade recorrente (entidade única; as ocorrências guardam o histórico). */
export interface RecurringActivity {
  id: string;
  title: string;
  theme: Theme | null;
  kind: BlockKind;
  weekdays: Weekday[];
  timesPerWeek: number | null;
  targetIntervalDays: number | null;
  durationMin: number;
  energyLevel: EnergyLevel | null;
  notes: string | null;
  active: boolean;
}

export interface UserPreferences {
  timezone: string;
  energyCurve: EnergyBand[];
  studyFocusMin: number;
  studyBreakMin: number;
  defaultMinSessionMin: number;
}
