"use client";

import Link from "next/link";
import { Heart } from "lucide-react";
import { startTransition, useOptimistic, useState, useTransition } from "react";
import { toast } from "sonner";
import { clearMoodAction, saveMoodAction } from "@/app/(app)/overview-actions";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { WEEKDAY_SHORT } from "@/lib/labels";
import { MOOD_LABEL, MOOD_LEVELS, type MoodLevel } from "@/lib/db/mood";
import { isoWeekday } from "@/lib/scheduler/time";
import { cn } from "@/lib/utils";

/** Rostinhos próprios (desenho do protótipo, sem imagem externa). */
const FACES: Record<MoodLevel, { bg: string; fg: string; mouth: string; eyes?: string }> = {
  1: { bg: "#E0245E", fg: "#FFF4DE", mouth: "M18 37 Q26 30 34 37" },
  2: { bg: "#FF7F1F", fg: "#2B3A0E", mouth: "M19 34 H33", eyes: "M15 24 q4 3 8 0 M29 24 q4 3 8 0" },
  3: { bg: "#FFC21A", fg: "#2B3A0E", mouth: "M20 33 Q26 35 32 33" },
  4: { bg: "#BAC841", fg: "#2B3A0E", mouth: "M18 31 Q26 39 34 31" },
  5: { bg: "#FB78A5", fg: "#2B3A0E", mouth: "M17 30 Q26 42 35 30 Z", eyes: "M15 24 q4 -4 8 0 M29 24 q4 -4 8 0" },
};

export function MoodFace({ mood, size = 48, className }: { mood: MoodLevel; size?: number; className?: string }) {
  const f = FACES[mood];
  const filled = f.mouth.endsWith("Z");
  return (
    <svg viewBox="0 0 52 52" width={size} height={size} aria-hidden className={className}>
      <rect x="2" y="2" width="48" height="48" rx="16" fill={f.bg} />
      {f.eyes ? (
        <path d={f.eyes} stroke={f.fg} strokeWidth="2.6" fill="none" strokeLinecap="round" />
      ) : (
        <>
          <circle cx="19" cy="23" r="2.8" fill={f.fg} />
          <circle cx="33" cy="23" r="2.8" fill={f.fg} />
        </>
      )}
      <path d={f.mouth} stroke={f.fg} strokeWidth="2.6" fill={filled ? f.fg : "none"} strokeLinecap="round" strokeLinejoin="round" />
      <ellipse cx="12" cy="31" rx="4" ry="2.4" fill="#fff" opacity=".35" />
      <ellipse cx="40" cy="31" rx="4" ry="2.4" fill="#fff" opacity=".35" />
    </svg>
  );
}

export interface MoodDayView {
  date: string;
  mood: MoodLevel | null;
  note: string | null;
}

type Patch = { date: string; mood: MoodLevel | null; note?: string | null };

function reduce(days: MoodDayView[], p: Patch): MoodDayView[] {
  return days.map((d) => (d.date === p.date ? { ...d, mood: p.mood, note: p.note === undefined ? d.note : p.note } : d));
}

/**
 * "Como está o dia?" (decisão 76): um toque registra o humor de hoje; a nota é
 * opcional. Sem diagnóstico nem correlação (decisão 62).
 */
export function MoodCard({ week, today }: { week: MoodDayView[]; today: string }) {
  const [days, apply] = useOptimistic(week, reduce);
  const todayView = days.find((d) => d.date === today) ?? { date: today, mood: null, note: null };
  const [noting, setNoting] = useState(false);
  const [note, setNote] = useState(todayView.note ?? "");
  const [saving, startSaving] = useTransition();

  const pick = (mood: MoodLevel) => {
    const again = todayView.mood === mood;
    startTransition(async () => {
      apply({ date: today, mood: again ? null : mood });
      const r = again ? await clearMoodAction({ date: today }) : await saveMoodAction({ date: today, mood });
      if (!r.ok) toast.error(r.error ?? "Não foi possível salvar. A tela voltou ao estado anterior.");
      else if (!again) toast.success(`Registrado: dia ${MOOD_LABEL[mood]}.`);
    });
  };

  const saveNote = () =>
    startSaving(async () => {
      if (!todayView.mood) return;
      const r = await saveMoodAction({ date: today, mood: todayView.mood, note });
      if (r.ok) {
        toast.success("Nota guardada.");
        setNoting(false);
      } else toast.error(r.error ?? "Não foi possível salvar a nota.");
    });

  return (
    <section aria-labelledby="humor" className="grid grid-cols-[minmax(0,1fr)] content-start gap-3 rounded-3xl bg-card p-4 ring-1 ring-rule sm:p-5">
      <div className="flex items-center gap-2">
        <h2 id="humor" className="flex items-center gap-2 text-xl">
          <Heart className="size-5" aria-hidden /> Como está o dia?
        </h2>
        <Link href="/humor" className="ml-auto text-sm underline decoration-framboesa underline-offset-2">
          histórico
        </Link>
      </div>
      <div className="grid grid-cols-5 gap-1" role="radiogroup" aria-label="Humor de hoje">
        {MOOD_LEVELS.map((m) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={todayView.mood === m}
            onClick={() => pick(m)}
            className={cn(
              "flex flex-col items-center gap-1 rounded-2xl py-1.5 text-xs font-semibold transition-transform",
              todayView.mood === m ? "bg-soft ring-2 ring-oliva-profundo" : "opacity-80 hover:-translate-y-0.5 hover:opacity-100",
            )}
          >
            <MoodFace mood={m} size={40} />
            {MOOD_LABEL[m]}
          </button>
        ))}
      </div>

      {todayView.mood &&
        (noting ? (
          <div className="grid gap-2">
            <Textarea autoFocus rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="O que pesou ou ajudou hoje? (opcional)" aria-label="Nota do dia" />
            <div className="flex gap-2">
              <Button size="sm" disabled={saving} onClick={saveNote}>
                Guardar nota
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setNoting(false)}>
                Cancelar
              </Button>
            </div>
          </div>
        ) : (
          <button type="button" onClick={() => setNoting(true)} className="justify-self-start text-sm underline decoration-framboesa underline-offset-2">
            {todayView.note ? `Nota: ${todayView.note.length > 60 ? `${todayView.note.slice(0, 60)}…` : todayView.note}` : "Anotar o contexto"}
          </button>
        ))}

      <ol className="grid grid-cols-7 gap-1 border-t border-dotted pt-3" aria-label="Humor da semana">
        {days.map((d) => (
          <li key={d.date} className="flex flex-col items-center gap-1 text-[11px]" title={d.mood ? `${WEEKDAY_SHORT[isoWeekday(d.date)]}: ${MOOD_LABEL[d.mood]}` : undefined}>
            {d.mood ? <MoodFace mood={d.mood} size={24} /> : <span className="size-6 rounded-lg border border-dashed border-rule" aria-hidden />}
            <span className={cn(d.date === today ? "font-extrabold" : "text-muted-foreground")}>{WEEKDAY_SHORT[isoWeekday(d.date)]}</span>
            <span className="sr-only">{d.mood ? MOOD_LABEL[d.mood] : "sem registro"}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
