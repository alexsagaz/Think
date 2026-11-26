import type { Metadata } from "next";
import Link from "next/link";
import { AutoRefresh } from "@/components/app/auto-refresh";
import { blockClasses, KIND_ICON } from "@/components/calendar/block-style";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getAppContext } from "@/lib/app-context";
import { loadRoutine } from "@/lib/db/routine";
import { formatLongDate, KIND_LABEL, THEME_LABEL, WEEKDAY_LONG } from "@/lib/labels";
import { currentAndNext, projectDay, type ProjectedBlock } from "@/lib/scheduler/projection";
import { formatHHMM, nowInTimezone } from "@/lib/scheduler/time";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Hoje" };

function range(item: ProjectedBlock) {
  return `${formatHHMM(item.block.start)}–${formatHHMM(item.block.end)}`;
}

export default async function HojePage() {
  const ctx = await getAppContext();
  if (ctx.status !== "ok") return null;

  const now = nowInTimezone(ctx.timezone);
  const routine = await loadRoutine(ctx.db);
  const day = projectDay(routine, now.date, ctx.timezone);
  const { current, next } = currentAndNext(day, now.minutes);

  return (
    <div className="mx-auto grid max-w-3xl grid-cols-[minmax(0,1fr)] gap-5">
      <AutoRefresh />
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Hoje</h1>
        <p className="text-sm text-muted-foreground">
          {WEEKDAY_LONG[day.weekday]}, {formatLongDate(day.date)} · {day.profile?.name ?? "Sem perfil"} · agora{" "}
          {formatHHMM(now.minutes)}
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Card className="gap-2 py-4">
          <CardHeader className="px-4">
            <CardDescription>Agora</CardDescription>
            <CardTitle className="text-lg">{current ? current.block.title : "Nenhum bloco"}</CardTitle>
          </CardHeader>
          <CardContent className="px-4 text-sm text-muted-foreground">
            {current
              ? `${range(current)} · ${KIND_LABEL[current.block.kind]}`
              : next
                ? `Tempo livre até ${formatHHMM(next.block.start)}.`
                : "Sem mais blocos hoje."}
          </CardContent>
        </Card>
        <Card className="gap-2 py-4">
          <CardHeader className="px-4">
            <CardDescription>Próximo</CardDescription>
            <CardTitle className="text-lg">{next ? next.block.title : "—"}</CardTitle>
          </CardHeader>
          <CardContent className="px-4 text-sm text-muted-foreground">
            {next ? `${range(next)} · ${KIND_LABEL[next.block.kind]}` : "Nada mais na grade de hoje."}
          </CardContent>
        </Card>
      </div>

      <section aria-labelledby="grade-hoje" className="grid grid-cols-[minmax(0,1fr)] gap-2">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <h2 id="grade-hoje" className="font-medium">
            Grade de hoje
          </h2>
          <Link href={`/calendario?modo=dia&data=${day.date}`} className="text-sm underline underline-offset-4">
            Abrir no calendário
          </Link>
        </div>
        {day.items.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhum bloco para hoje.</p>
        ) : (
          <ol className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
            {day.items.map((item) => {
              const Icon = KIND_ICON[item.block.kind];
              const past = item.block.end <= now.minutes;
              const isCurrent = current?.block.id === item.block.id;
              return (
                <li
                  key={item.block.id}
                  className={cn(
                    "flex items-center gap-3 rounded-md px-3 py-2 text-sm",
                    blockClasses(item.block.kind, item.block.theme),
                    past && "opacity-50",
                    isCurrent && "ring-2 ring-amber-400",
                  )}
                >
                  <span className="w-24 shrink-0 tabular-nums">{range(item)}</span>
                  <Icon className="size-4 shrink-0 opacity-70" aria-label={KIND_LABEL[item.block.kind]} />
                  <span className="min-w-0 flex-1 truncate font-medium">{item.block.title}</span>
                  {item.block.theme && (
                    <span className="hidden text-xs text-muted-foreground sm:inline">{THEME_LABEL[item.block.theme]}</span>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </section>
    </div>
  );
}
