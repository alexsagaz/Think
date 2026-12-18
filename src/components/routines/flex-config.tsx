"use client";

import { Pause, Pencil, Play, Plus, Trash2 } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import {
  deleteHabitAction,
  saveCapacitySettingsAction,
  saveHabitAction,
  saveRecurringAction,
  setHabitActiveAction,
  setRecurringActiveAction,
} from "@/app/(app)/today-actions";
import { AreaDot, AreaSelect } from "@/components/areas/area-ui";
import type { AreaView } from "@/components/calendar/types";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useOptimisticList } from "@/lib/client/use-optimistic-list";
import { formatMinutes, formatWeekdayList, WEEKDAY_SHORT } from "@/lib/labels";
import {
  CAPACITY_LABEL,
  CAPACITY_LEVELS,
  houseKindOf,
  type CapacityLevel,
  type CapacitySettings,
  type Habit,
  type HouseKind,
} from "@/lib/scheduler/flex";
import {
  WEEKDAYS,
  type RecurringActivity,
  type Weekday,
} from "@/lib/scheduler/types";
import { cn } from "@/lib/utils";

type Result = { ok: boolean; error?: string; message?: string };

/** Campo de horário opcional (decisão 78): vazio = sem horário. */
function TimeField({
  id,
  value,
  onChange,
  hint,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  hint: string;
}) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>Horário (opcional)</Label>
      <div className="flex items-center gap-2">
        <Input
          id={id}
          type="time"
          className="w-32"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        {value && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onChange("")}
          >
            Sem horário
          </Button>
        )}
      </div>
      <p className="text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}

function useSubmit() {
  const [pending, start] = useTransition();
  const submit = (action: () => Promise<Result>, after?: () => void) =>
    start(async () => {
      const r = await action();
      if (r.ok) {
        toast.success(r.message ?? "Salvo.");
        after?.();
      } else toast.error(r.error ?? "Não foi possível salvar.");
    });
  return { pending, submit };
}

// ---------- Capacidade ----------

export function CapacitySettingsForm({
  settings,
}: {
  settings: CapacitySettings;
}) {
  const [leve, setLeve] = useState(String(settings.leveMin));
  const [normal, setNormal] = useState(String(settings.normalMin));
  const [cheio, setCheio] = useState(String(settings.cheioMin));
  const [level, setLevel] = useState<CapacityLevel>(settings.defaultLevel);
  const { pending, submit } = useSubmit();
  const field = (
    id: string,
    label: string,
    value: string,
    set: (v: string) => void,
    bg: string,
  ) => (
    <div className={cn("grid gap-1.5 rounded-2xl p-3", bg)}>
      <Label htmlFor={id}>{label}</Label>
      <div className="flex items-center gap-2">
        <Input
          id={id}
          inputMode="numeric"
          className="w-24 bg-card"
          value={value}
          onChange={(e) => set(e.target.value.replace(/\D/g, "").slice(0, 3))}
        />
        <span className="text-sm">
          min · {value ? formatMinutes(Number(value)) : "—"}
        </span>
      </div>
    </div>
  );
  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        submit(() =>
          saveCapacitySettingsAction({
            leveMin: Number(leve),
            normalMin: Number(normal),
            cheioMin: Number(cheio),
            defaultLevel: level,
          }),
        );
      }}
    >
      <div className="grid gap-2 sm:grid-cols-3">
        {field("cap-leve", "Dia leve", leve, setLeve, "bg-broto/50")}
        {field("cap-normal", "Dia normal", normal, setNormal, "bg-amarelo/50")}
        {field("cap-cheio", "Dia cheio", cheio, setCheio, "bg-laranja/40")}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold">Padrão de cada dia:</span>
        <div
          className="flex rounded-full bg-soft p-1"
          role="radiogroup"
          aria-label="Capacidade padrão"
        >
          {CAPACITY_LEVELS.map((l) => (
            <button
              key={l}
              type="button"
              role="radio"
              aria-checked={level === l}
              onClick={() => setLevel(l)}
              className={cn(
                "rounded-full px-3 py-1 text-sm font-semibold",
                level === l ? "bg-card shadow-sm" : "text-muted-foreground",
              )}
            >
              {CAPACITY_LABEL[l]}
            </button>
          ))}
        </div>
        <Button type="submit" className="ml-auto" disabled={pending}>
          Salvar capacidade
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Capacidade é quanto do tempo livre você quer usar com tarefas, não o
        total de horas livres. Folga é zero. No Hoje você troca o nível de cada
        dia.
      </p>
    </form>
  );
}

