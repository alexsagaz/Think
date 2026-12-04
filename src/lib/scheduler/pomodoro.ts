/**
 * Regras puras da aba Execução (Pomodoro, decisão 54). Sem rede, sem relógio
 * próprio: tudo é calculado a partir do horário de início e de "agora".
 * Assim o tempo não acumula atraso e sobrevive a recarregar a página.
 */

export const DEFAULT_FOCUS_MIN = 45;
export const DEFAULT_BREAK_MIN = 15;
export const MAX_FOCUS_MIN = 180;
export const MAX_BREAK_MIN = 60;

export type FocusPhase = "foco" | "fim_foco";
export type BreakPhase = "pausa" | "fim_pausa";

export interface PhaseState<P extends string> {
  phase: P;
  /** Milissegundos restantes (0 quando a fase terminou). */
  remainingMs: number;
  /** Fração concluída da fase, de 0 a 1 (para a barra de progresso). */
  progress: number;
}

function phaseState<P extends string>(startMs: number, durationMin: number, nowMs: number, running: P, ended: P): PhaseState<P> {
  const total = Math.max(durationMin, 0) * 60_000;
  const elapsed = Math.min(Math.max(nowMs - startMs, 0), total);
  const remainingMs = total - elapsed;
  return { phase: remainingMs > 0 ? running : ended, remainingMs, progress: total === 0 ? 1 : elapsed / total };
}

/** Estado do foco iniciado em `startMs` com `plannedMin` minutos. */
export function focusState(startMs: number, plannedMin: number, nowMs: number): PhaseState<FocusPhase> {
  return phaseState(startMs, plannedMin, nowMs, "foco", "fim_foco");
}

/** Estado da pausa iniciada em `startMs` com `breakMin` minutos. */
export function breakState(startMs: number, breakMin: number, nowMs: number): PhaseState<BreakPhase> {
  return phaseState(startMs, breakMin, nowMs, "pausa", "fim_pausa");
}

/** "MM:SS" (ou "H:MM:SS" acima de uma hora), arredondando para cima. */
export function formatClock(ms: number): string {
  const total = Math.ceil(Math.max(ms, 0) / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/**
 * Minutos registrados de uma sessão: inteiros, limitados ao tempo planejado.
 * Espelha `registrar_sessao_foco` no banco (uma sessão esquecida aberta não
 * vira horas de trabalho).
 */
export function sessionMinutes(startMs: number, endMs: number, plannedMin: number | null): number {
  const elapsed = Math.floor(Math.max(endMs - startMs, 0) / 60_000);
  return Math.min(elapsed, plannedMin ?? MAX_FOCUS_MIN);
}

/** Valida a duração escolhida para o foco ou a pausa. Devolve `null` se for inválida. */
export function clampDuration(value: number, kind: "foco" | "pausa"): number | null {
  if (!Number.isInteger(value)) return null;
  const max = kind === "foco" ? MAX_FOCUS_MIN : MAX_BREAK_MIN;
  return value >= 1 && value <= max ? value : null;
}

export interface ProgressTask {
  status: string;
  doneMin: number;
}

export interface ProjectProgress {
  done: number;
  total: number;
  minutes: number;
  /** Fração de tarefas concluídas (0 a 1). */
  ratio: number;
}

/** Progresso calculado de um projeto: tarefas concluídas e minutos registrados. Canceladas não contam. */
export function projectProgress(tasks: readonly ProgressTask[]): ProjectProgress {
  const counted = tasks.filter((t) => t.status !== "cancelada");
  const done = counted.filter((t) => t.status === "concluida").length;
  const minutes = tasks.reduce((sum, t) => sum + t.doneMin, 0);
  return { done, total: counted.length, minutes, ratio: counted.length === 0 ? 0 : done / counted.length };
}
