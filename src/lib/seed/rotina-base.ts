/**
 * Rotina-base inicial (Seção 6 do prompt de desenvolvimento), editável pela usuária.
 * Fonte única do seed: validada por zod, testada e enviada ao banco pela função
 * `aplicar_rotina_base` (transação única e idempotente).
 *
 * Confirmações da usuária (24/11/2026): preparo do jantar 20:45–21:30; última
 * refeição do Asta às 22:00; dobrar roupas na segunda.
 */
import { z } from "zod";
import { endsAfterStart, isValidHHMM, parseHHMM } from "@/lib/scheduler/time";
import {
  BLOCK_KINDS,
  ENERGY_LEVELS,
  PROFILE_KEYS,
  THEMES,
  WEEKDAYS,
  type BlockKind,
  type EnergyLevel,
  type Routine,
  type Theme,
  type Weekday,
} from "@/lib/scheduler/types";

const hhmm = z.string().refine(isValidHHMM, "Horário inválido (use HH:MM)");
const weekday = z.literal(WEEKDAYS);
const energy = z.literal(ENERGY_LEVELS);

const seedBlockSchema = z
  .object({
    title: z.string().min(1).max(120),
    weekdays: z.array(weekday).min(1).nullable(),
    start: hhmm,
    end: hhmm,
    kind: z.enum(BLOCK_KINDS),
    theme: z.enum(THEMES).nullable(),
    energyLevel: energy.nullable(),
    acceptsTasks: z.boolean(),
    active: z.boolean(),
    notes: z.string().max(1000).nullable(),
    isHabit: z.boolean(),
  })
  .refine((b) => endsAfterStart(b.start, b.end), "O fim precisa ser depois do início");

const seedProfileSchema = z.object({
  key: z.enum(PROFILE_KEYS),
  name: z.string().min(1).max(80),
  weekdays: z.array(weekday),
  blocks: z.array(seedBlockSchema),
});

const seedRecurringSchema = z.object({
  title: z.string().min(1).max(120),
  theme: z.enum(THEMES).nullable(),
  kind: z.enum(BLOCK_KINDS),
  weekdays: z.array(weekday),
  timesPerWeek: z.number().int().min(1).max(14).nullable(),
  targetIntervalDays: z.number().int().min(1).max(60).nullable(),
  durationMin: z.number().int().min(1).max(600),
  energyLevel: energy.nullable(),
  notes: z.string().max(1000).nullable(),
});

export const rotinaBaseSchema = z.object({
  preferences: z.object({
    timezone: z.string().min(1),
    energyCurve: z.array(z.object({ start: hhmm, end: hhmm, level: energy })).min(1),
    studyFocusMin: z.number().int().min(5).max(180),
    studyBreakMin: z.number().int().min(0).max(60),
    defaultMinSessionMin: z.number().int().min(5).max(240),
  }),
  profiles: z.array(seedProfileSchema).min(1),
  recurring: z.array(seedRecurringSchema),
});

export type RotinaBaseSeed = z.infer<typeof rotinaBaseSchema>;
type SeedBlock = z.infer<typeof seedBlockSchema>;

function block(
  title: string,
  start: string,
  end: string,
  kind: BlockKind,
  energyLevel: EnergyLevel | null,
  extra: Partial<Pick<SeedBlock, "weekdays" | "theme" | "acceptsTasks" | "active" | "notes" | "isHabit">> = {},
): SeedBlock {
  return {
    title,
    start,
    end,
    kind,
    energyLevel,
    weekdays: extra.weekdays ?? null,
    theme: (extra.theme ?? null) as Theme | null,
    acceptsTasks: extra.acceptsTasks ?? false,
    active: extra.active ?? true,
    notes: extra.notes ?? null,
    isHabit: extra.isHabit ?? false,
  };
}

// Bloco Casa (decisão da usuária, 27/11/2026): manhã nos dias úteis, mais longo no fim de semana.
const casaNotes = "Tarefas de casa recorrentes (plantas, roupas, limpeza).";
const casaManha = block("Casa", "07:40", "08:00", "remanejavel_dia", 3, { theme: "casa", acceptsTasks: true, notes: casaNotes });
const casaFimDeSemana = block("Casa", "09:30", "11:00", "remanejavel_dia", 3, { theme: "casa", acceptsTasks: true, notes: casaNotes });