// ---------- Hábitos ----------

function HabitDialog({
  habit,
  areas,
  open,
  onOpenChange,
}: {
  habit: Habit | null;
  areas: AreaView[];
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const [title, setTitle] = useState(habit?.title ?? "");
  const [target, setTarget] = useState(habit?.targetPerWeek ?? 3);
  const [areaId, setAreaId] = useState<string | null>(habit?.areaId ?? null);
  const [time, setTime] = useState(habit?.preferredTime ?? "");
  const { pending, submit } = useSubmit();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{habit ? "Editar hábito" : "Novo hábito"}</DialogTitle>
        </DialogHeader>
        <form
          id="habito"
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            submit(
              () =>
                saveHabitAction({
                  id: habit?.id,
                  title,
                  targetPerWeek: target,
                  areaId,
                  preferredTime: time || null,
                }),
              () => onOpenChange(false),
            );
          }}
        >
          <div className="grid gap-1.5">
            <Label htmlFor="hab-title">Nome</Label>
            <Input
              id="hab-title"
              value={title}
              maxLength={80}
              onChange={(e) => setTitle(e.target.value)}
              required
              autoFocus
            />
          </div>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium">Meta por semana</span>
            <div
              className="flex gap-1"
              role="radiogroup"
              aria-label="Vezes por semana"
            >
              {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                <button
                  key={n}
                  type="button"
                  role="radio"
                  aria-checked={target === n}
                  onClick={() => setTarget(n)}
                  className={cn(
                    "grid h-9 flex-1 place-items-center rounded-xl text-sm font-bold",
                    target === n ? "bg-chiclete" : "bg-soft",
                  )}
                >
                  {n}×
                </button>
              ))}
            </div>
          </div>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium">Área</span>
            <AreaSelect areas={areas} value={areaId} onChange={setAreaId} />
          </div>
          <TimeField
            id="hab-time"
            value={time}
            onChange={setTime}
            hint="Aparece na Linha do dia e no Agora da Visão geral."
          />
        </form>
        <DialogFooter>
          <Button
            type="submit"
            form="habito"
            disabled={pending || !title.trim()}
          >
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function HabitsManager({
  habits: server,
  areas,
}: {
  habits: Habit[];
  areas: AreaView[];
}) {
  const { items, isPending, mutate } = useOptimisticList(server);
  const [editing, setEditing] = useState<{
    habit: Habit | null;
    key: number;
  } | null>(null);
  const areaOf = (id: string | null) => areas.find((a) => a.id === id) ?? null;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
      <ul className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
        {items.map((h) => (
          <li
            key={h.id}
            className={cn(
              "flex items-center gap-2 rounded-2xl bg-card px-3 py-2 ring-1 ring-rule",
              !h.active && "opacity-60",
              isPending(h.id) && "animate-pulse",
            )}
          >
            <AreaDot area={areaOf(h.areaId)} />
            <span className="min-w-0 flex-1 truncate font-semibold">
              {h.title}
            </span>
            <span className="shrink-0 text-sm tabular-nums">
              {h.targetPerWeek}× por semana
              {h.preferredTime ? ` · ${h.preferredTime}` : ""}
            </span>
            {!h.active && <span className="shrink-0 text-xs">pausado</span>}
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={`Editar ${h.title}`}
              onClick={() => setEditing({ habit: h, key: Date.now() })}
            >
              <Pencil />
            </Button>
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={h.active ? `Pausar ${h.title}` : `Ativar ${h.title}`}
              onClick={() =>
                mutate(
                  { id: h.id, change: { active: !h.active } },
                  () => setHabitActiveAction({ id: h.id, active: !h.active }),
                  "",
                )
              }
            >
              {h.active ? <Pause /> : <Play />}
            </Button>
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={`Excluir ${h.title}`}
              onClick={() => {
                if (
                  window.confirm(
                    `Excluir "${h.title}" e as marcações dele? Para guardar o histórico, prefira pausar.`,
                  )
                )
                  mutate(
                    { id: h.id, remove: true },
                    () => deleteHabitAction({ id: h.id }),
                    "",
                  );
              }}
            >
              <Trash2 />
            </Button>
          </li>
        ))}
        {items.length === 0 && (
          <li className="rounded-2xl bg-soft px-3 py-4 text-center text-sm text-muted-foreground">
            Nenhum hábito.
          </li>
        )}
      </ul>
      <div>
        <Button
          variant="outline"
          onClick={() => setEditing({ habit: null, key: Date.now() })}
        >
          <Plus /> Novo hábito
        </Button>
      </div>
      {editing && (
        <HabitDialog
          key={editing.key}
          habit={editing.habit}
          areas={areas}
          open
          onOpenChange={(v) => !v && setEditing(null)}
        />
      )}
    </div>
  );
}

