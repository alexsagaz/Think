"use client";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useNowMinutes } from "@/lib/client/use-now";
import { KIND_LABEL } from "@/lib/labels";
import { currentAndNext, type ProjectedBlock, type ProjectedDay } from "@/lib/scheduler/projection";
import { formatHHMM } from "@/lib/scheduler/time";

function range(item: ProjectedBlock) {
  return `${formatHHMM(item.block.start)}–${formatHHMM(item.block.end)}`;
}

/** Hora atual, atualizada no navegador. */
export function NowClock({ initial }: { initial: number }) {
  return <>{formatHHMM(useNowMinutes(initial))}</>;
}

/** "Agora" e "Próximo", recalculados no navegador a cada 30 s (decisão 53). */
export function NowCards({ day, initialNow }: { day: ProjectedDay; initialNow: number }) {
  const now = useNowMinutes(initialNow);
  const { current, next } = currentAndNext(day, now);
  return (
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
  );
}
