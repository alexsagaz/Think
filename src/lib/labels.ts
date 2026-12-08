import type { BlockKind, EnergyLevel, Theme, Weekday } from "@/lib/scheduler/types";

export const KIND_LABEL: Record<BlockKind, string> = {
  ancora_fixa: "Âncora fixa",
  referencia_visual: "Referência visual",
  remanejavel_dia: "Remanejável no dia",
  remanejavel_semana: "Remanejável na semana",
};

export const KIND_DESCRIPTION: Record<BlockKind, string> = {
  ancora_fixa: "Nunca é movida automaticamente.",
  referencia_visual: "Só marca o horário; não bloqueia outros itens.",
  remanejavel_dia: "Pode mudar de horário no mesmo dia.",
  remanejavel_semana: "Pode mudar de dia ou de bloco na semana.",
};

export const THEME_LABEL: Record<Theme, string> = {
  conteudo: "Conteúdo",
  artesanato: "Artesanato",
  edicao: "Edição",
  hobby: "Hobby",
  estudos: "Estudos",
  casa: "Casa",
  pessoal: "Pessoal",
};

export const ENERGY_LABEL: Record<EnergyLevel, string> = {
  1: "Muito baixa",
  2: "Baixa",
  3: "Média",
  4: "Alta",
  5: "Muito alta",
};

export const WEEKDAY_SHORT: Record<Weekday, string> = {
  1: "Seg",
  2: "Ter",
  3: "Qua",
  4: "Qui",
  5: "Sex",
  6: "Sáb",
  7: "Dom",
};

export const WEEKDAY_LONG: Record<Weekday, string> = {
  1: "segunda-feira",
  2: "terça-feira",
  3: "quarta-feira",
  4: "quinta-feira",
  5: "sexta-feira",
  6: "sábado",
  7: "domingo",
};

/** "às terças", "aos sábados"… */
export const WEEKDAY_RECURRING: Record<Weekday, string> = {
  1: "às segundas",
  2: "às terças",
  3: "às quartas",
  4: "às quintas",
  5: "às sextas",
  6: "aos sábados",
  7: "aos domingos",
};

export function formatWeekdayList(days: readonly Weekday[]): string {
  if (days.length === 7) return "Todos os dias";
  return days.map((d) => WEEKDAY_SHORT[d]).join(", ");
}

const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const MONTHS_LONG = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

/** "24 nov" a partir de "2026-11-24". */
export function formatShortDate(date: string): string {
  const [, m, d] = date.split("-");
  return `${Number(d)} ${MONTHS[Number(m) - 1] ?? ""}`;
}

/** "dezembro de 2026" a partir de "2026-12" ou de uma data. */
export function formatMonth(date: string): string {
  const [y, m] = date.split("-");
  return `${MONTHS_LONG[Number(m) - 1] ?? ""} de ${y}`;
}

/** "dez/26" a partir de "2026-12" ou de uma data. */
export function formatMonthShort(date: string): string {
  const [y, m] = date.split("-");
  return `${MONTHS[Number(m) - 1] ?? ""}/${(y ?? "").slice(2)}`;
}

/** "24 de novembro de 2026". */
export function formatLongDate(date: string): string {
  const [y, m, d] = date.split("-");
  return `${Number(d)} de ${MONTHS_LONG[Number(m) - 1] ?? ""} de ${y}`;
}

export const ITEM_STATUS_LABEL = {
  planejado: "Planejado",
  concluido: "Feito",
  parcial: "Parcial",
  adiado: "Adiado",
  cancelado: "Cancelado",
  nao_iniciado: "Não fiz",
} as const;

export const OUTCOME_LABEL = {
  concluida: "Feito",
  parcial: "Parcial",
  adiada: "Adiar",
  nao_iniciada: "Não fiz",
  cancelada: "Cancelar",
} as const;

export const PRIORITY_LABEL: Record<number, string> = {
  1: "Crítica",
  2: "Alta",
  3: "Média",
  4: "Baixa",
  5: "Opcional",
};

export function formatMinutes(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h}h${String(m).padStart(2, "0")}` : `${h}h`;
}