// ---------- Casa ----------

function HouseDialog({
  activity,
  areas,
  defaultAreaId,
  initialKind,
  onClose,
}: {
  initialKind: HouseKind;
  activity: RecurringActivity | null;
  areas: AreaView[];
  defaultAreaId: string | null;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(activity?.title ?? "");
  const [days, setDays] = useState<Weekday[]>(activity?.weekdays ?? []);
  const [duration, setDuration] = useState(String(activity?.durationMin ?? 15));
  const [areaId, setAreaId] = useState<string | null>(
    activity?.areaId ?? defaultAreaId,
  );
  const [kind, setKind] = useState<HouseKind>(
    activity ? houseKindOf(activity) : initialKind,
  );
  const [time, setTime] = useState(activity?.preferredTime ?? "");
  const { pending, submit } = useSubmit();
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {activity
              ? kind === "cuidado"
                ? "Editar cuidado"
                : "Editar tarefa de casa"
              : kind === "cuidado"
                ? "Novo cuidado"
                : "Nova tarefa de casa"}
          </DialogTitle>
        </DialogHeader>
        <form
          id="casa-form"
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            submit(
              () =>
                saveRecurringAction({
                  id: activity?.id,
                  title,
                  weekdays: days,
                  durationMin: Number(duration),
                  areaId,
                  kind,
                  preferredTime: time || null,
                }),
              onClose,
            );
          }}
        >
          <div
            className="flex gap-1 rounded-full bg-soft p-1 text-sm"
            role="radiogroup"
            aria-label="Tipo"
          >
            {(
              [
                ["casa", "Casa"],
                ["cuidado", "Cuidado"],
              ] as const
            ).map(([v, label]) => (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={kind === v}
                onClick={() => setKind(v)}
                className={cn(
                  "flex-1 rounded-full px-3 py-1.5 font-semibold",
                  kind === v ? "bg-card shadow-sm" : "text-muted-foreground",
                )}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="casa-title">
              {kind === "cuidado" ? "Cuidado" : "Tarefa"}
            </Label>
            <Input
              id="casa-title"
              value={title}
              maxLength={120}
              onChange={(e) => setTitle(e.target.value)}
              required
              autoFocus
            />
          </div>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium">Dias em que vence</span>
            <div className="flex gap-1">
              {WEEKDAYS.map((d) => {
                const on = days.includes(d);
                return (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={on}
                    onClick={() =>
                      setDays(on ? days.filter((x) => x !== d) : [...days, d])
                    }
                    className={cn(
                      "grid h-9 flex-1 place-items-center rounded-xl text-xs font-bold",
                      on ? "bg-broto" : "bg-soft",
                    )}
                  >
                    {WEEKDAY_SHORT[d]}
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-muted-foreground">
              Sem dia marcado, ela não aparece no Hoje.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="grid gap-1.5">
              <Label htmlFor="casa-dur">Duração (min)</Label>
              <Input
                id="casa-dur"
                inputMode="numeric"
                value={duration}
                onChange={(e) =>
                  setDuration(e.target.value.replace(/\D/g, "").slice(0, 3))
                }
              />
            </div>
            <div className="grid gap-1.5">
              <span className="text-sm font-medium">Área</span>
              <AreaSelect areas={areas} value={areaId} onChange={setAreaId} />
            </div>
          </div>
          <TimeField
            id="casa-time"
            value={time}
            onChange={setTime}
            hint="Horário de costume. No Hoje dá para trocar só naquele dia."
          />
        </form>
        <DialogFooter>
          <Button
            type="submit"
            form="casa-form"
            disabled={pending || !title.trim() || !duration}
          >
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function HouseManager({
  activities: server,
  areas,
  defaultAreaId,
}: {
  activities: RecurringActivity[];
  areas: AreaView[];
  defaultAreaId: string | null;
}) {
  const { items, isPending, mutate } = useOptimisticList(server);
  const [editing, setEditing] = useState<{
    activity: RecurringActivity | null;
    kind: HouseKind;
    key: number;
  } | null>(null);
  const weekly = items
    .filter((a) => a.active)
    .reduce((s, a) => s + a.durationMin * a.weekdays.length, 0);
  const groups: [HouseKind, string][] = [
    ["casa", "Casa"],
    ["cuidado", "Cuidados"],
  ];
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      {groups.map(([kind, label]) => {
        const list = items.filter((a) => houseKindOf(a) === kind);
        return (
          <div key={kind} className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
            <h3 className="text-sm font-bold">{label}</h3>
            <ul className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
              {list.map((a) => (
                <li
                  key={a.id}
                  className={cn(
                    "flex items-center gap-2 rounded-2xl bg-card px-3 py-2 ring-1 ring-rule",
                    !a.active && "opacity-60",
                    isPending(a.id) && "animate-pulse",
                  )}
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold">{a.title}</div>
                    <div className="text-xs text-muted-foreground">
                      {a.weekdays.length
                        ? formatWeekdayList(a.weekdays)
                        : "sem dia"}{" "}
                      · {formatMinutes(a.durationMin)}
                      {a.preferredTime && ` · às ${a.preferredTime}`}
                      {!a.active && " · pausada"}
                    </div>
                  </div>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label={`Editar ${a.title}`}
                    onClick={() =>
                      setEditing({ activity: a, kind, key: Date.now() })
                    }
                  >
                    <Pencil />
                  </Button>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label={
                      a.active ? `Pausar ${a.title}` : `Ativar ${a.title}`
                    }
                    onClick={() =>
                      mutate(
                        { id: a.id, change: { active: !a.active } },
                        () =>
                          setRecurringActiveAction({
                            id: a.id,
                            active: !a.active,
                          }),
                        "",
                      )
                    }
                  >
                    {a.active ? <Pause /> : <Play />}
                  </Button>
                </li>
              ))}
              {list.length === 0 && (
                <li className="rounded-2xl bg-soft px-3 py-3 text-center text-sm text-muted-foreground">
                  {kind === "cuidado"
                    ? "Nenhum cuidado. Ex.: banho, skincare, remédio."
                    : "Nenhuma tarefa de casa."}
                </li>
              )}
            </ul>
            <div>
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  setEditing({ activity: null, kind, key: Date.now() })
                }
              >
                <Plus />{" "}
                {kind === "cuidado" ? "Novo cuidado" : "Nova tarefa de casa"}
              </Button>
            </div>
          </div>
        );
      })}
      <span className="text-xs text-muted-foreground">
        Somam {formatMinutes(weekly)} por semana.
      </span>
      {editing && (
        <HouseDialog
          key={editing.key}
          activity={editing.activity}
          initialKind={editing.kind}
          areas={areas}
          defaultAreaId={defaultAreaId}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}
