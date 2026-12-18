"use client";

import { ChevronLeft, ChevronRight, Trash2 } from "lucide-react";
import Link from "next/link";
import { startTransition, useOptimistic, useState, useTransition } from "react";
import { toast } from "sonner";
import { clearMoodAction, saveMoodAction } from "@/app/(app)/overview-actions";
import { MoodFace } from "@/components/overview/mood-card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { MOOD_LABEL, MOOD_LEVELS, type MoodLevel } from "@/lib/db/mood";
import { formatLongDate, formatMonth, WEEKDAY_LONG, WEEKDAY_SHORT } from "@/lib/labels";
import type { MonthCell } from "@/lib/overview/overview";
import { isoWeekday } from "@/lib/scheduler/time";
import type { Weekday } from "@/lib/scheduler/types";
import { cn } from "@/lib/utils";

export type MoodMap = Record<string, { mood: MoodLevel; note: string | null }>;
type Patch = { date: string; mood: MoodLevel | null; note?: string | null };

function reduce(map: MoodMap, p: Patch): MoodMap {
  const next = { ...map };
  if (p.mood === null) delete next[p.date];
  else next[p.date] = { mood: p.mood, note: p.note === undefined ? (map[p.date]?.note ?? null) : p.note };
  return next;
}

const WEEK: Weekday[] = [1, 2, 3, 4, 5, 6, 7];

/**
 * Histórico do humor (decisão 79): o mês em rostinhos e, tocando num dia, o
 * registro e a nota daquele dia, que também podem ser feitos ou trocados depois.
 * Só mostra o que foi registrado, sem diagnóstico nem correlação (decisão 62).
 */
