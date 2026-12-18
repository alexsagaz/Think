/**
 * Regras da triagem da Caixa de entrada: cada tipo exige os campos certos.
 * Pura (sem rede); usada pela ação do servidor e pelos testes.
 */
import { z } from "zod";

const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .optional()
    .transform((v) => (v ? v : null));
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.");

export const TRIAGE_TYPES = ["tarefa", "projeto", "ideia", "nota", "lembrete", "compra", "arquivar", "descartar"] as const;
export type TriageKind = (typeof TRIAGE_TYPES)[number];

export const TRIAGE_LABEL: Record<TriageKind, string> = {
  tarefa: "Tarefa",
  projeto: "Projeto",
  ideia: "Ideia",
  nota: "Nota",
  lembrete: "Lembrete",
  compra: "Compra",
  arquivar: "Arquivar",
  descartar: "Descartar",
};

export const triageSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("descartar"), itemId: z.uuid() }),
  z.object({ type: z.literal("arquivar"), itemId: z.uuid() }),
  z.object({ type: z.literal("compra"), itemId: z.uuid(), title: optText(200) }),
  z.object({ type: z.literal("ideia"), itemId: z.uuid(), title: optText(200), areaId: z.uuid().nullable() }),
  z.object({ type: z.literal("nota"), itemId: z.uuid(), title: optText(200), areaId: z.uuid().nullable() }),
  z.object({
    type: z.literal("lembrete"),
    itemId: z.uuid(),
    title: optText(200),
    remindOn: date,
    remindAt: z
      .string()
      .regex(/^\d{2}:\d{2}$/)
      .nullable()
      .optional()
      .transform((v) => v ?? null),
  }),
  z.object({
    type: z.literal("tarefa"),
    itemId: z.uuid(),
    title: optText(200),
    areaId: z.uuid().nullable(),
    projectId: z.uuid().nullable(),
    estimatedMin: z.number().int().min(5).max(1440).nullable(),
    energyLevel: z.number().int().min(1).max(5).nullable(),
    deadline: date.nullable(),
  }),
  z.object({
    type: z.literal("projeto"),
    itemId: z.uuid(),
    title: optText(80),
    areaId: z.uuid().nullable(),
    goal: optText(500),
    steps: z.array(z.string().trim().max(200)).max(10),
  }),
]);
export type TriageInput = z.input<typeof triageSchema>;
