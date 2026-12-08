/**
 * Regras puras da Visão geral (decisão 76): sem rede, sem banco.
 * As páginas montam os dados; aqui só se decide o que mostrar.
 */
import { addDays, diffDays, isoWeekday, localPartsOf } from "@/lib/scheduler/time";

// ---------- Pede a sua atenção ----------

export interface AttentionInput {
  today: string;
  /** Tarefas planejadas para antes de hoje e ainda abertas ("decidir"). */
  overdueCount: number;
  /** Tarefas abertas com prazo (data). */
  deadlines: { id: string; title: string; deadline: string }[];
  /** Lembretes abertos até hoje. */
  reminders: { id: string; title: string; remindOn: string }[];
  /** Tarefas de casa atrasadas e pendentes. */
  houseOverdue: { title: string }[];
  inboxCount: number;
}

export interface AttentionItem {
  key: string;
  text: string;
  tag: string;
  href: string;
  /** "urgente" destaca (prazo hoje ou vencido). */
  tone: "urgente" | "normal";
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** O que pede atenção, do mais urgente ao menos. Limita a `max` itens. */
export function attentionItems(i: AttentionInput, max = 6): AttentionItem[] {
  const out: AttentionItem[] = [];
  const soon = i.deadlines
    .map((d) => ({ ...d, days: diffDays(i.today, d.deadline) }))
    .filter((d) => d.days <= 3)
    .sort((a, b) => a.days - b.days || a.title.localeCompare(b.title));
  for (const d of soon) {
    const tag = d.days < 0 ? "prazo passou" : d.days === 0 ? "prazo hoje" : d.days === 1 ? "prazo amanhã" : `prazo em ${d.days} dias`;
    out.push({ key: `prazo:${d.id}`, text: d.title, tag, href: `/execucao?tarefa=${d.id}`, tone: d.days <= 0 ? "urgente" : "normal" });
  }
  for (const r of [...i.reminders].sort((a, b) => a.remindOn.localeCompare(b.remindOn))) {
    out.push({ key: `lembrete:${r.id}`, text: r.title, tag: r.remindOn < i.today ? "lembrete atrasado" : "lembrete de hoje", href: "/hoje", tone: "normal" });
  }
  if (i.overdueCount > 0) {
    out.push({ key: "decidir", text: `${plural(i.overdueCount, "tarefa ficou", "tarefas ficaram")} de dias anteriores`, tag: "decidir", href: "/hoje", tone: "normal" });
  }
  if (i.houseOverdue.length > 0) {
    const names = i.houseOverdue.map((h) => h.title).slice(0, 2).join(", ");
    out.push({ key: "casa", text: i.houseOverdue.length > 2 ? `${names} e mais ${i.houseOverdue.length - 2}` : names, tag: "casa atrasada", href: "/hoje", tone: "normal" });
  }
  if (i.inboxCount > 0) {
    out.push({ key: "entrada", text: `${plural(i.inboxCount, "item", "itens")} na Caixa de entrada`, tag: "triar", href: "/entrada", tone: "normal" });
  }
  return out.slice(0, max);
}

// ---------- Foco da semana ----------

export interface FocusSessionLite {
  startedAt: string;
  minutes: number;
  interruptions: number;
}

export interface FocusWeek {
  days: { date: string; minutes: number }[];
  totalMin: number;
  sessions: number;
  interruptions: number;
}

export function focusWeek(sessions: readonly FocusSessionLite[], week: readonly string[], timezone?: string): FocusWeek {
  const byDay = new Map(week.map((d) => [d, 0]));
  let sessionsIn = 0;
  let interruptions = 0;
  for (const s of sessions) {
    const date = localPartsOf(s.startedAt, timezone).date;
    if (!byDay.has(date)) continue;
    byDay.set(date, (byDay.get(date) ?? 0) + s.minutes);
    sessionsIn += 1;
    interruptions += s.interruptions;
  }
  const days = week.map((date) => ({ date, minutes: byDay.get(date) ?? 0 }));
  return { days, totalMin: days.reduce((s, d) => s + d.minutes, 0), sessions: sessionsIn, interruptions };
}

// ---------- Projetos em andamento ----------

export interface ProjectProgress {
  id: string;
  name: string;
  done: number;
  total: number;
  /** 0 a 100; sem passos fica 0. */
  percent: number;
}

/** Projetos ativos com o progresso dos passos (tarefas). Cancelados não contam. */
export function projectProgress(
  projects: readonly { id: string; name: string; status: string; archived: boolean }[],
  steps: readonly { projectId: string; status: string }[],
  max = 5,
): ProjectProgress[] {
  return projects
    .filter((p) => p.status === "ativo" && !p.archived)
    .map((p) => {
      const mine = steps.filter((s) => s.projectId === p.id && s.status !== "cancelada");
      const done = mine.filter((s) => s.status === "concluida").length;
      return { id: p.id, name: p.name, done, total: mine.length, percent: mine.length ? Math.round((done / mine.length) * 100) : 0 };
    })
    .sort((a, b) => b.percent - a.percent || a.name.localeCompare(b.name))
    .slice(0, max);
}

// ---------- Minicalendário ----------

export interface MonthCell {
  date: string;
  inMonth: boolean;
}

/** Semanas (segunda a domingo) que cobrem o mês de `anyDate`. */
export function monthGrid(anyDate: string): MonthCell[][] {
  const [y, m] = anyDate.split("-");
  const first = `${y}-${m}-01`;
  const start = addDays(first, -(isoWeekday(first) - 1));
  const weeks: MonthCell[][] = [];
  let d = start;
  do {
    const week: MonthCell[] = [];
    for (let i = 0; i < 7; i++) {
      week.push({ date: d, inMonth: d.slice(0, 7) === `${y}-${m}` });
      d = addDays(d, 1);
    }
    weeks.push(week);
  } while (d.slice(0, 7) === `${y}-${m}`);
  return weeks;
}

/** Primeiro e último dia do mês de `anyDate`. */
export function monthRange(anyDate: string): { first: string; last: string } {
  const first = `${anyDate.slice(0, 7)}-01`;
  const [y, m] = first.split("-").map(Number) as [number, number];
  const next = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
  return { first, last: addDays(next, -1) };
}

/** Mês anterior ou seguinte ("2026-12" ± 1). */
export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const total = y * 12 + (m - 1) + delta;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
}

