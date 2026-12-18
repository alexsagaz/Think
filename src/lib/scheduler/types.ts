/**
 * Tipos de domínio compartilhados pelas regras puras de agendamento.
 * Sem dependências de rede, banco ou IA.
 */
import type { FollowUpStatus, TaskDep, TaskStep } from "./follow-up";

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
/**
 * Cor de área ou projeto (decisão 79): nome da paleta (`src/lib/colors.ts`)
 * ou personalizada no formato #rrggbb. Validada por `isValidColor`.
 */
export type AreaColor = string;

/** Área da vida (etiqueta editável): Casa, Estudos, You Bloom… */
export interface Area {
  id: string;
  name: string;
  color: AreaColor;
  icon: string | null;
  position: number;
  archived: boolean;
  hiddenInStats: boolean;
  legacyTheme: string | null;
  /** Área-mãe, quando é subárea (decisão 81). */
  parentId: string | null;
}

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
  /** Acompanhado como hábito no registro de execução. */
  isHabit: boolean;
  /** Área (etiqueta). `theme` fica só como histórico. */
  areaId: string | null;
}

export interface Routine {
  profiles: RoutineProfile[];
  blocks: RoutineBlock[];
  areas?: Area[];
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
  areaId: string | null;
  /** Horário padrão "HH:MM" (decisão 78), opcional. */
  preferredTime: string | null;
}

export interface UserPreferences {
  timezone: string;
  energyCurve: EnergyBand[];
  studyFocusMin: number;
  studyBreakMin: number;
  defaultMinSessionMin: number;
}

// ---------- Fase 2A: camada por data, tarefas e execução ----------

export const ITEM_SOURCES = ["rotina", "tarefa", "recorrencia", "externo", "compromisso"] as const;
export type ItemSource = (typeof ITEM_SOURCES)[number];

export const ITEM_STATUSES = ["planejado", "concluido", "parcial", "adiado", "cancelado", "nao_iniciado"] as const;
export type ItemStatus = (typeof ITEM_STATUSES)[number];

export const OUTCOMES = ["concluida", "parcial", "adiada", "nao_iniciada", "cancelada"] as const;
export type Outcome = (typeof OUTCOMES)[number];

export interface ChecklistStep {
  text: string;
  done: boolean;
}

/** Item de uma data (instância de bloco, tarefa encaixada ou tarefa de casa). */
export interface DayItem {
  id: string;
  date: string;
  start: Minutes;
  end: Minutes;
  source: ItemSource;
  blockId: string | null;
  taskId: string | null;
  occurrenceId: string | null;
  title: string;
  theme: Theme | null;
  status: ItemStatus;
  focus: string | null;
  checklist: ChecklistStep[];
}

export const TASK_STATUSES = ["na_fila", "agendada", "concluida", "cancelada"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export interface Task {
  id: string;
  title: string;
  notes: string | null;
  theme: Theme | null;
  areaId: string | null;
  projectId: string | null;
  priority: number;
  energyLevel: EnergyLevel | null;
  estimatedMin: number | null;
  deadlineAt: string | null;
  divisibility: "nao_divisivel" | "divisivel";
  minSessionMin: number | null;
  status: TaskStatus;
  timesPostponed: number;
  queuedAt: string;
  /** Minutos já feitos (soma das sessões). */
  doneMin: number;
  /** Plano do dia (decisão 70): data em que a usuária quer fazer, com horário opcional (HH:MM). */
  plannedFor: string | null;
  plannedTime: string | null;
  planPosition: number;
  completedAt: string | null;
  /** Acompanhamento (decisão 83): situação, separada do estado de planejamento. */
  followUpStatus: FollowUpStatus;
  /** Aguardando: quem, desde quando e quando cobrar. */
  waitingFor: string | null;
  waitingSince: string | null;
  followUpOn: string | null;
  blockedReason: string | null;
  /** Planejamento (opcionais). */
  nextAction: string | null;
  doneCriteria: string | null;
  waitDays: number | null;
  startOn: string | null;
  /** Etapas, na ordem. */
  steps: TaskStep[];
  /** Tarefas das quais esta depende (Fase 2). */
  dependsOn: TaskDep[];
  /** Quando a última dependência foi resolvida (aviso "Liberada"). */
  releasedAt: string | null;
}

export const OCCURRENCE_STATUSES = [
  "pendente",
  "agendada",
  "concluida",
  "parcial",
  "adiada",
  "cancelada",
  "nao_iniciada",
] as const;
export type OccurrenceStatus = (typeof OCCURRENCE_STATUSES)[number];

export interface Occurrence {
  id: string;
  activityId: string;
  originalDate: string;
  plannedDate: string;
  status: OccurrenceStatus;
  /** Horário só deste dia "HH:MM" (decisão 78). */
  plannedTime: string | null;
}
