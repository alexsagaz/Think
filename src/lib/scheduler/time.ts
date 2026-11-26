import { TZDate } from "@date-fns/tz";
import type { Minutes, Weekday } from "./types";

export const DEFAULT_TIMEZONE = "America/Sao_Paulo";
export const MINUTES_PER_DAY = 1440;

const HHMM = /^([01]\d|2[0-4]):([0-5]\d)(?::([0-5]\d))?$/;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** "HH:MM" ou "HH:MM:SS" → minutos desde 00:00. Aceita "24:00". */
export function parseHHMM(value: string): Minutes {
  const match = HHMM.exec(value);
  if (!match) throw new Error(`Horário inválido: "${value}"`);
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  const total = hours * 60 + minutes;
  if (total > MINUTES_PER_DAY) throw new Error(`Horário inválido: "${value}"`);
  return total;
}

export function isValidHHMM(value: string): boolean {
  try {
    parseHHMM(value);
    return true;
  } catch {
    return false;
  }
}

/** Minutos desde 00:00 → "HH:MM". */
export function formatHHMM(total: Minutes): string {
  if (!Number.isInteger(total) || total < 0 || total > MINUTES_PER_DAY) {
    throw new Error(`Minutos fora do intervalo: ${total}`);
  }
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** Arredonda para o múltiplo de `step` minutos mais próximo. */
export function snapMinutes(value: Minutes, step = 5): Minutes {
  return Math.round(value / step) * step;
}

function parseIsoDate(date: string): [number, number, number] {
  const match = ISO_DATE.exec(date);
  if (!match) throw new Error(`Data inválida: "${date}"`);
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const check = new Date(Date.UTC(y, m - 1, d));
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) {
    throw new Error(`Data inválida: "${date}"`);
  }
  return [y, m, d];
}

export function isValidIsoDate(date: string): boolean {
  try {
    parseIsoDate(date);
    return true;
  } catch {
    return false;
  }
}

function toIsoDate(utc: Date): string {
  return utc.toISOString().slice(0, 10);
}

/** Soma dias a uma data de calendário "AAAA-MM-DD" (sem fuso). */
export function addDays(date: string, days: number): string {
  const [y, m, d] = parseIsoDate(date);
  return toIsoDate(new Date(Date.UTC(y, m - 1, d + days)));
}

/** Dia da semana ISO (1 = segunda … 7 = domingo) de uma data de calendário. */
export function isoWeekday(date: string): Weekday {
  const [y, m, d] = parseIsoDate(date);
  const js = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = domingo
  return (js === 0 ? 7 : js) as Weekday;
}

/** Segunda-feira da semana que contém `date`. */
export function weekStart(date: string): string {
  return addDays(date, 1 - isoWeekday(date));
}

/** As 7 datas (segunda → domingo) da semana que contém `date`. */
export function weekDates(date: string): string[] {
  const monday = weekStart(date);
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

/** Data de calendário e minuto do dia "agora" no fuso indicado. */
export function nowInTimezone(
  timezone: string = DEFAULT_TIMEZONE,
  now: Date = new Date(),
): { date: string; minutes: Minutes } {
  const local = new TZDate(now.getTime(), timezone);
  const date = `${local.getFullYear()}-${String(local.getMonth() + 1).padStart(2, "0")}-${String(local.getDate()).padStart(2, "0")}`;
  return { date, minutes: local.getHours() * 60 + local.getMinutes() };
}

/** Instante absoluto de uma data + minuto do dia no fuso indicado. */
export function zonedInstant(date: string, minutes: Minutes, timezone: string = DEFAULT_TIMEZONE): Date {
  const [y, m, d] = parseIsoDate(date);
  const local = new TZDate(y, m - 1, d, 0, 0, 0, 0, timezone);
  local.setMinutes(minutes);
  return new Date(local.getTime());
}

/**
 * `true` se `end` for depois de `start`. Horários inválidos retornam `true`
 * para não mascarar o erro de formato, que é reportado pelo próprio campo.
 */
export function endsAfterStart(start: string, end: string): boolean {
  if (!isValidHHMM(start) || !isValidHHMM(end)) return true;
  return parseHHMM(end) > parseHHMM(start);
}

/** Diferença em dias de calendário (b − a). */
export function diffDays(a: string, b: string): number {
  const [ya, ma, da] = parseIsoDate(a);
  const [yb, mb, db] = parseIsoDate(b);
  return Math.round((Date.UTC(yb, mb - 1, db) - Date.UTC(ya, ma - 1, da)) / 86_400_000);
}

/** Data local e minuto do dia de um instante ISO no fuso indicado. */
export function localPartsOf(iso: string, timezone: string = DEFAULT_TIMEZONE): { date: string; minutes: Minutes } {
  return nowInTimezone(timezone, new Date(iso));
}
