import { describe, expect, it } from "vitest";
import {
  addDays,
  localPartsOf,
  endsAfterStart,
  formatHHMM,
  isoWeekday,
  isValidIsoDate,
  nowInTimezone,
  parseHHMM,
  snapMinutes,
  weekDates,
  weekStart,
  zonedInstant,
} from "./time";

describe("horários", () => {
  it("converte HH:MM e HH:MM:SS em minutos e volta", () => {
    expect(parseHHMM("00:00")).toBe(0);
    expect(parseHHMM("09:30")).toBe(570);
    expect(parseHHMM("17:10:00")).toBe(1030);
    expect(parseHHMM("24:00")).toBe(1440);
    expect(formatHHMM(570)).toBe("09:30");
    expect(formatHHMM(1440)).toBe("24:00");
  });

  it("rejeita horários inválidos", () => {
    expect(() => parseHHMM("25:00")).toThrow();
    expect(() => parseHHMM("24:30")).toThrow();
    expect(() => parseHHMM("9:30")).toThrow();
    expect(() => parseHHMM("09:60")).toThrow();
    expect(() => formatHHMM(-5)).toThrow();
  });

  it("compara fim e início sem lançar erro em horários inválidos", () => {
    expect(endsAfterStart("09:00", "10:00")).toBe(true);
    expect(endsAfterStart("10:00", "10:00")).toBe(false);
    expect(endsAfterStart("7:00", "08:00")).toBe(true); // o erro de formato é do campo
  });

  it("arredonda para o múltiplo de 5 minutos", () => {
    expect(snapMinutes(572)).toBe(570);
    expect(snapMinutes(573)).toBe(575);
    expect(snapMinutes(61, 15)).toBe(60);
  });
});

describe("datas de calendário", () => {
  it("calcula o dia da semana ISO", () => {
    expect(isoWeekday("2026-11-23")).toBe(1);
    expect(isoWeekday("2026-11-24")).toBe(2);
    expect(isoWeekday("2026-11-29")).toBe(7);
    expect(isoWeekday("2024-02-29")).toBe(4);
  });

  it("soma dias atravessando mês e ano", () => {
    expect(addDays("2026-11-30", 1)).toBe("2026-12-01");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("encontra a segunda-feira e as 7 datas da semana", () => {
    expect(weekStart("2026-11-24")).toBe("2026-11-23");
    expect(weekStart("2026-11-29")).toBe("2026-11-23");
    expect(weekStart("2026-11-23")).toBe("2026-11-23");
    expect(weekDates("2026-12-31")).toEqual([
      "2026-12-28",
      "2026-12-29",
      "2026-12-30",
      "2026-12-31",
      "2027-01-01",
      "2027-01-02",
      "2027-01-03",
    ]);
  });

  it("valida datas", () => {
    expect(isValidIsoDate("2026-02-29")).toBe(false);
    expect(isValidIsoDate("2026-13-01")).toBe(false);
    expect(isValidIsoDate("2026-11-24")).toBe(true);
  });
});

describe("fuso America/Sao_Paulo", () => {
  it("determina data e hora locais a partir de um instante UTC", () => {
    // 02:30 UTC = 23:30 do dia anterior em São Paulo (UTC−3)
    expect(nowInTimezone("America/Sao_Paulo", new Date("2026-11-24T02:30:00Z"))).toEqual({
      date: "2026-11-23",
      minutes: 23 * 60 + 30,
    });
  });

  it("converte data + horário local em instante absoluto", () => {
    expect(zonedInstant("2026-11-24", 570).toISOString()).toBe("2026-11-24T12:30:00.000Z");
    expect(zonedInstant("2026-11-24", 1440).toISOString()).toBe("2026-11-25T03:00:00.000Z");
  });
});

describe("prazo gravado às 23:59 de São Paulo e lido em UTC", () => {
  it("volta para a data local certa (não o dia seguinte)", () => {
    // O banco devolve timestamptz em UTC: 06/12 23:59 −03:00 chega como 07/12 02:59 +00:00.
    expect(localPartsOf("2026-12-07T02:59:00+00:00").date).toBe("2026-12-06");
  });
});
