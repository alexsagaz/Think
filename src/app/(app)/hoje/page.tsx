import type { Metadata } from "next";
import Link from "next/link";
import { AutoRefresh } from "@/components/app/auto-refresh";
import { DayRitual } from "@/components/day/day-ritual";
import { DayTimeline } from "@/components/day/day-timeline";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getAppContext } from "@/lib/app-context";
import { loadPendingPast, returnOverdueTasks } from "@/lib/db/day";
import { loadPreferences, loadRoutine } from "@/lib/db/routine";
import { listTasks } from "@/lib/db/tasks";
import { listReminders } from "@/lib/db/capture";
import { ReminderRow } from "@/components/lists/reminder-list";
import { suggestTasks } from "@/lib/scheduler/fit";
import { loadDayPlans } from "@/lib/day/load";
import { toItemView } from "@/lib/day/views";
import { formatLongDate, KIND_LABEL, WEEKDAY_LONG } from "@/lib/labels";
import { currentAndNext, projectDay, type ProjectedBlock } from "@/lib/scheduler/projection";
import { addDays, formatHHMM, nowInTimezone } from "@/lib/scheduler/time";

export const metadata: Metadata = { title: "Hoje" };

function range(item: ProjectedBlock) {
  return `${formatHHMM(item.block.start)}–${formatHHMM(item.block.end)}`;
}

export default async function HojePage() {
  const ctx = await getAppContext();
  if (ctx.status !== "ok") return null;

  const now = nowInTimezone(ctx.timezone);
  await returnOverdueTasks(ctx.db, now.date);
  const routine = await loadRoutine(ctx.db);
  const day = projectDay(routine, now.date, ctx.timezone);
  const { current, next } = currentAndNext(day, now.minutes);
  const [[plan], pending, queue, prefs, reminders] = await Promise.all([
    loadDayPlans(ctx.db, routine, [now.date], ctx.timezone, true),
    loadPendingPast(ctx.db, now.date, addDays(now.date, -14), ctx.timezone),
    listTasks(ctx.db, ["na_fila"]),
    loadPreferences(ctx.db),
    listReminders(ctx.db, { to: now.date, from: addDays(now.date, -30), onlyOpen: true }),
  ]);
  // Sugestões da fila para o próximo bloco produtivo ainda vago.
  const nextOpen = plan?.blocks.find((b) => b.block.acceptsTasks && b.block.start >= now.minutes && b.specStatus === "vago");
  const nextSuggestions = nextOpen
    ? suggestTasks(
        queue,
        nextOpen.block,
        prefs?.energyCurve ?? [],
        nextOpen.children.map((c) => ({ start: c.start, end: c.end })),
        3,
      )
    : [];

  return (
    <div className="mx-auto grid max-w-3xl grid-cols-[minmax(0,1fr)] gap-5">
      <AutoRefresh />
      <div>
        <h1 className="text-3xl">Hoje</h1>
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
              ? `${range(current)} · termina às ${formatHHMM(current.block.end)}`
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

      {plan && (
        <DayRitual
          plan={plan}
          reminders={reminders.filter((r) => r.remindOn === now.date).length}
          vagos={plan.blocks.filter((b) => b.specStatus === "vago" && b.block.end > now.minutes).length}
        />
      )}

      {reminders.length > 0 && (
        <section aria-labelledby="lembretes" className="grid grid-cols-[minmax(0,1fr)] gap-1">
          <h2 id="lembretes" className="text-lg">Lembretes</h2>
          <ul className="grid grid-cols-[minmax(0,1fr)] rounded-lg border bg-card px-3 sm:px-4">
            {reminders.map((r) => (
              <ReminderRow key={r.id} r={r} today={now.date} />
            ))}
          </ul>
        </section>
      )}

      {nextOpen && nextSuggestions.length > 0 && (
        <section className="rounded-lg border bg-card p-3 text-sm" aria-labelledby="sugestoes">
          <h2 id="sugestoes" className="font-medium">
            Da fila para “{nextOpen.block.title}” ({formatHHMM(nextOpen.block.start)})
          </h2>
          <ul className="mt-1 list-disc pl-5 text-muted-foreground">
            {nextSuggestions.map((t) => (
              <li key={t.id}>{t.title}</li>
            ))}
          </ul>
          <p className="mt-1 text-xs text-muted-foreground">Toque no bloco abaixo para encaixar.</p>
        </section>
      )}

      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-medium">Seu dia</h2>
        <Link href={`/calendario?modo=dia&data=${day.date}`} className="text-sm underline underline-offset-4">
          Abrir no calendário
        </Link>
      </div>
      {plan && <DayTimeline plan={plan} nowMinutes={now.minutes} isToday pendingPast={pending.map(toItemView)} />}
    </div>
  );
}
