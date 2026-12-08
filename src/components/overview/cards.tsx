/** Cartões da Visão geral que só mostram dados (renderizados no servidor, decisão 76). */
import { BellRing, ChevronLeft, ChevronRight, CircleDot, FolderKanban, Inbox, Sun, Timer } from "lucide-react";
import Link from "next/link";
import { NoteKindBadge } from "@/components/notes/note-kind";
import type { NoteKind } from "@/lib/db/notes";
import { formatMinutes, formatMonth, WEEKDAY_SHORT } from "@/lib/labels";
import type { AttentionItem, DayLineItem, FocusWeek, MonthCell, ProjectProgress } from "@/lib/overview/overview";
import { formatHHMM, isoWeekday } from "@/lib/scheduler/time";
import { cn } from "@/lib/utils";

/** Forma decorativa grande e suave no canto dos cartões coloridos (decisão 66). */
function Blob({ className, color }: { className?: string; color: string }) {
  return (
    <svg aria-hidden viewBox="0 0 200 200" className={cn("pointer-events-none absolute", className)}>
      <path fill={color} d="M47.7,-62.3C61.2,-52.6,71.3,-38.1,75.6,-21.9C79.9,-5.7,78.4,12.2,70.9,26.8C63.4,41.4,49.9,52.7,34.6,60.7C19.3,68.7,2.2,73.4,-15.6,71.9C-33.4,70.4,-51.9,62.8,-63.4,49.1C-74.9,35.4,-79.4,15.6,-76.5,-2.4C-73.6,-20.4,-63.3,-36.6,-49.6,-46.4C-35.9,-56.2,-18,-59.6,-0.5,-59C17,-58.4,34.2,-72,47.7,-62.3Z" transform="translate(100 100)" />
    </svg>
  );
}

export function FocusCard({ focus }: { focus: FocusWeek }) {
  const max = Math.max(60, ...focus.days.map((d) => d.minutes));
  return (
    <section aria-labelledby="foco-semana" className="relative grid grid-cols-[minmax(0,1fr)] content-start gap-3 overflow-hidden rounded-3xl bg-algodao p-4 sm:p-5">
      <Blob color="#FB78A5" className="-right-14 -bottom-16 size-48 opacity-40" />
      <h2 id="foco-semana" className="relative flex items-center gap-2 text-xl">
        <Timer className="size-5" aria-hidden /> Foco da semana
      </h2>
      <dl className="relative grid grid-cols-3 gap-2">
        {[
          [focus.totalMin ? formatMinutes(focus.totalMin) : "0 min", "no total"],
          [String(focus.sessions), focus.sessions === 1 ? "sessão" : "sessões"],
          [String(focus.interruptions), focus.interruptions === 1 ? "interrupção" : "interrupções"],
        ].map(([v, l]) => (
          <div key={l}>
            <dt className="sr-only">{l}</dt>
            <dd className="text-2xl font-extrabold tabular-nums">{v}</dd>
            <dd className="text-xs font-semibold">{l}</dd>
          </div>
        ))}
      </dl>
      <ol className="relative grid h-24 grid-cols-7 items-end gap-1.5" aria-label="Minutos de foco por dia">
        {focus.days.map((d) => (
          <li key={d.date} className="flex h-full flex-col items-center justify-end gap-1" title={`${WEEKDAY_SHORT[isoWeekday(d.date)]}: ${d.minutes ? formatMinutes(d.minutes) : "sem foco"}`}>
            <span
              className={cn("w-full max-w-7 rounded-t-lg", d.minutes ? "bg-framboesa" : "bg-white/50")}
              style={{ height: `${d.minutes ? Math.max(8, (d.minutes / max) * 100) : 6}%` }}
            />
            <span className="text-[11px] font-semibold">{WEEKDAY_SHORT[isoWeekday(d.date)]}</span>
            <span className="sr-only">{d.minutes ? formatMinutes(d.minutes) : "sem foco"}</span>
          </li>
        ))}
      </ol>
      {focus.sessions === 0 && <p className="relative text-xs">Nenhuma sessão nesta semana ainda. O Foco registra o tempo sozinho.</p>}
    </section>
  );
}

