import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { OutcomeControl } from "@/components/day/outcome-control";
import { WeekDistribute } from "@/components/planning/week-distribute";
import { WeekFocus } from "@/components/planning/week-focus";
import { WeekProposal } from "@/components/planning/week-proposal";
import { Button } from "@/components/ui/button";
import { getAppContext } from "@/lib/app-context";
import { areaViewOf, toAreaView } from "@/lib/calendar/views";
import { loadItems, loadPendingPast } from "@/lib/db/day";
import { loadPendingProposal, loadWeekPlan } from "@/lib/db/planning";
import { loadRoutine } from "@/lib/db/routine";
import { listProjects, listTasks } from "@/lib/db/tasks";
import { buildDayPlans, fetchDayData } from "@/lib/day/load";
import { toTaskViews } from "@/lib/day/views";
import { formatShortDate, WEEKDAY_SHORT } from "@/lib/labels";
import { addDays, formatHHMM, isoWeekday, isValidIsoDate, nowInTimezone, weekDates } from "@/lib/scheduler/time";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Planejamento" };

const STEPS = [
  { n: 1, label: "Revisar" },
  { n: 2, label: "Foco" },
  { n: 3, label: "Distribuir" },
  { n: 4, label: "Casa" },
] as const;

export default async function PlanejamentoPage({ searchParams }: { searchParams: Promise<{ semana?: string; passo?: string }> }) {
  const ctx = await getAppContext();
  if (ctx.status !== "ok") return null;
  const sp = await searchParams;
  const today = nowInTimezone(ctx.timezone).date;
  const week = weekDates(sp.semana && isValidIsoDate(sp.semana) ? sp.semana : today);
  const step = Math.min(Math.max(Number(sp.passo) || 1, 1), 4);
  const href = (passo: number, semana = week[0]!) => `/planejamento?semana=${semana}&passo=${passo}`;

  let body: React.ReactNode = null;

  if (step === 1) {
    const prev = weekDates(addDays(week[0]!, -7));
    const [items, pending, tasks] = await Promise.all([
      loadItems(ctx.db, prev[0]!, prev[6]!, ctx.timezone),
      loadPendingPast(ctx.db, week[0]! > today ? today : week[0]!, prev[0]!, ctx.timezone),
      listTasks(ctx.db, ["na_fila"]),
    ]);
    const tracked = items.filter((i) => i.source !== "rotina");
    const c = (s: string) => tracked.filter((i) => i.status === s).length;
    const returned = tasks.filter((t) => t.timesPostponed > 0).slice(0, 8);
    body = (
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
        <p className="text-sm text-muted-foreground">
          Semana anterior ({formatShortDate(prev[0]!)} a {formatShortDate(prev[6]!)}): olhar o que aconteceu, sem julgamento. Parcial é avanço; cancelar não é falha.
        </p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            ["Feito", c("concluido")],
            ["Parcial", c("parcial")],
            ["Adiado", c("adiado")],
            ["Não fiz", c("nao_iniciado")],
          ].map(([l, v]) => (
            <div key={l} className="rounded-lg border bg-card px-3 py-2">
              <div className="font-serif text-2xl tabular-nums">{v}</div>
              <div className="text-xs text-muted-foreground">{l}</div>
            </div>
          ))}
        </div>
        {pending.length > 0 && (
          <section className="grid grid-cols-[minmax(0,1fr)] gap-1.5" aria-labelledby="sem-registro">
            <h3 id="sem-registro" className="text-lg">Ficaram sem registro</h3>
            <ul className="grid grid-cols-[minmax(0,1fr)] rounded-lg border bg-card px-3 sm:px-4">
              {pending.map((i) => (
                <li key={i.id} className="flex flex-wrap items-center gap-2 py-2 text-sm rule-dotted last:border-b-0">
                  <span className="w-20 shrink-0 text-xs text-muted-foreground">
                    {WEEKDAY_SHORT[isoWeekday(i.date)]} {formatHHMM(i.start)}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{i.title}</span>
                  <OutcomeControl target={{ kind: "item", itemId: i.id }} status={i.status} compact />
                </li>
              ))}
            </ul>
          </section>
        )}
        {returned.length > 0 && (
          <section className="grid grid-cols-[minmax(0,1fr)] gap-1.5" aria-labelledby="voltaram">
            <h3 id="voltaram" className="text-lg">Voltaram para a fila</h3>
            <ul className="text-sm">
              {returned.map((t) => (
                <li key={t.id} className="rule-dotted py-1.5">
                  {t.title} <span className="text-xs text-muted-foreground">· voltou {t.timesPostponed}x</span>
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground">Vale perguntar: ainda faz sentido? Precisa virar passos menores? Pode sair da lista?</p>
          </section>
        )}
        <Link href="/comprometimento" className="text-sm underline underline-offset-4">Ver o registro completo da semana</Link>
      </div>
    );
  } else if (step === 2) {
    const [plan, projects, routine] = await Promise.all([loadWeekPlan(ctx.db, week[0]!), listProjects(ctx.db), loadRoutine(ctx.db)]);
    const areas = (routine.areas ?? []).filter((a) => !a.archived);
    body = (
      <WeekFocus
        key={week[0]}
        weekStart={week[0]!}
        areas={areas.map(toAreaView)}
        projects={projects.filter((p) => p.status === "ativo").map((p) => ({ id: p.id, name: p.name, area: areaViewOf(p.areaId, areas) }))}
        initial={{ projectIds: plan?.focusProjectIds ?? [], areaIds: plan?.focusAreaIds ?? [], note: plan?.note ?? "" }}
      />
    );
  } else if (step === 3) {
    const [routine, dayData, plan, tasks, projects] = await Promise.all([
      loadRoutine(ctx.db),
      fetchDayData(ctx.db, week, ctx.timezone),
      loadWeekPlan(ctx.db, week[0]!),
      listTasks(ctx.db, ["na_fila"]),
      listProjects(ctx.db),
    ]);
    const plans = buildDayPlans(routine, dayData, week, ctx.timezone);
    body = (
      <WeekDistribute
        days={plans.map((p) => ({ date: p.date, planned: p.load.plannedMin, capacity: p.load.capacityMin }))}
        tasks={toTaskViews(tasks, projects, routine.areas ?? [])}
        focusProjectIds={plan?.focusProjectIds ?? []}
        focusAreaIds={plan?.focusAreaIds ?? []}
        today={today}
        defaultDate={week[0]! > today ? week[0]! : today}
      />
    );
  } else {
    const [proposal, items] = await Promise.all([loadPendingProposal(ctx.db, week[0]!), loadItems(ctx.db, week[0]!, week[6]!, ctx.timezone)]);
    const casa = items.filter((i) => i.source === "recorrencia").sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
    body = (
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        <WeekProposal key={proposal?.id ?? `sem-${week[0]}`} weekStart={week[0]!} proposal={proposal} />
        {casa.length > 0 && (
          <section className="grid grid-cols-[minmax(0,1fr)] gap-1.5" aria-labelledby="ja">
            <h3 id="ja" className="text-lg">Já encaixadas nesta semana</h3>
            <ul className="grid grid-cols-[minmax(0,1fr)] rounded-lg border bg-card px-3 sm:px-4">
              {casa.map((i) => (
                <li key={i.id} className="flex gap-3 py-1.5 text-sm rule-dotted last:border-b-0">
                  <span className="w-24 shrink-0 text-xs text-muted-foreground">
                    {WEEKDAY_SHORT[isoWeekday(i.date)]} {formatHHMM(i.start)}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{i.title}</span>
                  {i.status !== "planejado" && <span className="text-xs text-muted-foreground">{i.status === "concluido" ? "feito" : i.status.replace("_", " ")}</span>}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    );
  }

  return (
    <div className="mx-auto grid max-w-4xl grid-cols-[minmax(0,1fr)] gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <div>
          <h1 className="text-3xl">Planejar a semana</h1>
          <p className="text-sm text-muted-foreground">
            {formatShortDate(week[0]!)} a {formatShortDate(week[6]!)}
          </p>
        </div>
        <div className="ml-auto flex items-center gap-1">
          <Button asChild variant="outline" size="icon-sm" aria-label="Semana anterior">
            <Link href={href(step, addDays(week[0]!, -7))}><ChevronLeft /></Link>
          </Button>
          <Button asChild variant="outline" size="sm"><Link href={`/planejamento?passo=${step}`}>Esta semana</Link></Button>
          <Button asChild variant="outline" size="icon-sm" aria-label="Próxima semana">
            <Link href={href(step, addDays(week[0]!, 7))}><ChevronRight /></Link>
          </Button>
        </div>
      </div>

      <nav aria-label="Passos" className="grid grid-cols-4 gap-1 border-b">
        {STEPS.map((s) => (
          <Link
            key={s.n}
            href={href(s.n)}
            aria-current={step === s.n ? "step" : undefined}
            className={cn(
              "-mb-px border-b-2 px-1 pb-1.5 text-center font-serif text-base",
              step === s.n ? "border-ink text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            <span className="text-xs text-muted-foreground">{s.n}.</span> {s.label}
          </Link>
        ))}
      </nav>

      {body}

      <div className="flex justify-between gap-2">
        {step > 1 ? (
          <Button asChild variant="ghost"><Link href={href(step - 1)}>← {STEPS[step - 2]!.label}</Link></Button>
        ) : <span />}
        {step < 4 && (
          <Button asChild variant="outline"><Link href={href(step + 1)}>{STEPS[step]!.label} →</Link></Button>
        )}
      </div>
    </div>
  );
}
