import { describe, expect, it } from "vitest";
import { seedToRoutine } from "@/lib/seed/rotina-base";
import { currentAndNext, projectDay, projectWeek } from "./projection";

const routine = seedToRoutine();

describe("projeção do modelo semanal nas datas", () => {
  const week = projectWeek(routine, "2026-11-25"); // quarta-feira

  it("gera segunda a domingo da semana certa", () => {
    expect(week.map((d) => d.date)).toEqual([
      "2026-11-23",
      "2026-11-24",
      "2026-11-25",
      "2026-11-26",
      "2026-11-27",
      "2026-11-28",
      "2026-11-29",
    ]);
    expect(week.map((d) => d.profile?.key)).toEqual([
      "standard",
      "standard",
      "standard",
      "thursday_exception",
      "standard",
      "weekend_light",
      "weekend_light",
    ]);
  });

  it("cada dia útil recebe o tema correto no bloco temático da manhã", () => {
    const themeAt930 = (i: number) =>
      week[i]!.items.find((it) => it.block.kind === "remanejavel_semana" && it.block.start === 570)?.block.theme ?? null;
    expect([0, 1, 2, 3, 4].map(themeAt930)).toEqual(["conteudo", "artesanato", "edicao", null, "artesanato"]);
  });

  it("quinta-feira tem arte-terapia às 10:30 e não tem bloco temático", () => {
    const thursday = week[3]!;
    const arte = thursday.items.find((it) => it.block.title === "Arte-terapia");
    expect(arte?.block.start).toBe(630);
    expect(arte?.block.kind).toBe("ancora_fixa");
    expect(thursday.items.some((it) => it.block.title.startsWith("Bloco temático"))).toBe(false);
    expect(thursday.items.some((it) => it.block.title === "Bloco de estudos")).toBe(true);
  });

  it("fim de semana não tem estudos nem blocos remanejáveis na semana", () => {
    for (const day of [week[5]!, week[6]!]) {
      expect(day.items.some((it) => it.block.theme === "estudos")).toBe(false);
      expect(day.items.some((it) => it.block.kind === "remanejavel_semana")).toBe(false);
      // páginas matinais existem, mas desativadas por padrão
      expect(day.items.some((it) => it.block.title === "Páginas matinais")).toBe(false);
    }
  });

  it("calcula instantes absolutos no fuso de São Paulo", () => {
    const monday = projectDay(routine, "2026-11-23");
    const tematico = monday.items.find((it) => it.block.start === 570)!;
    expect(tematico.startAt).toBe("2026-11-23T12:30:00.000Z");
    expect(tematico.endAt).toBe("2026-11-23T14:00:00.000Z");
  });

  it("identifica o bloco atual e o próximo, ignorando referências visuais", () => {
    const monday = projectDay(routine, "2026-11-23");
    expect(currentAndNext(monday, 600)).toMatchObject({
      current: { block: { title: "Bloco temático — Conteúdo" } },
      next: { block: { title: "Preparar almoço + brincar com Asta" } },
    });
    // 06:35: só a referência visual "Cássio limpa o Asta" está em andamento
    expect(currentAndNext(monday, 395)).toMatchObject({ current: null, next: { block: { title: "Páginas matinais" } } });
    expect(currentAndNext(monday, 23 * 60)).toEqual({ current: null, next: null });
  });
});