export function AttentionCard({ items }: { items: AttentionItem[] }) {
  return (
    <section aria-labelledby="atencao" className="relative grid grid-cols-[minmax(0,1fr)] content-start gap-3 overflow-hidden rounded-3xl bg-amarelo/50 p-4 sm:p-5">
      <Blob color="#FFC21A" className="-top-16 -right-16 size-48 opacity-50" />
      <h2 id="atencao" className="relative flex items-center gap-2 text-xl">
        <BellRing className="size-5" aria-hidden /> Pede a sua atenção
      </h2>
      {items.length === 0 ? (
        <p className="relative text-sm">Nada urgente. Bom momento para algo que você gosta.</p>
      ) : (
        <ul className="relative grid grid-cols-[minmax(0,1fr)] gap-1.5">
          {items.map((i) => (
            <li key={i.key}>
              <Link href={i.href} className="flex items-center gap-2 rounded-2xl bg-card/70 px-3 py-2 text-sm hover:bg-card">
                <CircleDot className={cn("size-4 shrink-0", i.tone === "urgente" && "text-framboesa")} aria-hidden />
                <span className="min-w-0 flex-1 truncate font-semibold">{i.text}</span>
                <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold", i.tone === "urgente" ? "bg-framboesa text-white" : "bg-soft")}>{i.tag}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const BAR_COLORS = ["bg-framboesa", "bg-laranja", "bg-oliva", "bg-chiclete", "bg-amarelo"];

export function ProjectsCard({ projects }: { projects: ProjectProgress[] }) {
  return (
    <section aria-labelledby="andamento" className="grid grid-cols-[minmax(0,1fr)] content-start gap-3 rounded-3xl bg-card p-4 ring-1 ring-rule sm:p-5">
      <div className="flex items-center gap-2">
        <h2 id="andamento" className="flex items-center gap-2 text-xl">
          <FolderKanban className="size-5" aria-hidden /> Em andamento
        </h2>
        <Link href="/tarefas?aba=projetos" className="ml-auto text-sm underline decoration-framboesa underline-offset-2">
          ver todos
        </Link>
      </div>
      {projects.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhum projeto ativo.</p>
      ) : (
        <ul className="grid grid-cols-[minmax(0,1fr)] gap-3">
          {projects.map((p, i) => (
            <li key={p.id}>
              <Link href={`/projetos/${p.id}`} className="grid gap-1 hover:opacity-80">
                <span className="flex items-baseline gap-2 text-sm">
                  <span className="min-w-0 flex-1 truncate font-semibold">{p.name}</span>
                  <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{p.total ? `${p.done}/${p.total} passos` : "sem passos"}</span>
                </span>
                <span className="h-2 overflow-hidden rounded-full bg-soft" aria-hidden>
                  <i className={cn("block h-full rounded-full", BAR_COLORS[i % BAR_COLORS.length])} style={{ width: `${p.percent}%` }} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export interface CaptureView {
  key: string;
  text: string;
  href: string;
  /** Tipo da nota ou `null` para item da Caixa de entrada. */
  kind: NoteKind | null;
}

export function CapturesCard({ items }: { items: CaptureView[] }) {
  return (
    <section aria-labelledby="capturas" className="grid grid-cols-[minmax(0,1fr)] content-start gap-3 rounded-3xl bg-card p-4 ring-1 ring-rule sm:p-5">
      <div className="flex items-center gap-2">
        <h2 id="capturas" className="flex items-center gap-2 text-xl">
          <Inbox className="size-5" aria-hidden /> Capturas recentes
        </h2>
        <Link href="/entrada" className="ml-auto text-sm underline decoration-framboesa underline-offset-2">
          caixa de entrada
        </Link>
      </div>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nada capturado ainda. Use a tecla N ou o botão +.</p>
      ) : (
        <ul className="grid grid-cols-[minmax(0,1fr)] gap-2 sm:grid-cols-3">
          {items.map((c) => (
            <li key={c.key}>
              <Link href={c.href} className="flex h-full flex-col gap-1.5 rounded-2xl bg-soft p-3 text-sm hover:bg-algodao">
                {c.kind ? (
                  <NoteKindBadge kind={c.kind} className="self-start bg-card" />
                ) : (
                  <span className="inline-flex items-center gap-1 self-start rounded-full bg-card px-2 py-0.5 text-xs font-semibold">
                    <Inbox className="size-3" aria-hidden /> Para triar
                  </span>
                )}
                <span className="line-clamp-3 break-words">{c.text}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function MiniCalendar({ weeks, month, today, marked, hrefFor }: { weeks: MonthCell[][]; month: string; today: string; marked: Set<string>; hrefFor: (month: string) => string }) {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const prev = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
  return (
    <section aria-label="Calendário do mês" className="grid gap-2 rounded-3xl bg-card p-4 ring-1 ring-rule">
      <div className="flex items-center gap-1">
        <Link href={hrefFor(prev)} aria-label="Mês anterior" className="grid size-8 place-items-center rounded-full hover:bg-soft">
          <ChevronLeft className="size-4" />
        </Link>
        <strong className="flex-1 text-center">{formatMonth(month).replace(/^./, (c) => c.toUpperCase())}</strong>
        <Link href={hrefFor(next)} aria-label="Próximo mês" className="grid size-8 place-items-center rounded-full hover:bg-soft">
          <ChevronRight className="size-4" />
        </Link>
      </div>
      <table className="w-full table-fixed text-center text-sm">
        <thead>
          <tr className="text-xs text-muted-foreground">
            {["S", "T", "Q", "Q", "S", "S", "D"].map((d, i) => (
              <th key={i} className="py-1 font-semibold">
                <abbr title={WEEKDAY_SHORT[(i + 1) as 1]} className="no-underline">
                  {d}
                </abbr>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((w) => (
            <tr key={w[0]!.date}>
              {w.map((c) => {
                const isToday = c.date === today;
                const has = marked.has(c.date);
                return (
                  <td key={c.date} className="p-0.5">
                    <Link
                      href={`/calendario?data=${c.date}`}
                      aria-label={`${Number(c.date.slice(8))}${has ? ", com compromisso ou tarefa" : ""}${isToday ? ", hoje" : ""}`}
                      className={cn(
                        "relative mx-auto grid size-8 place-items-center rounded-full tabular-nums",
                        !c.inMonth && "text-muted-foreground/50",
                        isToday ? "bg-framboesa font-extrabold text-white" : "hover:bg-soft",
                      )}
                    >
                      {Number(c.date.slice(8))}
                      {has && <span aria-hidden className={cn("absolute bottom-0.5 size-1 rounded-full", isToday ? "bg-white" : "bg-oliva")} />}
                    </Link>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

const LINE_COLOR: Record<DayLineItem["kind"], string> = {
  trabalho: "bg-oliva",
  compromisso: "bg-laranja",
  tarefa: "bg-chiclete",
  casa: "bg-amarelo",
  cuidado: "bg-broto",
  habito: "bg-algodao ring-1 ring-oliva/40",
};

export function DayLineCard({ items, plannedMin, capacityMin, levelLabel }: { items: DayLineItem[]; plannedMin: number; capacityMin: number; levelLabel: string }) {
  const pct = capacityMin ? Math.min(100, Math.round((plannedMin / capacityMin) * 100)) : plannedMin ? 100 : 0;
  return (
    <section aria-labelledby="linha-dia" className="grid grid-cols-[minmax(0,1fr)] gap-3 rounded-3xl bg-card p-4 ring-1 ring-rule">
      <h2 id="linha-dia" className="flex items-center gap-2 text-xl">
        <Sun className="size-5" aria-hidden /> Linha do dia
      </h2>
      <div className="grid gap-1.5">
        <p className="text-sm text-muted-foreground">
          Dia <b className="text-foreground">{levelLabel}</b>: {formatMinutes(plannedMin)} planejados de {capacityMin ? formatMinutes(capacityMin) : "0 min"}
        </p>
        <span className="h-2 overflow-hidden rounded-full bg-soft" aria-hidden>
          <i className={cn("block h-full rounded-full", plannedMin > capacityMin ? "bg-framboesa" : "bg-oliva")} style={{ width: `${pct}%` }} />
        </span>
      </div>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">Dia livre: sem trabalho, compromissos ou tarefas planejadas.</p>
      ) : (
        <ol className="grid gap-1">
          {items.map((i) => (
            <li key={i.key} className={cn("flex items-center gap-2 text-sm", i.done && "opacity-60")}>
              <time className="w-11 shrink-0 text-xs font-semibold tabular-nums">{i.start !== null ? formatHHMM(i.start) : "—"}</time>
              <span className={cn("h-6 w-1.5 shrink-0 rounded-full", LINE_COLOR[i.kind])} aria-hidden />
              <span className={cn("min-w-0 flex-1 truncate", i.done && "line-through")}>{i.title}</span>
              {i.end !== null && (i.kind === "trabalho" || i.kind === "compromisso") && <span className="shrink-0 text-xs text-muted-foreground tabular-nums">até {formatHHMM(i.end)}</span>}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