// Âncoras da manhã (comuns a dias úteis e quinta)
const astaManha = block("Alimentar Asta e tomar remédios", "06:00", "06:15", "ancora_fixa", 2);
const cassioAsta = block("Cássio limpa o Asta", "06:30", "06:45", "referencia_visual", null);
const paginasMatinais = block("Páginas matinais", "07:00", "07:40", "ancora_fixa", 3, { isHabit: true });
const academia = block("Academia / exercício", "08:00", "09:00", "ancora_fixa", 4, {
  notes: "Inclui 15 min brincando com o Asta ao finalizar.",
  isHabit: true,
});
const banho = block("Banho e escovar os dentes", "09:00", "09:30", "ancora_fixa", 3);

// Blocos a partir das 11:30 (comuns a dias úteis e quinta)
const tardeENoite: SeedBlock[] = [
  block("Preparar almoço + brincar com Asta", "11:30", "12:00", "ancora_fixa", 3, {
    notes: "15 min brincando com o Asta.",
  }),
  block("Almoço + alimentar Asta", "12:00", "12:45", "ancora_fixa", 3),
  block("Pausa pessoal, higiene e descanso", "13:45", "15:00", "ancora_fixa", 2),
  block("Hobby ou leitura", "15:00", "16:00", "remanejavel_dia", 2, { theme: "hobby", acceptsTasks: true }),
  block("Brincar com Asta", "16:00", "16:15", "ancora_fixa", 2),
  block("Alimentar Asta", "17:00", "17:10", "ancora_fixa", 2),
  block("Bloco de estudos", "17:10", "19:10", "remanejavel_dia", 4, {
    theme: "estudos",
    acceptsTasks: true,
    notes: "Ciclos de 45 min de foco + 15 min de pausa.",
  }),
  block("Preparo do jantar", "20:45", "21:30", "remanejavel_dia", 1),
  block("Jantar", "21:30", "22:00", "ancora_fixa", 1),
  block("Alimentar Asta", "22:00", "22:10", "ancora_fixa", 1),
];

function blocoTematico(weekday: Weekday, theme: Theme, nome: string): SeedBlock {
  return block(`Bloco temático — ${nome}`, "09:30", "11:00", "remanejavel_semana", 4, {
    weekdays: [weekday],
    theme,
    acceptsTasks: true,
  });
}

export const ROTINA_BASE: RotinaBaseSeed = {
  preferences: {
    timezone: "America/Sao_Paulo",
    // Curva inicial (editável): manhã alta, tarde em queda, fim de tarde com foco
    // estruturado para estudos, noite muito baixa.
    energyCurve: [
      { start: "00:00", end: "06:00", level: 1 },
      { start: "06:00", end: "08:00", level: 3 },
      // Energia 5 (decisão 58).
      { start: "08:00", end: "09:30", level: 5 },
      { start: "09:30", end: "12:00", level: 4 },
      { start: "12:00", end: "15:00", level: 3 },
      { start: "15:00", end: "17:00", level: 2 },
      { start: "17:00", end: "19:30", level: 4 },
      { start: "19:30", end: "21:00", level: 2 },
      { start: "21:00", end: "24:00", level: 1 },
    ],
    studyFocusMin: 45,
    studyBreakMin: 15,
    defaultMinSessionMin: 30,
  },
  profiles: [
    {
      key: "standard",
      name: "Dias úteis (padrão)",
      weekdays: [1, 2, 3, 5],
      blocks: [
        astaManha,
        cassioAsta,
        paginasMatinais,
        academia,
        banho,
        blocoTematico(1, "conteudo", "Conteúdo"),
        blocoTematico(2, "artesanato", "Artesanato"),
        blocoTematico(3, "edicao", "Edição"),
        blocoTematico(5, "artesanato", "Artesanato"),
        casaManha,
        ...tardeENoite,
      ],
    },
    {
      key: "thursday_exception",
      name: "Quinta-feira (arte-terapia)",
      weekdays: [4],
      blocks: [
        astaManha,
        cassioAsta,
        paginasMatinais,
        casaManha,
        { ...academia, notes: "Configurável na quinta: mais cedo, encurtado ou folga (desative o bloco). Inclui 15 min com o Asta." },
        banho,
        block("Janela de preparo", "09:30", "10:30", "ancora_fixa", 3, {
          notes: "Preparo antes da arte-terapia.",
        }),
        block("Arte-terapia", "10:30", "11:30", "ancora_fixa", 3),
        ...tardeENoite,
      ],
    },
    {
      key: "weekend_light",
      name: "Fim de semana leve",
      weekdays: [6, 7],
      blocks: [
        astaManha,
        cassioAsta,
        { ...paginasMatinais, active: false, notes: "Desativado por padrão no fim de semana. Ative se quiser." },
        banho,
        casaFimDeSemana,
        block("Preparar almoço + brincar com Asta", "11:30", "12:00", "ancora_fixa", 3),
        block("Almoço + alimentar Asta", "12:00", "12:45", "ancora_fixa", 3),
        block("Pausa pessoal, higiene e descanso", "13:45", "15:00", "ancora_fixa", 2),
        block("Brincar com Asta", "16:00", "16:15", "ancora_fixa", 2),
        block("Alimentar Asta", "17:00", "17:10", "ancora_fixa", 2),
        block("Preparo do jantar", "20:45", "21:30", "remanejavel_dia", 1),
        block("Jantar", "21:30", "22:00", "ancora_fixa", 1),
        block("Alimentar Asta", "22:00", "22:10", "ancora_fixa", 1),
      ],
    },
  ],
  recurring: [
    {
      title: "Regar plantas",
      theme: "casa",
      kind: "remanejavel_semana",
      weekdays: [2, 6],
      timesPerWeek: 2,
      targetIntervalDays: 3,
      durationMin: 10,
      energyLevel: 1,
      notes: "80 mL. Se adiada, a próxima ocorrência é recalculada mantendo ~3 dias de intervalo.",
    },
    casa("Lavar roupas", [6], 20, 2),
    casa("Secar roupas", [7], 15, 2),
    casa("Dobrar roupas", [1], 20, 2),
    casa("Aspirar e varrer o quarto", [1, 2], 20, 3),
    casa("Aspirar e varrer sala e cozinha", [3], 30, 3),
    casa("Limpar banheiro", [3], 30, 3),
    casa("Passar pano no quarto", [3], 15, 3),
    casa("Passar pano na cozinha e sala", [4], 20, 3),
  ],
};