// ---------- Linha do dia ----------

export interface DayLineItem {
  key: string;
  start: number | null;
  end: number | null;
  title: string;
  kind: "trabalho" | "compromisso" | "tarefa" | "casa" | "cuidado" | "habito";
  done: boolean;
}

/** Âncoras e tarefas com horário, em ordem; tarefas sem horário vão para o fim. */
export function dayLine(
  anchors: readonly { id: string; title: string; start: number; end: number; kind: "trabalho" | "compromisso" }[],
  tasks: readonly { id: string; title: string; time: number | null; estimatedMin: number | null; done: boolean; kind?: "tarefa" | "casa" | "cuidado" | "habito" }[],
): DayLineItem[] {
  const items: DayLineItem[] = [
    ...anchors.map((a) => ({ key: `a:${a.id}`, start: a.start, end: a.end, title: a.title, kind: a.kind, done: false })),
    ...tasks.map((t) => ({
      key: `${t.kind ?? "tarefa"}:${t.id}`,
      start: t.time,
      end: t.time !== null && t.estimatedMin ? t.time + t.estimatedMin : null,
      title: t.title,
      kind: t.kind ?? ("tarefa" as const),
      done: t.done,
    })),
  ];
  return items.sort((a, b) => (a.start ?? 24 * 60) - (b.start ?? 24 * 60) || a.title.localeCompare(b.title));
}

// ---------- Saudação ----------

export function greeting(minutes: number): string {
  if (minutes < 5 * 60) return "Boa noite";
  if (minutes < 12 * 60) return "Bom dia";
  if (minutes < 18 * 60) return "Boa tarde";
  return "Boa noite";
}
