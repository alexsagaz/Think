import type { Metadata } from "next";
import { MoodHistory, type MoodMap } from "@/components/mood/mood-history";
import { getAppContext } from "@/lib/app-context";
import { loadMoods } from "@/lib/db/mood";
import { monthGrid, monthRange, shiftMonth } from "@/lib/overview/overview";
import { timed } from "@/lib/perf/timing";
import { nowInTimezone } from "@/lib/scheduler/time";

export const metadata: Metadata = { title: "Humor" };

/** Histórico do humor (decisão 79): mês em rostinhos, registro e nota de cada dia. */
export default async function HumorPage({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const ctx = await getAppContext();
  if (ctx.status !== "ok") return null;
  const sp = await searchParams;
  const today = nowInTimezone(ctx.timezone).date;
  const current = today.slice(0, 7);
  const asked = sp.mes && /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.mes) ? sp.mes : current;
  const month = asked > current ? current : asked;
  const { first, last } = monthRange(`${month}-01`);

  const moods = await timed("humor", () => loadMoods(ctx.db, first, last));
  const map: MoodMap = Object.fromEntries([...moods.values()].map((m) => [m.date, { mood: m.mood, note: m.note }]));

  return (
    <div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] gap-5">
      <div>
        <h1 className="text-3xl sm:text-4xl">Humor</h1>
        <p className="text-sm text-muted-foreground">Como foram os dias. Toque num dia para ver, registrar ou trocar.</p>
      </div>
      <MoodHistory
        key={month}
        month={month}
        weeks={monthGrid(`${month}-01`)}
        moods={map}
        today={today}
        prevHref={`/humor?mes=${shiftMonth(month, -1)}`}
        nextHref={month < current ? `/humor?mes=${shiftMonth(month, 1)}` : null}
      />
    </div>
  );
}
