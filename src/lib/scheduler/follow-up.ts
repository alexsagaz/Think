/**
 * Acompanhamento de tarefas (decisão 83, Fase 1): situação, cobranças e
 * etapas. Regras puras, sem banco.
 */
import { addDays } from "./time";

export const FOLLOW_UP_STATUSES = ["nao_iniciada", "em_andamento", "aguardando", "bloqueada", "concluida"] as const;
export type FollowUpStatus = (typeof FOLLOW_UP_STATUSES)[number];

export const FOLLOW_UP_LABEL: Record<FollowUpStatus, string> = {
  nao_iniciada: "Não iniciada",
  em_andamento: "Em andamento",
  aguardando: "Aguardando",
  bloqueada: "Bloqueada",
  concluida: "Concluída",
};

/** Etapa de uma tarefa (um nível só). */
export interface TaskStep {
  id: string;
  title: string;
  estimatedMin: number | null;
  done: boolean;
  position: number;
}

export const MAX_STEPS = 30;
export const MAX_DEPS = 20;

/** Aguardando ou bloqueada: fica fora de "Puxar da fila" e da capacidade do dia. */
export function isPaused(status: FollowUpStatus): boolean {
  return status === "aguardando" || status === "bloqueada";
}

/** Tarefa da qual outra depende (Fase 2). Concluída ou cancelada conta como resolvida. */
export interface TaskDep {
  id: string;
  title: string;
  done: boolean;
}

/** Dependências ainda pendentes. */
export function pendingDeps<T extends Pick<TaskDep, "done">>(deps: readonly T[] | undefined): T[] {
  return (deps ?? []).filter((d) => !d.done);
}

/** Pode ser puxada da fila para o plano do dia: aberta, sem pausa e sem dependência pendente. */
export function isPullable(t: { followUpStatus: FollowUpStatus; status: string; dependsOn?: readonly Pick<TaskDep, "done">[] }): boolean {
  return t.status !== "concluida" && t.status !== "cancelada" && !isPaused(t.followUpStatus) && pendingDeps(t.dependsOn).length === 0;
}

/** "Depende de: Assinar o aditivo" ou "Depende de: Assinar o aditivo +2"; vazio sem pendências. */
export function dependsLabel(deps: readonly Pick<TaskDep, "title" | "done">[] | undefined): string {
  const p = pendingDeps(deps);
  if (p.length === 0) return "";
  return `Depende de: ${p[0]!.title}${p.length > 1 ? ` +${p.length - 1}` : ""}`;
}

export const RELEASED_DAYS = 3;

/** Aviso "Liberada": a última dependência foi resolvida há menos de 3 dias (e ela ainda não abriu a tarefa). */
export function isReleased(t: { releasedAt?: string | null; status: string; dependsOn?: readonly Pick<TaskDep, "done">[] }, nowIso: string): boolean {
  if (!t.releasedAt || t.status === "concluida" || t.status === "cancelada" || pendingDeps(t.dependsOn).length > 0) return false;
  return Date.parse(nowIso) - Date.parse(t.releasedAt) < RELEASED_DAYS * 86_400_000;
}

export interface FollowUpDue {
  id: string;
  title: string;
  waitingFor: string;
  followUpOn: string;
  /** Dias de atraso da cobrança (0 = hoje). */
  lateDays: number;
}

/** Cobranças do dia: tarefas aguardando com "cobrar em" até hoje, das mais atrasadas para as de hoje. */
export function dueFollowUps(
  tasks: readonly { id: string; title: string; status: string; followUpStatus: FollowUpStatus; waitingFor: string | null; followUpOn: string | null }[],
  today: string,
): FollowUpDue[] {
  const out: FollowUpDue[] = [];
  for (const t of tasks) {
    if (t.status === "concluida" || t.status === "cancelada") continue;
    if (t.followUpStatus !== "aguardando" || !t.followUpOn || !t.waitingFor || t.followUpOn > today) continue;
    out.push({ id: t.id, title: t.title, waitingFor: t.waitingFor, followUpOn: t.followUpOn, lateDays: daysBetween(t.followUpOn, today) });
  }
  return out.sort((a, b) => a.followUpOn.localeCompare(b.followUpOn) || a.title.localeCompare(b.title, "pt-BR"));
}

function daysBetween(from: string, to: string): number {
  let n = 0;
  for (let d = from; d < to && n < 3660; d = addDays(d, 1)) n++;
  return n;
}

/** "Cobrar a contadora: Pagar guia" (o "quem" vai como a usuária escreveu). */
export function followUpText(d: Pick<FollowUpDue, "waitingFor" | "title">): string {
  return `Cobrar ${d.waitingFor}: ${d.title}`;
}

export interface StepsProgress {
  done: number;
  total: number;
  /** Soma das durações das etapas que têm duração (referência, não substitui a duração da tarefa). */
  totalMin: number | null;
  /** Etapas sem duração, para avisar que a soma é parcial. */
  unestimated: number;
  allDone: boolean;
}

export function stepsProgress(steps: readonly Pick<TaskStep, "done" | "estimatedMin">[]): StepsProgress {
  let done = 0;
  let totalMin = 0;
  let withMin = 0;
  for (const s of steps) {
    if (s.done) done++;
    if (s.estimatedMin != null) {
      totalMin += s.estimatedMin;
      withMin++;
    }
  }
  return {
    done,
    total: steps.length,
    totalMin: withMin > 0 ? totalMin : null,
    unestimated: steps.length - withMin,
    allDone: steps.length > 0 && done === steps.length,
  };
}

/** Etapas na ordem combinada (posição, depois criação). */
export function orderedSteps<T extends Pick<TaskStep, "position">>(steps: readonly T[]): T[] {
  return [...steps].sort((a, b) => a.position - b.position);
}

/** Próxima etapa aberta, para o Foco. */
export function nextOpenStep<T extends Pick<TaskStep, "position" | "done">>(steps: readonly T[]): T | null {
  return orderedSteps(steps).find((s) => !s.done) ?? null;
}

/** "2/5 etapas"; vazio quando não há etapas. */
export function stepsLabel(p: Pick<StepsProgress, "done" | "total">): string {
  if (p.total === 0) return "";
  return `${p.done}/${p.total} ${p.total === 1 ? "etapa" : "etapas"}`;
}

/** Texto curto da pausa para o plano do dia ("aguardando a contadora", "bloqueada", "depende de …"); null quando não está pausada. */
export function pausedText(t: { followUpStatus: FollowUpStatus; waitingFor: string | null; dependsOn?: readonly Pick<TaskDep, "title" | "done">[] }): string | null {
  if (t.followUpStatus === "aguardando") return t.waitingFor ? `aguardando ${t.waitingFor}` : "aguardando";
  if (t.followUpStatus === "bloqueada") return "bloqueada";
  const deps = dependsLabel(t.dependsOn);
  return deps ? deps.replace("Depende de:", "depende de") : null;
}
