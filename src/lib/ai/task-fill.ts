/** Completar tarefa com IA (decisão 82): sugere campos; quem aplica é a usuária. */
import { z } from "zod";
import { isValidIsoDate } from "@/lib/scheduler/time";
import { contextText, idsOf, type AiContext } from "./context";
import { askJson, type AiProvider } from "./provider";

export interface TaskFillInput {
  title: string;
  notes: string;
}

export interface TaskSuggestion {
  areaId: string | null;
  projectId: string | null;
  estimatedMin: number | null;
  priority: number | null;
  energyLevel: number | null;
  deadline: string | null;
  reason: string;
}

const SYSTEM = `Você ajuda a completar os campos de UMA tarefa num app pessoal de rotina, em português do Brasil.
Responda só com o JSON pedido.
- areaId e projectId: escolha só entre os ids listados; se nenhum combinar bem, use null.
- estimatedMin: duração realista em minutos (múltiplo de 5, entre 5 e 480); null se não der para estimar.
- priority: 1 crítica, 2 alta, 3 média, 4 baixa, 5 opcional. Use 3 se nada indicar urgência.
- energyLevel: energia que a tarefa pede, 1 muito baixa a 5 muito alta.
- deadline: data AAAA-MM-DD só se o texto disser um prazo (ex.: "até sexta"); senão null. Calcule a partir de hoje.
- reason: uma frase curta explicando a sugestão.
Não invente informação que não está no texto.`;

function schemaFor(ctx: AiContext) {
  const areaIds = idsOf(ctx.areas);
  const projectIds = idsOf(ctx.projects);
  return z.object({
    areaId: areaIds ? z.enum(areaIds).nullable() : z.null(),
    projectId: projectIds ? z.enum(projectIds).nullable() : z.null(),
    estimatedMin: z.number().int().min(5).max(1440).nullable(),
    priority: z.number().int().min(1).max(5).nullable(),
    energyLevel: z.number().int().min(1).max(5).nullable(),
    deadline: z.string().nullable(),
    reason: z.string().max(300),
  });
}

/** Ajustes finais: prazo só se for data válida e não passada; duração em múltiplos de 5. */
export function sanitizeSuggestion(s: TaskSuggestion, today: string): TaskSuggestion {
  const deadline = s.deadline && isValidIsoDate(s.deadline) && s.deadline >= today ? s.deadline : null;
  const estimatedMin = s.estimatedMin == null ? null : Math.min(1440, Math.max(5, Math.round(s.estimatedMin / 5) * 5));
  return { ...s, deadline, estimatedMin, reason: s.reason.trim().slice(0, 300) };
}

export async function suggestTaskFields(provider: AiProvider, ctx: AiContext, task: TaskFillInput): Promise<TaskSuggestion> {
  const user = `${contextText(ctx)}\n\nTarefa: ${task.title}${task.notes.trim() ? `\nNotas da tarefa: ${task.notes.trim().slice(0, 2000)}` : ""}`;
  const raw = await askJson(provider, SYSTEM, user, schemaFor(ctx));
  return sanitizeSuggestion(raw, ctx.today);
}
