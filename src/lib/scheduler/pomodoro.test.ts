import { describe, expect, it } from "vitest";
import { breakState, clampDuration, focusState, formatClock, projectProgress, sessionMinutes } from "./pomodoro";

const MIN = 60_000;
const start = Date.UTC(2026, 10, 30, 11, 0); // 30/11/2026 08:00 em São Paulo

describe("focusState", () => {
  it("45 min de foco: no meio, falta metade", () => {
    const s = focusState(start, 45, start + 22.5 * MIN);
    expect(s.phase).toBe("foco");
    expect(s.remainingMs).toBe(22.5 * MIN);
    expect(s.progress).toBeCloseTo(0.5);
  });

  it("termina exatamente no tempo planejado e não fica negativo depois", () => {
    expect(focusState(start, 45, start + 45 * MIN)).toEqual({ phase: "fim_foco", remainingMs: 0, progress: 1 });
    expect(focusState(start, 45, start + 3 * 60 * MIN).remainingMs).toBe(0);
  });

  it("recarregar a página no meio não muda o tempo (cálculo pelo horário de início)", () => {
    const antes = focusState(start, 45, start + 10 * MIN);
    const depois = focusState(start, 45, start + 10 * MIN);
    expect(depois).toEqual(antes);
  });

  it("relógio do aparelho atrasado em relação ao início não gera tempo extra", () => {
    expect(focusState(start, 45, start - 5 * MIN)).toEqual({ phase: "foco", remainingMs: 45 * MIN, progress: 0 });
  });

  it("aceita durações editáveis (ex.: 25 min)", () => {
    expect(focusState(start, 25, start + 25 * MIN).phase).toBe("fim_foco");
  });
});

describe("breakState", () => {
  it("15 min de pausa", () => {
    expect(breakState(start, 15, start + 5 * MIN).remainingMs).toBe(10 * MIN);
    expect(breakState(start, 15, start + 15 * MIN).phase).toBe("fim_pausa");
  });
});

describe("formatClock", () => {
  it("formata minutos e segundos, arredondando para cima", () => {
    expect(formatClock(45 * MIN)).toBe("45:00");
    expect(formatClock(59_001)).toBe("01:00");
    expect(formatClock(0)).toBe("00:00");
    expect(formatClock(-5)).toBe("00:00");
    expect(formatClock(90 * MIN)).toBe("1:30:00");
  });
});

describe("sessionMinutes", () => {
  it("conta minutos inteiros do início ao fim", () => {
    expect(sessionMinutes(start, start + 20.9 * MIN, 45)).toBe(20);
  });

  it("limita ao tempo planejado (sessão esquecida aberta)", () => {
    expect(sessionMinutes(start, start + 4 * 60 * MIN, 45)).toBe(45);
  });

  it("sessão que atravessa a meia-noite conta normalmente", () => {
    const s = Date.UTC(2026, 11, 1, 2, 40); // 30/11 23:40 em São Paulo
    expect(sessionMinutes(s, s + 45 * MIN, 45)).toBe(45);
  });

  it("fim antes do início vale zero", () => {
    expect(sessionMinutes(start, start - MIN, 45)).toBe(0);
  });
});

describe("clampDuration", () => {
  it("aceita 1–180 para foco e 1–60 para pausa", () => {
    expect(clampDuration(45, "foco")).toBe(45);
    expect(clampDuration(181, "foco")).toBeNull();
    expect(clampDuration(15, "pausa")).toBe(15);
    expect(clampDuration(61, "pausa")).toBeNull();
    expect(clampDuration(0, "foco")).toBeNull();
    expect(clampDuration(12.5, "foco")).toBeNull();
  });
});

describe("projectProgress", () => {
  it("conta concluídas, ignora canceladas e soma minutos", () => {
    const p = projectProgress([
      { status: "concluida", doneMin: 45 },
      { status: "na_fila", doneMin: 30 },
      { status: "cancelada", doneMin: 10 },
      { status: "agendada", doneMin: 0 },
    ]);
    expect(p).toEqual({ done: 1, total: 3, minutes: 85, ratio: 1 / 3 });
  });

  it("projeto sem tarefas tem progresso zero", () => {
    expect(projectProgress([])).toEqual({ done: 0, total: 0, minutes: 0, ratio: 0 });
  });
});
