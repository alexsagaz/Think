"use client";

import { CalendarPlus, Trash2 } from "lucide-react";
import { startTransition, useOptimistic, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  addAppointmentAction,
  deleteAppointmentAction,
} from "@/app/(app)/today-actions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useNowMinutes } from "@/lib/client/use-now";
import { formatMinutes } from "@/lib/labels";
import { nowState, type Anchor } from "@/lib/scheduler/flex";
import { formatHHMM } from "@/lib/scheduler/time";
import { cn } from "@/lib/utils";

export interface AnchorView extends Anchor {
  /** Compromisso pode ser excluído; o trabalho se ajusta em Rotinas. */
  deletable: boolean;
  notes: string | null;
}

/** Agora + âncoras do dia (trabalho e compromissos). O relógio roda no navegador. */
export function AnchorsCard({
  anchors,
  initialNow,
  today,
}: {
  anchors: AnchorView[];
  initialNow: number;
  today: string;
}) {
  const now = useNowMinutes(initialNow);
  const [shown, remove] = useOptimistic(
    anchors,
    (list: AnchorView[], id: string) => list.filter((a) => a.id !== id),
  );
  const [adding, setAdding] = useState(false);
  const state = nowState(shown, now);

  const headline =
    state.kind === "em"
      ? {
          label: "Agora",
          title: state.anchor.title,
          sub: `até ${formatHHMM(state.anchor.end)} · faltam ${formatMinutes(state.anchor.end - now)}`,
        }
      : state.kind === "proximo"
        ? {
            label: "Tempo livre",
            title: `Próximo: ${state.anchor.title}`,
            sub: `às ${formatHHMM(state.anchor.start)} · em ${formatMinutes(state.inMin)}`,
          }
        : {
            label: "Tempo livre",
            title: "Sem compromissos pela frente",
            sub: "O resto do dia é seu. Use o plano abaixo como guia, não como régua.",
          };

  return (
    <section
      aria-labelledby="agora"
      className="relative grid grid-cols-[minmax(0,1fr)] gap-3 overflow-hidden rounded-3xl bg-oliva-profundo p-4 text-creme sm:p-5"
    >
      <svg
        aria-hidden
        viewBox="0 0 200 200"
        className="pointer-events-none absolute -top-10 -right-10 size-44 opacity-90"
      >
        <g fill="#FB78A5">
          <circle cx="100" cy="50" r="34" />
          <circle cx="148" cy="85" r="34" />
          <circle cx="130" cy="140" r="34" />
          <circle cx="70" cy="140" r="34" />
          <circle cx="52" cy="85" r="34" />
        </g>
        <circle cx="100" cy="100" r="28" fill="#FFC21A" />
      </svg>
      <div className="relative max-w-[75%]">
        <div className="text-xs font-bold tracking-wide text-broto uppercase">
          {headline.label}
        </div>
        <h2 id="agora" className="text-2xl text-creme">
          {headline.title}
        </h2>
        <p className="text-sm text-[#E8EBC9]">{headline.sub}</p>
      </div>
      <ul className="relative grid gap-1">
        {shown.map((a) => {
          const past = a.end <= now;
          return (
            <li
              key={a.id}
              className={cn(
                "flex items-center gap-3 rounded-2xl bg-white/10 px-3 py-2",
                past && "opacity-60",
              )}
            >
              <span className="w-24 shrink-0 text-sm font-bold tabular-nums">
                {formatHHMM(a.start)}–{formatHHMM(a.end)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">
                  {a.title}
                </span>
                {a.notes && (
                  <span className="block truncate text-xs text-[#E8EBC9]">
                    {a.notes}
                  </span>
                )}
              </span>
              {a.deletable && (
                <button
                  type="button"
                  className="rounded-full p-1 hover:bg-white/15"
                  aria-label={`Excluir compromisso ${a.title}`}
                  onClick={() =>
                    startTransition(async () => {
                      remove(a.id);
                      const r = await deleteAppointmentAction({ id: a.id });
                      if (!r.ok)
                        toast.error(r.error ?? "Não foi possível excluir.");
                    })
                  }
                >
                  <Trash2 className="size-4" aria-hidden />
                </button>
              )}
            </li>
          );
        })}
        {shown.length === 0 && (
          <li className="text-sm text-[#E8EBC9]">
            Sem trabalho nem compromissos hoje.
          </li>
        )}
      </ul>
      <div className="relative">
        <Button size="sm" variant="secondary" onClick={() => setAdding(true)}>
          <CalendarPlus /> Compromisso
        </Button>
      </div>
      <AppointmentDialog
        open={adding}
        onOpenChange={setAdding}
        defaultDate={today}
      />
    </section>
  );
}

export function AppointmentDialog({
  open,
  onOpenChange,
  defaultDate,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  defaultDate: string;
}) {
  const [pending, start] = useTransition();
  const [title, setTitle] = useState("");
  const [date, setDate] = useState(defaultDate);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [notes, setNotes] = useState("");
  const submit = () =>
    start(async () => {
      const r = await addAppointmentAction({
        title,
        date,
        start: from,
        end: to,
        notes: notes || null,
      });
      if (!r.ok) {
        toast.error(r.error ?? "Não foi possível salvar.");
        return;
      }
      toast.success(r.message ?? "Compromisso salvo.");
      setTitle("");
      setFrom("");
      setTo("");
      setNotes("");
      onOpenChange(false);
    });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Novo compromisso</DialogTitle>
          <DialogDescription>
            Consulta, aula, encontro: algo com dia e hora marcados. Aparece no
            Hoje e na Agenda.
          </DialogDescription>
        </DialogHeader>
        <form
          id="compromisso"
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <div className="grid gap-1.5">
            <Label htmlFor="ap-title">O quê</Label>
            <Input
              id="ap-title"
              value={title}
              maxLength={200}
              onChange={(e) => setTitle(e.target.value)}
              required
              autoFocus
            />
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <div className="col-span-2 grid gap-1.5 sm:col-span-1">
              <Label htmlFor="ap-date">Dia</Label>
              <Input
                id="ap-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="ap-from">Início</Label>
              <Input
                id="ap-from"
                type="time"
                step={300}
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                required
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="ap-to">Fim</Label>
              <Input
                id="ap-to"
                type="time"
                step={300}
                value={to}
                onChange={(e) => setTo(e.target.value)}
                required
              />
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="ap-notes">Notas (opcional)</Label>
            <Textarea
              id="ap-notes"
              rows={2}
              value={notes}
              maxLength={1000}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
        </form>
        <DialogFooter>
          <Button
            type="submit"
            form="compromisso"
            disabled={pending || !title.trim() || !from || !to}
          >
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
