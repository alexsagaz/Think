"use client";

import { useNowMinutes } from "@/lib/client/use-now";
import {
  DndContext,
  MouseSensor,
  useDraggable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type Modifier,
} from "@dnd-kit/core";
import { restrictToVerticalAxis } from "@dnd-kit/modifiers";
import { useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { moveBlockAction } from "@/app/(app)/actions";
import type { ConflictView } from "@/app/(app)/action-types";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { assignLanes } from "@/lib/calendar/layout";
import { formatShortDate, formatWeekdayList, KIND_LABEL, THEME_LABEL, WEEKDAY_RECURRING, WEEKDAY_SHORT } from "@/lib/labels";

/** Texto curto do plano do bloco na data. */
function planLabel(plan: BlockPlanView): string | null {
  if (plan.specStatus === "vago") return "vago";
  if (plan.focus) return plan.focus;
  const first = plan.children[0];
  if (first) return `${first.status === "concluido" ? "✓ " : "• "}${first.title}`;
  if (plan.checklist.length) return `${plan.checklist.filter((s) => s.done).length}/${plan.checklist.length} passos`;
  if (plan.instanceStatus && plan.instanceStatus !== "planejado") return plan.instanceStatus === "concluido" ? "✓ feito" : null;
  return null;
}
import { formatHHMM, snapMinutes } from "@/lib/scheduler/time";
import type { Weekday } from "@/lib/scheduler/types";
import { cn } from "@/lib/utils";
import { unallocateAction } from "@/app/(app)/day-actions";
import { BlockDayDialog } from "@/components/day/block-day-dialog";
import { OutcomeControl } from "@/components/day/outcome-control";
import type { BlockPlanView, ItemView } from "@/components/day/types";
import { BlockDialog } from "./block-dialog";
import { blockClasses, blockStyle, KIND_ICON } from "./block-style";
import { ConflictList } from "./conflict-list";
import type { AreaView, BlockView, DayColumnView, NewBlockDraft, ProfileView } from "./types";

const SNAP = 5;

interface PendingMove {
  key: string;
  block: BlockView;
  weekday: Weekday;
  start: number;
  end: number;
  /** "salvando": a janela fecha e o bloco fica no lugar novo enquanto o servidor confirma (decisão 53). */
  stage: "scope" | "conflict" | "salvando";
  scope: "perfil" | "dia";
  conflicts: ConflictView[];
}

export interface TimeGridProps {
  days: DayColumnView[];
  profiles: ProfileView[];
  areas: AreaView[];
  mode: "dia" | "semana";
  /** Minuto atual do dia (para a linha de "agora") ou `null`. */
  nowMinutes: number | null;
}

export function TimeGrid({ days, profiles, areas, mode, nowMinutes: initialNow }: TimeGridProps) {
  const liveNow = useNowMinutes(initialNow ?? 0);
  const nowMinutes = initialNow === null ? null : liveNow;
  const pxPerMin = mode === "dia" ? 1.6 : 1.3;
  const allBlocks = days.flatMap((d) => d.blocks);
  const rangeStart = Math.min(6 * 60, ...allBlocks.map((b) => Math.floor(b.start / 60) * 60));
  const rangeEnd = Math.max(23 * 60, ...allBlocks.map((b) => Math.ceil(b.end / 60) * 60));
  const height = (rangeEnd - rangeStart) * pxPerMin;
  const hours = Array.from({ length: (rangeEnd - rangeStart) / 60 + 1 }, (_, i) => rangeStart + i * 60);

  const [pending, setPending] = useState<PendingMove | null>(null);
  const [saving, startSaving] = useTransition();
  const [dialog, setDialog] = useState<{ block: BlockView | null; draft: NewBlockDraft | null } | null>(null);
  const [dayPlan, setDayPlan] = useState<BlockPlanView | null>(null);
  const [looseItem, setLooseItem] = useState<ItemView | null>(null);
  const justDragged = useRef(false);

  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 6 } }));
  const snapModifier: Modifier = useMemo(() => {
    const step = SNAP * pxPerMin;
    return ({ transform }) => ({ ...transform, y: Math.round(transform.y / step) * step });
  }, [pxPerMin]);

  const save = (move: PendingMove, scope: "perfil" | "dia", force: boolean) => {
    setPending({ ...move, stage: "salvando", scope });
    startSaving(async () => {
      const result = await moveBlockAction(
        { blockId: move.block.id, weekday: move.weekday, start: formatHHMM(move.start), end: formatHHMM(move.end), scope },
        force,
      );
      if (result.ok) {
        toast.success(result.message ?? "Bloco movido.");
        setPending(null);
      } else if (result.conflicts) {
        setPending({ ...move, stage: "conflict", scope, conflicts: result.conflicts });
      } else {
        toast.error(result.error);
        setPending(null);
      }
    });
  };

  const onDragEnd = (event: DragEndEvent) => {
    justDragged.current = true;
    setTimeout(() => (justDragged.current = false), 0);
    const data = event.active.data.current as { block: BlockView; weekday: Weekday } | undefined;
    if (!data) return;
    const delta = snapMinutes(event.delta.y / pxPerMin, SNAP);
    if (delta === 0) return;
    const duration = data.block.end - data.block.start;
    const start = Math.min(Math.max(data.block.start + delta, 0), 1440 - duration);
    const move: PendingMove = {
      key: String(event.active.id),
      block: data.block,
      weekday: data.weekday,
      start,
      end: start + duration,
      stage: "scope",
      scope: "perfil",
      conflicts: [],
    };
    if (data.block.appliesTo.length > 1) setPending(move);
    else {
      setPending(move);
      save(move, "perfil", false);
    }
  };

  const openBlock = (block: BlockView, plan: BlockPlanView | null) => {
    if (justDragged.current) return;
    if (plan && (block.acceptsTasks || block.isHabit)) setDayPlan(plan);
    else setDialog({ block, draft: null });
  };

  const openDraft = (day: DayColumnView, minutes: number) => {
    if (!day.profile) {
      toast.error("Este dia não tem perfil. Atribua um perfil em Rotinas.");
      return;
    }
    const start = Math.min(snapMinutes(minutes, 15), 1440 - 60);
    setDialog({ block: null, draft: { profileId: day.profile.id, weekdays: [day.weekday], start, end: start + 60 } });
  };

  const columnTemplate =
    mode === "dia" ? "grid-cols-[3rem_minmax(0,1fr)]" : "grid-cols-[3rem_repeat(7,minmax(7.25rem,1fr))]";

  return (
    <>
      <div className="overflow-x-auto rounded-lg border bg-card">
        <div className={cn("grid min-w-full", columnTemplate, mode === "semana" && "w-max sm:w-full")}>
          {/* Cabeçalho */}
          <div className="sticky top-0 z-20 border-b bg-card" />
          {days.map((day) => (
            <div
              key={day.date}
              className={cn("sticky top-0 z-20 border-b border-l bg-card px-2 py-1.5", day.isToday && "bg-secondary")}
            >
              <div className="flex items-baseline gap-1.5 text-sm">
                <span className="font-serif text-base font-medium">{WEEKDAY_SHORT[day.weekday]}</span>
                <span className="text-muted-foreground">{formatShortDate(day.date)}</span>
                {day.isToday && <span className="ml-auto text-xs italic text-muted-foreground">hoje</span>}
              </div>
              <div className="truncate text-xs text-muted-foreground">{day.profile?.name ?? "Sem perfil"}</div>
            </div>
          ))}

          {/* Régua de horas */}
          <div className="relative" style={{ height }}>
            {hours.map((h) => (
              <div
                key={h}
                className={cn(
                  "absolute right-1.5 text-[11px] tabular-nums text-muted-foreground",
                  h === rangeStart ? "translate-y-0.5" : "-translate-y-1/2",
                )}
                style={{ top: (h - rangeStart) * pxPerMin }}
              >
                {h < rangeEnd ? formatHHMM(h) : ""}
              </div>
            ))}
          </div>

          <DndContext id="grade-rotina" sensors={sensors} modifiers={[restrictToVerticalAxis, snapModifier]} onDragEnd={onDragEnd}>
            {days.map((day) => (
              <DayColumn
                key={day.date}
                day={day}
                height={height}
                hours={hours}
                rangeStart={rangeStart}
                pxPerMin={pxPerMin}
                nowMinutes={day.isToday ? nowMinutes : null}
                pending={pending}
                onOpenBlock={openBlock}
                onOpenLoose={setLooseItem}
                onEmptyClick={(m) => openDraft(day, m)}
                compact={mode === "semana"}
              />
            ))}
          </DndContext>
        </div>
      </div>

      {/* Escopo do movimento de um bloco compartilhado */}
      <Dialog open={pending?.stage === "scope" && pending.block.appliesTo.length > 1} onOpenChange={(o) => !o && setPending(null)}>
        {pending && (
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Mover “{pending.block.title}”</DialogTitle>
              <DialogDescription>
                Novo horário: {formatHHMM(pending.start)}–{formatHHMM(pending.end)}. Este bloco vale para{" "}
                {formatWeekdayList(pending.block.appliesTo)}.
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-2">
              <Button disabled={saving} onClick={() => save(pending, "perfil", false)}>
                Todos os dias do perfil ({formatWeekdayList(pending.block.appliesTo)})
              </Button>
              <Button variant="outline" disabled={saving} onClick={() => save(pending, "dia", false)}>
                Só {WEEKDAY_RECURRING[pending.weekday]}
              </Button>
              <p className="text-xs text-muted-foreground">
                “Só {WEEKDAY_RECURRING[pending.weekday]}” cria uma cópia do bloco para esse dia da semana. Mudanças em uma data
                específica chegam na Fase 2.
              </p>
            </div>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setPending(null)}>
                Cancelar
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>

      {/* Alerta de sobreposição */}
      <Dialog open={pending?.stage === "conflict"} onOpenChange={(o) => !o && setPending(null)}>
        {pending && (
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Sobreposição de horários</DialogTitle>
              <DialogDescription>
                Mover “{pending.block.title}” para {formatHHMM(pending.start)}–{formatHHMM(pending.end)} cria sobreposição.
              </DialogDescription>
            </DialogHeader>
            <ConflictList conflicts={pending.conflicts} />
            <DialogFooter>
              <Button variant="outline" onClick={() => setPending(null)}>
                Cancelar
              </Button>
              <Button disabled={saving} onClick={() => save(pending, pending.scope, true)}>
                Salvar mesmo assim
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>

      <BlockDayDialog
        open={dayPlan !== null}
        onOpenChange={(o) => !o && setDayPlan(null)}
        plan={dayPlan ? (days.find((d) => d.date === dayPlan.date)?.plan?.blocks.find((b) => b.block.id === dayPlan.block.id) ?? dayPlan) : null}
        onEditTemplate={() => {
          const block = dayPlan?.block ?? null;
          setDayPlan(null);
          setDialog({ block, draft: null });
        }}
      />

      <Dialog open={looseItem !== null} onOpenChange={(o) => !o && setLooseItem(null)}>
        {looseItem && (
          <DialogContent className="sm:max-w-sm">
            <DialogHeader>
              <DialogTitle>{looseItem.title}</DialogTitle>
              <DialogDescription>
                {formatShortDate(looseItem.date)} · {formatHHMM(looseItem.start)}–{formatHHMM(looseItem.end)} · encaixado fora dos blocos
              </DialogDescription>
            </DialogHeader>
            <OutcomeControl target={{ kind: "item", itemId: looseItem.id }} status={looseItem.status} />
            <DialogFooter>
              {looseItem.status === "planejado" && (
                <Button
                  variant="ghost"
                  onClick={async () => {
                    const r = await unallocateAction({ itemId: looseItem.id });
                    if (r.ok) toast.success(r.message ?? "Removido.");
                    else toast.error(r.error ?? "Não foi possível remover.");
                    setLooseItem(null);
                  }}
                >
                  Remover do dia
                </Button>
              )}
              <Button variant="outline" onClick={() => setLooseItem(null)}>Fechar</Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>

      <BlockDialog
        open={dialog !== null}
        onOpenChange={(o) => !o && setDialog(null)}
        profiles={profiles}
        areas={areas}
        block={dialog?.block ?? null}
        draft={dialog?.draft ?? null}
      />
    </>
  );
}

interface DayColumnProps {
  day: DayColumnView;
  height: number;
  hours: number[];
  rangeStart: number;
  pxPerMin: number;
  nowMinutes: number | null;
  pending: PendingMove | null;
  compact: boolean;
  onOpenBlock: (block: BlockView, plan: BlockPlanView | null) => void;
  onOpenLoose: (item: ItemView) => void;
  onEmptyClick: (minutes: number) => void;
}

function DayColumn({ day, height, hours, rangeStart, pxPerMin, nowMinutes, pending, compact, onOpenBlock, onOpenLoose, onEmptyClick }: DayColumnProps) {
  const positioned = day.blocks.map((block) => {
    const key = `${day.date}|${block.id}`;
    const moved = pending?.key === key ? { start: pending.start, end: pending.end } : null;
    return { block, key, start: moved?.start ?? block.start, end: moved?.end ?? block.end, moved: Boolean(moved) };
  });
  const loose = day.plan?.loose ?? [];
  const lanes = assignLanes([
    ...positioned.map((p) => ({ id: p.key, start: p.start, end: p.end })),
    ...loose.map((i) => ({ id: `solto:${i.id}`, start: i.start, end: i.end })),
  ]);

  return (
    <div
      className={cn("relative border-l", day.isToday && "bg-secondary/40")}
      style={{ height }}
      onClick={(e) => {
        if (e.target !== e.currentTarget) return;
        const y = e.clientY - e.currentTarget.getBoundingClientRect().top;
        onEmptyClick(rangeStart + y / pxPerMin);
      }}
      title="Clique num espaço vazio para criar um bloco"
    >
      {hours.map((h) => (
        <div
          key={h}
          className="pointer-events-none absolute inset-x-0 border-t border-border/70"
          style={{ top: (h - rangeStart) * pxPerMin }}
        />
      ))}

      {positioned.map(({ block, key, start, end, moved }) => {
        const lane = lanes.get(key) ?? { lane: 0, lanes: 1 };
        const plan = day.plan?.blocks.find((b) => b.block.id === block.id) ?? null;
        return (
          <DraggableBlock
            plan={plan}
            key={key}
            id={key}
            block={block}
            weekday={day.weekday}
            top={(start - rangeStart) * pxPerMin}
            height={Math.max((end - start) * pxPerMin, 14)}
            leftPct={(lane.lane / lane.lanes) * 100}
            widthPct={100 / lane.lanes}
            start={start}
            end={end}
            pxPerMin={pxPerMin}
            moved={moved}
            compact={compact}
            onOpen={() => onOpenBlock(block, plan)}
          />
        );
      })}

      {loose.map((i) => {
        const lane = lanes.get(`solto:${i.id}`) ?? { lane: 0, lanes: 1 };
        return (
          <button
            key={i.id}
            type="button"
            onClick={() => onOpenLoose(i)}
            className="absolute z-[5] overflow-hidden rounded-md border border-dashed border-rule border-l-[3px] border-l-tema-casa bg-card px-1.5 text-left text-[11px] leading-tight"
            style={{
              top: (i.start - rangeStart) * pxPerMin,
              height: Math.max((i.end - i.start) * pxPerMin, 14),
              left: `calc(${(lane.lane / lane.lanes) * 100}% + 2px)`,
              width: `calc(${100 / lane.lanes}% - 4px)`,
            }}
            aria-label={`${i.title}, ${formatHHMM(i.start)}–${formatHHMM(i.end)}, encaixado fora dos blocos`}
          >
            <span className="block truncate">{i.status === "concluido" ? "✓ " : ""}{i.title}</span>
          </button>
        );
      })}

      {nowMinutes !== null && nowMinutes >= rangeStart && (
        <div
          className="pointer-events-none absolute inset-x-0 z-10 border-t-2 border-ink/70"
          style={{ top: (nowMinutes - rangeStart) * pxPerMin }}
          aria-label={`Agora: ${formatHHMM(nowMinutes)}`}
        >
          <span className="absolute -left-1 -top-1.5 size-2.5 rounded-full bg-ink/70" />
        </div>
      )}
    </div>
  );
}

interface DraggableBlockProps {
  plan: BlockPlanView | null;
  id: string;
  block: BlockView;
  weekday: Weekday;
  top: number;
  height: number;
  leftPct: number;
  widthPct: number;
  start: number;
  end: number;
  pxPerMin: number;
  moved: boolean;
  compact: boolean;
  onOpen: () => void;
}

function DraggableBlock({ plan, id, block, weekday, top, height, leftPct, widthPct, start, end, pxPerMin, moved, compact, onOpen }: DraggableBlockProps) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id, data: { block, weekday } });
  const delta = transform ? snapMinutes(transform.y / pxPerMin, SNAP) : 0;
  const shownStart = start + delta;
  const shownEnd = end + delta;
  const Icon = KIND_ICON[block.kind];
  const duration = end - start;
  const range = `${formatHHMM(Math.max(0, shownStart))}–${formatHHMM(Math.min(1440, shownEnd))}`;

  return (
    <button
      ref={setNodeRef}
      type="button"
      {...listeners}
      {...attributes}
      onClick={onOpen}
      className={cn(
        "absolute flex flex-col items-stretch justify-start overflow-hidden rounded-md px-1.5 text-left text-[11px] leading-tight shadow-xs outline-none transition-shadow focus-visible:ring-2 focus-visible:ring-ring",
        blockClasses(block.kind, block.area?.color ?? null),
        isDragging && "z-30 shadow-lg ring-2 ring-primary/40",
        moved && !isDragging && "opacity-80 ring-2 ring-tema-casa",
        "cursor-grab active:cursor-grabbing",
      )}
      style={{
        ...blockStyle(block.kind, block.area?.color ?? null),
        top,
        height,
        left: `calc(${leftPct}% + 2px)`,
        width: `calc(${widthPct}% - 4px)`,
        transform: transform ? `translate3d(0, ${transform.y}px, 0)` : undefined,
      }}
      aria-label={`${block.title}, ${range}, ${KIND_LABEL[block.kind]}${block.area ? `, área ${block.area.name}` : ""}`}
    >
      <span className={cn("flex items-center gap-1", duration >= 25 ? "pt-1" : "py-0")}>
        <Icon className="size-3 shrink-0 opacity-70" aria-hidden />
        <span className="truncate font-medium">{block.title}</span>
      </span>
      {(duration >= 25 || isDragging) && (
        <span className="block truncate tabular-nums opacity-75">
          {range}
          {!compact && block.area ? ` · ${block.area.name}` : ""}
        </span>
      )}
      {plan && duration >= 40 && !isDragging && planLabel(plan) && (
        <span className={cn("block truncate", plan.specStatus === "vago" ? "italic text-muted-foreground italic" : "font-medium")}>{planLabel(plan)}</span>
      )}
      {plan && duration >= 60 && !isDragging &&
        plan.children.slice(plan.focus ? 0 : 1, 3).map((c) => (
          <span key={c.id} className="block truncate opacity-80">
            {c.status === "concluido" ? "✓ " : "• "}
            {c.title}
          </span>
        ))}
    </button>
  );
}