export function MoodHistory({
  month,
  weeks,
  moods,
  today,
  prevHref,
  nextHref,
}: {
  month: string;
  weeks: MonthCell[][];
  moods: MoodMap;
  today: string;
  prevHref: string;
  nextHref: string | null;
}) {
  const [saved, setSaved] = useState(moods);
  const [shown, apply] = useOptimistic(saved, reduce);
  const inMonthDays = weeks.flat().filter((c) => c.inMonth && c.date <= today);
  const [selected, setSelected] = useState<string>(() => (today.startsWith(month) ? today : (inMonthDays.at(-1)?.date ?? `${month}-01`)));
  const [note, setNote] = useState(moods[selected]?.note ?? "");
  const [saving, startSaving] = useTransition();
  const sel = shown[selected];

  const choose = (date: string) => {
    setSelected(date);
    setNote(shown[date]?.note ?? "");
  };

  const pick = (mood: MoodLevel) => {
    const date = selected;
    const again = shown[date]?.mood === mood;
    const patch: Patch = { date, mood: again ? null : mood };
    startTransition(async () => {
      apply(patch);
      const r = again ? await clearMoodAction({ date }) : await saveMoodAction({ date, mood });
      if (!r.ok) toast.error(r.error ?? "Não foi possível salvar. A tela voltou ao estado anterior.");
      else {
        setSaved((m) => reduce(m, patch));
        if (again) setNote("");
      }
    });
  };

  const saveNote = () => {
    const date = selected;
    const mood = shown[date]?.mood;
    if (!mood) return;
    startSaving(async () => {
      const r = await saveMoodAction({ date, mood, note });
      if (r.ok) {
        setSaved((m) => reduce(m, { date, mood, note: note.trim() || null }));
        toast.success("Nota guardada.");
      } else toast.error(r.error ?? "Não foi possível salvar a nota.");
    });
  };

  const counts = MOOD_LEVELS.map((m) => ({ m, n: inMonthDays.filter((d) => shown[d.date]?.mood === m).length }));
  const registered = counts.reduce((s, c) => s + c.n, 0);
  const label = formatMonth(`${month}-01`);
  const notes = inMonthDays.filter((d) => shown[d.date]?.note).reverse();

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
      <section aria-labelledby="mes" className="grid grid-cols-[minmax(0,1fr)] content-start gap-3 rounded-3xl bg-card p-4 ring-1 ring-rule sm:p-5">
        <div className="flex items-center gap-2">
          <Button asChild size="icon-sm" variant="ghost" aria-label="Mês anterior">
            <Link href={prevHref}>
              <ChevronLeft />
            </Link>
          </Button>
          <h2 id="mes" className="flex-1 text-center text-xl">
            {label.charAt(0).toUpperCase() + label.slice(1)}
          </h2>
          {nextHref ? (
            <Button asChild size="icon-sm" variant="ghost" aria-label="Próximo mês">
              <Link href={nextHref}>
                <ChevronRight />
              </Link>
            </Button>
          ) : (
            <span className="size-8" aria-hidden />
          )}
        </div>
        <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-bold text-muted-foreground" aria-hidden>
          {WEEK.map((d) => (
            <span key={d}>{WEEKDAY_SHORT[d]}</span>
          ))}
        </div>
        <div className="grid gap-1">
          {weeks.map((w) => (
            <div key={w[0]!.date} className="grid grid-cols-7 gap-1">
              {w.map((c) => {
                const m = shown[c.date];
                const future = c.date > today;
                const day = Number(c.date.slice(8));
                if (!c.inMonth) return <span key={c.date} aria-hidden />;
                return (
                  <button
                    key={c.date}
                    type="button"
                    disabled={future}
                    aria-pressed={selected === c.date}
                    aria-label={`Dia ${day}: ${m ? MOOD_LABEL[m.mood] : "sem registro"}${m?.note ? ", com nota" : ""}`}
                    onClick={() => choose(c.date)}
                    className={cn(
                      "relative grid aspect-square min-w-0 place-items-center rounded-xl text-xs transition-colors",
                      future && "text-muted-foreground/50",
                      selected === c.date ? "bg-soft ring-2 ring-oliva-profundo" : "hover:bg-soft/70",
                      c.date === today && "font-extrabold",
                    )}
                  >
                    {m ? <MoodFace mood={m.mood} size={28} className="max-w-[80%]" /> : <span>{day}</span>}
                    {m?.note && <span className="absolute top-1 right-1 size-1.5 rounded-full bg-chiclete" aria-hidden />}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
        <ul className="flex flex-wrap gap-x-3 gap-y-1 border-t border-dotted pt-3 text-xs" aria-label="Dias por humor no mês">
          {counts.map(({ m, n }) => (
            <li key={m} className="flex items-center gap-1">
              <MoodFace mood={m} size={18} /> {MOOD_LABEL[m]} <b className="tabular-nums">{n}</b>
            </li>
          ))}
          <li className="ml-auto text-muted-foreground">
            {registered} de {inMonthDays.length} dias registrados
          </li>
        </ul>
      </section>

      <div className="grid grid-cols-[minmax(0,1fr)] content-start gap-5">
        <section aria-labelledby="dia" className="grid grid-cols-[minmax(0,1fr)] gap-3 rounded-3xl bg-card p-4 ring-1 ring-rule sm:p-5">
          <h2 id="dia" className="text-xl">
            {WEEKDAY_LONG[isoWeekday(selected)]}, {formatLongDate(selected)}
          </h2>
          <div className="grid grid-cols-5 gap-1" role="radiogroup" aria-label="Humor do dia">
            {MOOD_LEVELS.map((m) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={sel?.mood === m}
                onClick={() => pick(m)}
                className={cn(
                  "flex flex-col items-center gap-1 rounded-2xl py-1.5 text-xs font-semibold",
                  sel?.mood === m ? "bg-soft ring-2 ring-oliva-profundo" : "opacity-70 hover:opacity-100",
                )}
              >
                <MoodFace mood={m} size={36} />
                {MOOD_LABEL[m]}
              </button>
            ))}
          </div>
          {sel ? (
            <div className="grid gap-2">
              <Textarea rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Como foi o dia? (opcional)" aria-label="Nota do dia" />
              <div className="flex flex-wrap gap-2">
                <Button size="sm" disabled={saving || note === (sel.note ?? "")} onClick={saveNote}>
                  Guardar nota
                </Button>
                <Button size="sm" variant="ghost" className="ml-auto text-muted-foreground" onClick={() => pick(sel.mood)}>
                  <Trash2 /> Apagar registro
                </Button>
              </div>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Sem registro neste dia. Toque num rostinho para registrar.</p>
          )}
        </section>

        <section aria-labelledby="notas-mes" className="grid grid-cols-[minmax(0,1fr)] gap-2">
          <h2 id="notas-mes" className="text-lg">
            Notas do mês
          </h2>
          {notes.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhuma nota neste mês.</p>
          ) : (
            <ul className="grid grid-cols-[minmax(0,1fr)] gap-2">
              {notes.map((d) => {
                const m = shown[d.date]!;
                return (
                  <li key={d.date}>
                    <button type="button" onClick={() => choose(d.date)} className="flex w-full items-start gap-3 rounded-2xl bg-card p-3 text-left ring-1 ring-rule hover:bg-soft/50">
                      <MoodFace mood={m.mood} size={28} className="shrink-0" />
                      <span className="min-w-0">
                        <span className="block text-xs font-bold text-muted-foreground">
                          {WEEKDAY_SHORT[isoWeekday(d.date)]}, {formatLongDate(d.date)}
                        </span>
                        <span className="block text-sm break-words whitespace-pre-line">{m.note}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
