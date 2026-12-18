"use client";

import { ArrowRight, Moon, Timer } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useNowMinutes } from "@/lib/client/use-now";
import { formatMinutes } from "@/lib/labels";
import { nowState, type Anchor } from "@/lib/scheduler/flex";
import { formatHHMM } from "@/lib/scheduler/time";

/** "Agora" da Visão geral: âncora atual (ou tempo livre), o que vem depois e o atalho para o foco. */
export function NowCard({
  anchors,
  timedTasks,
  initialNow,
  focusHref,
  focusLabel,
}: {
  anchors: Anchor[];
  /** Tarefas do plano de hoje com horário (abertas). */
  timedTasks: { id: string; title: string; time: number }[];
  initialNow: number;
  focusHref: string;
  focusLabel: string | null;
}) {
  const now = useNowMinutes(initialNow);
  const state = nowState(anchors, now);
  const next = [
    ...anchors.filter((a) => a.start > now).map((a) => ({ title: a.title, at: a.start })),
    ...timedTasks.filter((t) => t.time > now).map((t) => ({ title: t.title, at: t.time })),
  ].sort((a, b) => a.at - b.at)[0];

  const head =
    state.kind === "em"
      ? { title: state.anchor.title, sub: `${formatHHMM(state.anchor.start)}–${formatHHMM(state.anchor.end)} · faltam ${formatMinutes(state.anchor.end - now)}` }
      : { title: "Tempo livre", sub: focusLabel ? `Sugestão do plano: ${focusLabel}` : "Nenhum compromisso agora. Que tal algo curto da fila?" };
  const progress = state.kind === "em" ? Math.round(((now - state.anchor.start) / Math.max(state.anchor.end - state.anchor.start, 1)) * 100) : 0;

  return (
    <section aria-labelledby="agora" className="relative grid grid-cols-[minmax(0,1fr)] content-start gap-3 overflow-hidden rounded-3xl bg-oliva-profundo p-4 text-creme sm:p-5">
      <svg aria-hidden viewBox="0 0 200 200" className="pointer-events-none absolute -top-12 -right-12 size-40 opacity-90">
        <g fill="#FB78A5">
          <circle cx="100" cy="50" r="34" />
          <circle cx="148" cy="85" r="34" />
          <circle cx="130" cy="140" r="34" />
          <circle cx="70" cy="140" r="34" />
          <circle cx="52" cy="85" r="34" />
        </g>
        <circle cx="100" cy="100" r="28" fill="#FFC21A" />
      </svg>
      <div className="relative max-w-[78%]">
        <div className="text-xs font-bold tracking-wide text-broto uppercase">Agora</div>
        <h2 id="agora" className="text-2xl break-words text-creme">
          {head.title}
        </h2>
        <p className="text-sm text-[#E8EBC9]">{head.sub}</p>
      </div>
      <div className="relative h-2 overflow-hidden rounded-full bg-white/15" aria-hidden>
        <i className="block h-full rounded-full bg-broto" style={{ width: `${progress}%` }} />
      </div>
      <p className="relative flex items-center gap-1.5 text-sm">
        {next ? (
          <>
            <ArrowRight className="size-4" aria-hidden /> Depois: <b className="truncate">{next.title}</b> às {formatHHMM(next.at)}
          </>
        ) : (
          <>
            <Moon className="size-4" aria-hidden /> Nada marcado pelo resto do dia.
          </>
        )}
      </p>
      <Button asChild className="relative justify-self-start bg-creme text-oliva-profundo hover:bg-creme/90">
        <Link href={focusHref}>
          <Timer /> Começar foco
        </Link>
      </Button>
    </section>
  );
}
