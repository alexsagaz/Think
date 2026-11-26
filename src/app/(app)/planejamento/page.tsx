import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { WeekProposal } from "@/components/planning/week-proposal";
import { Button } from "@/components/ui/button";
import { getAppContext } from "@/lib/app-context";
import { loadItems } from "@/lib/db/day";
import { loadPendingProposal } from "@/lib/db/planning";
import { formatShortDate, WEEKDAY_SHORT } from "@/lib/labels";
import { addDays, formatHHMM, isoWeekday, isValidIsoDate, nowInTimezone, weekDates } from "@/lib/scheduler/time";

export const metadata: Metadata = { title: "Planejamento" };

export default async function PlanejamentoPage({ searchParams }: { searchParams: Promise<{ semana?: string }> }) {
  const ctx = await getAppContext();
  if (ctx.status !== "ok") return null;
  const sp = await searchParams;
  const today = nowInTimezone(ctx.timezone).date;
  const week = weekDates(sp.semana && isValidIsoDate(sp.semana) ? sp.semana : today);
  const [proposal, items] = await Promise.all([
    loadPendingProposal(ctx.db, week[0]!),
    loadItems(ctx.db, week[0]!, week[6]!, ctx.timezone),
  ]);
  const casa = items.filter((i) => i.source === "recorrencia").sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);

  return (
    <div className="mx-auto grid max-w-3xl grid-cols-[minmax(0,1fr)] gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Planejamento</h1>
          <p className="text-sm text-muted-foreground">
            Semana de {formatShortDate(week[0]!)} a {formatShortDate(week[6]!)}
          </p>
        </div>
        <div className="ml-auto flex items-center gap-1">
          <Button asChild variant="outline" size="icon-sm" aria-label="Semana anterior">
            <Link href={`/planejamento?semana=${addDays(week[0]!, -7)}`}><ChevronLeft /></Link>
          </Button>
          <Button asChild variant="outline" size="sm"><Link href="/planejamento">Esta semana</Link></Button>
          <Button asChild variant="outline" size="icon-sm" aria-label="Próxima semana">
            <Link href={`/planejamento?semana=${addDays(week[0]!, 7)}`}><ChevronRight /></Link>
          </Button>
        </div>
      </div>

      <section className="grid grid-cols-[minmax(0,1fr)] gap-3" aria-labelledby="casa">
        <h2 id="casa" className="text-lg font-medium">Tarefas de casa da semana</h2>
        <WeekProposal key={proposal?.id ?? `sem-${week[0]}`} weekStart={week[0]!} proposal={proposal} />
      </section>

      {casa.length > 0 && (
        <section className="grid grid-cols-[minmax(0,1fr)] gap-1.5" aria-labelledby="ja">
          <h2 id="ja" className="font-medium">Já encaixadas nesta semana</h2>
          <ul className="divide-y rounded-lg border bg-card">
            {casa.map((i) => (
              <li key={i.id} className="flex gap-3 px-3 py-1.5 text-sm">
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

      <p className="text-xs text-muted-foreground">
        Encaixe automático das tarefas da fila, semana atípica e imprevistos chegam na próxima etapa (2B).
      </p>
    </div>
  );
}
