"use client";

import { MessageSquareText } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { saveScoreAction } from "@/app/(app)/life-actions";
import { ColorDot } from "@/components/areas/color-picker";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { formatMinutes } from "@/lib/labels";
import { averageScore, SCORE_OPTIONS, type ScorePeriod } from "@/lib/scheduler/life-wheel";
import { cn } from "@/lib/utils";
import { WheelChart, type WheelAxis } from "./wheel-chart";

export interface ScoreArea extends WheelAxis {
  /** Nota e comentário já salvos neste período. */
  score: number | null;
  note: string | null;
  /** Nota do período anterior, para comparar. */
  previous: number | null;
  minutes: number;
  tasksDone: number;
  habitChecks: number;
}

function statLine(a: Pick<ScoreArea, "minutes" | "tasksDone" | "habitChecks">): string {
  const parts = [
    a.minutes > 0 ? formatMinutes(a.minutes) : "",
    a.tasksDone > 0 ? `${a.tasksDone} ${a.tasksDone === 1 ? "tarefa" : "tarefas"}` : "",
    a.habitChecks > 0 ? `${a.habitChecks} ${a.habitChecks === 1 ? "hábito" : "hábitos"}` : "",
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : "nada registrado";
}

/**
 * Avaliação de 1 a 10 por área (decisão 81), com o tempo e as tarefas do período ao
 * lado. Tocar no número salva; tocar de novo no mesmo número apaga a nota.
 */
export function ScoreBoard({
  period,
  periodStart,
  areas,
  noArea,
  currentLabel,
  previousLabel,
}: {
  period: ScorePeriod;
  periodStart: string;
  areas: ScoreArea[];
  /** Tempo e tarefas sem área no período. */
  noArea: { minutes: number; tasksDone: number; habitChecks: number } | null;
  currentLabel: string;
  previousLabel: string;
}) {
  const [scores, setScores] = useState<Record<string, number | null>>(() => Object.fromEntries(areas.map((a) => [a.id, a.score])));
  const [notes, setNotes] = useState<Record<string, string>>(() => Object.fromEntries(areas.map((a) => [a.id, a.note ?? ""])));
  const [openNote, setOpenNote] = useState<string | null>(null);
  const [, start] = useTransition();

  const save = (areaId: string, score: number | null, note: string) => {
    const before = scores[areaId] ?? null;
    setScores((s) => ({ ...s, [areaId]: score }));
    start(async () => {
      const r = await saveScoreAction({ areaId, period, periodStart, score, note: note || null });
      if (!r.ok) {
        setScores((s) => ({ ...s, [areaId]: before }));
        toast.error(r.error ?? "Não foi possível salvar a nota.");
      }
    });
  };

  const current = areas.map((a) => scores[a.id] ?? null);
  const avg = averageScore(current);
  const prevAvg = averageScore(areas.map((a) => a.previous));
  const totalMin = areas.reduce((s, a) => s + a.minutes, 0) + (noArea?.minutes ?? 0);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
      <ul className="grid grid-cols-[minmax(0,1fr)] gap-2">
        {areas.map((a) => {
          const s = scores[a.id] ?? null;
          const share = totalMin > 0 ? Math.round((a.minutes / totalMin) * 100) : 0;
          return (
            <li key={a.id} className="grid gap-1.5 rounded-2xl bg-card p-3 ring-1 ring-rule">
              <div className="flex items-center gap-2">
                <ColorDot color={a.color} />
                <span className="min-w-0 flex-1 truncate font-bold">{a.name}</span>
                {a.previous != null && <span className="shrink-0 text-xs text-muted-foreground">antes {a.previous}</span>}
                <button
                  type="button"
                  onClick={() => setOpenNote(openNote === a.id ? null : a.id)}
                  className={cn("shrink-0 rounded-full p-1 hover:bg-soft", notes[a.id] && "text-oliva-profundo")}
                  aria-label={`Comentário sobre ${a.name}`}
                  aria-expanded={openNote === a.id}
                >
                  <MessageSquareText className="size-4" aria-hidden />
                </button>
              </div>
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <span className="min-w-0 flex-1 truncate">{statLine(a)}</span>
                {share > 0 && <span className="shrink-0 tabular-nums">{share}% do tempo</span>}
              </div>
              <div className="grid grid-cols-10 gap-0.5" role="radiogroup" aria-label={`Nota de ${a.name}`}>
                {SCORE_OPTIONS.map((v) => (
                  <button
                    key={v}
                    type="button"
                    role="radio"
                    aria-checked={s === v}
                    onClick={() => save(a.id, s === v ? null : v, notes[a.id] ?? "")}
                    className={cn(
                      "h-8 min-w-0 rounded-lg text-sm font-bold tabular-nums transition-colors",
                      s === v ? "bg-oliva-profundo text-creme" : s != null && v < s ? "bg-broto/60" : "bg-soft text-muted-foreground hover:bg-broto/40",
                    )}
                  >
                    {v}
                  </button>
                ))}
              </div>
              {openNote === a.id && (
                <div className="grid gap-1.5">
                  <Textarea
                    rows={2}
                    maxLength={1000}
                    value={notes[a.id] ?? ""}
                    onChange={(e) => setNotes((n) => ({ ...n, [a.id]: e.target.value }))}
                    placeholder="O que faria essa nota subir 1 ponto?"
                    aria-label={`Comentário sobre ${a.name}`}
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    className="justify-self-start"
                    disabled={s == null}
                    title={s == null ? "Dê uma nota antes de comentar" : undefined}
                    onClick={() => {
                      save(a.id, s, notes[a.id] ?? "");
                      setOpenNote(null);
                      toast.success("Comentário salvo.");
                    }}
                  >
                    Salvar comentário
                  </Button>
                </div>
              )}
            </li>
          );
        })}
        {noArea && noArea.minutes + noArea.tasksDone + noArea.habitChecks > 0 && (
          <li className="rounded-2xl bg-soft px-3 py-2 text-xs text-muted-foreground">Sem área: {statLine(noArea)}</li>
        )}
      </ul>
      <div className="grid content-start gap-2 lg:sticky lg:top-4">
        <WheelChart axes={areas} current={current} previous={areas.map((a) => a.previous)} currentLabel={currentLabel} previousLabel={previousLabel} />
        <p className="text-center text-sm">
          Média: <strong>{avg ?? "—"}</strong>
          {prevAvg != null && <span className="text-muted-foreground"> · antes {prevAvg}</span>}
        </p>
      </div>
    </div>
  );
}