function casa(title: string, weekdays: Weekday[], durationMin: number, energyLevel: EnergyLevel) {
  return {
    title,
    theme: "casa" as const,
    kind: "remanejavel_semana" as const,
    weekdays,
    timesPerWeek: weekdays.length,
    targetIntervalDays: null,
    durationMin,
    energyLevel,
    notes: null,
  };
}

/** Payload (snake_case) aceito pela função SQL `aplicar_rotina_base`. */
export function toSeedPayload(seed: RotinaBaseSeed = ROTINA_BASE) {
  const valid = rotinaBaseSchema.parse(seed);
  return {
    preferences: {
      timezone: valid.preferences.timezone,
      energy_curve: valid.preferences.energyCurve,
      study_focus_min: valid.preferences.studyFocusMin,
      study_break_min: valid.preferences.studyBreakMin,
      default_min_session_min: valid.preferences.defaultMinSessionMin,
    },
    profiles: valid.profiles.map((p) => ({
      key: p.key,
      name: p.name,
      weekdays: p.weekdays,
      blocks: p.blocks.map((b) => ({
        title: b.title,
        weekdays: b.weekdays,
        start_time: b.start,
        end_time: b.end,
        kind: b.kind,
        theme: b.theme,
        energy_level: b.energyLevel,
        accepts_tasks: b.acceptsTasks,
        active: b.active,
        notes: b.notes,
        is_habit: b.isHabit,
      })),
    })),
    recurring: valid.recurring.map((r) => ({
      title: r.title,
      theme: r.theme,
      kind: r.kind,
      weekdays: r.weekdays,
      times_per_week: r.timesPerWeek,
      target_interval_days: r.targetIntervalDays,
      duration_min: r.durationMin,
      energy_level: r.energyLevel,
      notes: r.notes,
    })),
  };
}

/** Converte o seed para o modelo de domínio (ids sintéticos), útil para validações puras. */
export function seedToRoutine(seed: RotinaBaseSeed = ROTINA_BASE): Routine {
  const valid = rotinaBaseSchema.parse(seed);
  return {
    profiles: valid.profiles.map((p) => ({ id: p.key, key: p.key, name: p.name, weekdays: p.weekdays })),
    blocks: valid.profiles.flatMap((p) =>
      p.blocks.map((b, i) => ({
        id: `${p.key}:${i}`,
        profileId: p.key,
        title: b.title,
        weekdays: b.weekdays,
        start: parseHHMM(b.start),
        end: parseHHMM(b.end),
        kind: b.kind,
        theme: b.theme,
        energyLevel: b.energyLevel,
        acceptsTasks: b.acceptsTasks,
        active: b.active,
        notes: b.notes,
        isHabit: b.isHabit,
        areaId: b.theme ? `area:${b.theme === "edicao" ? "conteudo" : b.theme}` : null,
      })),
    ),
  };
}
