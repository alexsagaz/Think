import type { Metadata } from "next";
import Link from "next/link";
import { AutoRefresh } from "@/components/app/auto-refresh";
import { DayRitual } from "@/components/day/day-ritual";
import { DayTimeline } from "@/components/day/day-timeline";
import { NowCards, NowClock } from "@/components/day/now-cards";
import { getAppContext } from "@/lib/app-context";
import { dailyMaintenance, loadPendingPast } from "@/lib/db/day";
import { loadPreferences, loadRoutine } from "@/lib/db/routine";
import { listTasks } from "@/lib/db/tasks";
import { listReminders } from "@/lib/db/capture";
import { ReminderRow } from "@/components/lists/reminder-list";
import { suggestTasks } from "@/lib/scheduler/fit";
import { buildDayPlans, fetchDayData } from "@/lib/day/load";
import { toItemView } from "@/lib/day/views";
import { formatLongDate, WEEKDAY_LONG } from "@/lib/labels";
import { projectDay } from "@/lib/scheduler/projection";
import { addDays, formatHHMM, nowInTimezone } from "@/lib/scheduler/time";
import { timed } from "@/lib/perf/timing";

export const metadata: Metadata = { title: "Hoje" };

export default async function HojePage() {
  const ctx = await getAppContext();
  if (ctx.status !== "ok") return null;

  const now = nowInTimezone(ctx.timezone);
  // Uma rodada de consultas em paralelo (decisão 53). Só a fila espera a
  // manutenção diária, porque ela pode devolver tarefas para a fila.
  const [routine, dayData, pending, queue, prefs, reminders] = await timed("hoje", () =>
    Promise.all([
      loadRoutine(ctx.db),
      fetchDayData(ctx.db, [now.date], ctx.timezone, true),
      loadPendingPast(ctx.db, now.date, addDays(now.date, -14), ctx.timezone),
      dailyMaintenance(ctx.db, now.date).then(() => listTasks(ctx.db, ["na_fila"])),
      loadPreferences(ctx.db),
      listReminders(ctx.db, { to: now.date, from: addDays(now.date, -30), onlyOpen: true }),
    ]),
  );
  const day = projectDay(routine, now.date, ctx.timezone);
  const [plan] = buildDayPlans(routine, dayData, [now.date], ctx.timezone, true);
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
      <AutoRefresh date={now.date} timezone={ctx.timezone} />
      <div>
        <h1 className="text-3xl">Hoje</h1>
        <p className="text-sm text-muted-foreground">
          {WEEKDAY_LONG[day.weekday]}, {formatLongDate(day.date)} · {day.profile?.name ?? "Sem perfil"} · agora <NowClock initial={now.minutes} />
        </p>
      </div>

      <NowCards day={day} initialNow={now.minutes} />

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
