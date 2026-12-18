/**
 * Organizar captura com IA (decisão 82): separa o texto em itens e escreve uma
 * pergunta para cada dado que falta. As respostas vão direto nos campos.
 */
import { z } from "zod";
import { isValidHHMM, isValidIsoDate, parseHHMM } from "@/lib/scheduler/time";
import { contextText, idsOf, type AiContext } from "./context";
import { askJson, type AiProvider } from "./provider";

export const CAPTURE_KINDS = ["tarefa", "compromisso", "lembrete", "compra", "nota"] as const;
export type CaptureKind = (typeof CAPTURE_KINDS)[number];
export const CAPTURE_KIND_LABEL: Record<CaptureKind, string> = {
  tarefa: "Tarefa",
  compromisso: "Compromisso",
  lembrete: "Lembrete",
  compra: "Compra",
  nota: "Nota",
};

export const QUESTION_FIELDS = ["date", "start", "end", "estimatedMin", "areaId"] as const;
export type QuestionField = (typeof QUESTION_FIELDS)[number];

export interface CaptureItem {
  kind: CaptureKind;
  title: string;
  /** AAAA-MM-DD: dia da tarefa, do compromisso ou do lembrete. */
  date: string | null;
  start: string | null;
  end: string | null;
  estimatedMin: number | null;
  areaId: string | null;
  projectId: string | null;
  notes: string | null;
  /** Perguntas para o que falta, por campo. */
  questions: Partial<Record<QuestionField, string>>;
}

export const MAX_CAPTURE_ITEMS = 15;

const SYSTEM = `Você organiza o que a usuária ditou ou escreveu num app pessoal de rotina, em português do Brasil.
Separe o texto em itens. Responda só com o JSON pedido, no formato {"items": [ ... ]}.
Tipos:
- tarefa: algo para fazer (pode ter dia, duração, área e projeto);
- compromisso: tem dia e horário marcados com outra pessoa ou lugar (consulta, reunião, aula);
- lembrete: avisar num dia (pagar conta, ligar para alguém);
- compra: item para comprar (cada item separado);
- nota: ideia ou registro para guardar, sem ação.
Regras:
- title: curto e claro, começando com verbo quando for tarefa; mantenha nomes próprios.
- date em AAAA-MM-DD, calculada a partir de hoje ("amanhã", "sexta"); start e end em HH:MM 24h. Use null quando o texto não disser.
- estimatedMin só para tarefa (minutos); areaId e projectId só com ids da lista, ou null.
- questions: para cada dado importante que faltou, uma pergunta curta e gentil em português. Campos possíveis: date, start, end, estimatedMin, areaId.
  Compromisso sem dia ou sem horário: pergunte. Lembrete sem dia: pergunte. Tarefa: pergunte a duração se não souber; o dia é opcional, pergunte só se o texto sugerir que tem data.
- Não invente dados. Não junte coisas diferentes num item só.`;

function schemaFor(ctx: AiContext) {
  const areaIds = idsOf(ctx.areas);
  const projectIds = idsOf(ctx.projects);
  const item = z.object({
    kind: z.enum(CAPTURE_KINDS),
    title: z.string().min(1).max(200),
    date: z.string().nullable(),
    start: z.string().nullable(),
    end: z.string().nullable(),
    estimatedMin: z.number().int().nullable(),
    areaId: areaIds ? z.enum(areaIds).nullable() : z.null(),
    projectId: projectIds ? z.enum(projectIds).nullable() : z.null(),
    notes: z.string().max(1000).nullable(),
    questions: z.array(z.object({ field: z.enum(QUESTION_FIELDS), question: z.string().min(1).max(200) })).max(5),
  });
  return z.object({ items: z.array(item).max(MAX_CAPTURE_ITEMS) });
}

type RawItem = z.output<ReturnType<typeof schemaFor>>["items"][number];

const DEFAULT_QUESTION: Record<QuestionField, string> = {
  date: "Para que dia?",
  start: "Que horas começa?",
  end: "Até que horas?",
  estimatedMin: "Quanto tempo leva, mais ou menos?",
  areaId: "De que área é?",
};

/** Campos sem os quais o item não pode ser salvo. */
export function requiredMissing(item: Pick<CaptureItem, "kind" | "date" | "start" | "title">): QuestionField[] {
  const out: QuestionField[] = [];
  if ((item.kind === "compromisso" || item.kind === "lembrete") && !item.date) out.push("date");
  if (item.kind === "compromisso" && !item.start) out.push("start");
  return out;
}

/** Limpa o que a IA devolveu: datas e horas inválidas viram null; perguntas só para o que falta e faz sentido no tipo. */
export function sanitizeItem(raw: RawItem): CaptureItem {
  const kind = raw.kind;
  const date = raw.date && isValidIsoDate(raw.date) && kind !== "compra" && kind !== "nota" ? raw.date : null;
  const start = raw.start && isValidHHMM(raw.start) && (kind === "compromisso" || kind === "lembrete") ? raw.start : null;
  let end = raw.end && isValidHHMM(raw.end) && kind === "compromisso" ? raw.end : null;
  // Fim só faz sentido com início, e depois dele.
  if (!start || (end && parseHHMM(end) <= parseHHMM(start))) end = null;
  const estimatedMin = kind === "tarefa" && raw.estimatedMin != null && raw.estimatedMin > 0 ? Math.min(1440, Math.max(5, Math.round(raw.estimatedMin / 5) * 5)) : null;
  const item: CaptureItem = {
    kind,
    title: raw.title.trim().slice(0, 200),
    date,
    start,
    end,
    estimatedMin,
    areaId: kind === "compra" ? null : raw.areaId,
    projectId: kind === "tarefa" ? raw.projectId : null,
    notes: raw.notes?.trim() || null,
    questions: {},
  };
  const relevant: Record<CaptureKind, QuestionField[]> = {
    tarefa: ["date", "estimatedMin", "areaId"],
    compromisso: ["date", "start", "end"],
    lembrete: ["date", "start"],
    compra: [],
    nota: ["areaId"],
  };
  const empty = (f: QuestionField) => item[f] == null;
  for (const q of raw.questions) if (relevant[kind].includes(q.field) && empty(q.field)) item.questions[q.field] = q.question.trim();
  for (const f of requiredMissing(item)) item.questions[f] ??= DEFAULT_QUESTION[f];
  return item;
}

export async function organizeCapture(provider: AiProvider, ctx: AiContext, text: string): Promise<CaptureItem[]> {
  const user = `${contextText(ctx)}\n\nTexto da usuária:\n"""${text.trim().slice(0, 4000)}"""`;
  // Sem schema (quando o Gemini recusa), o modelo às vezes devolve a lista solta.
  const raw = await askJson(provider, SYSTEM, user, schemaFor(ctx), (r) => (Array.isArray(r) ? { items: r } : r));
  return raw.items.map(sanitizeItem).filter((i) => i.title.length > 0);
}
