"use client";

import { Plus, X } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { triageAction } from "@/app/(app)/capture-actions";
import { AreaSelect } from "@/components/areas/area-ui";
import type { AreaView } from "@/components/calendar/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TRIAGE_LABEL, TRIAGE_TYPES, type TriageKind } from "@/lib/capture/triage";
import type { InboxItem } from "@/lib/db/capture";
import type { Project } from "@/lib/db/schemas";
import { ENERGY_LABEL, formatShortDate } from "@/lib/labels";
import { ENERGY_LEVELS } from "@/lib/scheduler/types";

const HINT: Record<TriageKind, string> = {
  tarefa: "Algo concreto para fazer.",
  projeto: "Algo maior, com várias etapas e um fim.",
  ideia: "Algo para guardar e pensar depois.",
  nota: "Texto para consultar depois (vai para Notas).",
  lembrete: "Algo para lembrar numa data.",
  compra: "Vai para a lista de compras.",
  arquivar: "Guardar só como registro, sem ação.",
  descartar: "Não precisa ficar guardado.",
};

function Fields({ kind, item, areas, projects, onDone }: { kind: TriageKind; item: InboxItem; areas: AreaView[]; projects: Project[]; onDone: () => void }) {
  const [title, setTitle] = useState(item.text.slice(0, kind === "projeto" ? 80 : 200));
  const [areaId, setAreaId] = useState<string | null>(null);
  const [projectId, setProjectId] = useState<string>("none");
  const [minutes, setMinutes] = useState("");
  const [energy, setEnergy] = useState("none");
  const [deadline, setDeadline] = useState("");
  const [remindOn, setRemindOn] = useState("");
  const [remindAt, setRemindAt] = useState("");
  const [goal, setGoal] = useState("");
  const [steps, setSteps] = useState<string[]>([""]);
  const [pending, start] = useTransition();

  const submit = () =>
    start(async () => {
      const base = { itemId: item.id };
      const input =
        kind === "descartar" || kind === "arquivar"
          ? { ...base, type: kind }
          : kind === "compra"
            ? { ...base, type: kind, title }
            : kind === "ideia" || kind === "nota"
              ? { ...base, type: kind, title, areaId }
              : kind === "lembrete"
                ? { ...base, type: kind, title, remindOn, remindAt: remindAt || null }
                : kind === "tarefa"
                  ? {
                      ...base,
                      type: kind,
                      title,
                      areaId,
                      projectId: projectId === "none" ? null : projectId,
                      estimatedMin: minutes ? Number(minutes) : null,
                      energyLevel: energy === "none" ? null : Number(energy),
                      deadline: deadline || null,
                    }
                  : { ...base, type: kind, title, areaId, goal, steps: steps.map((s) => s.trim()).filter(Boolean) };
      const r = await triageAction(input as Parameters<typeof triageAction>[0]);
      if (r.ok) {
        toast.success(r.message ?? "Feito.");
        onDone();
      } else toast.error(r.error ?? "Não foi possível concluir.");
    });

  if (kind === "descartar" || kind === "arquivar") {
    return (
      <div className="flex gap-2">
        <Button onClick={submit} disabled={pending} variant={kind === "descartar" ? "destructive" : "default"}>
          {kind === "descartar" ? "Descartar" : "Arquivar"}
        </Button>
      </div>
    );
  }

  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div className="grid gap-1.5">
        <Label htmlFor="tri-titulo">{kind === "projeto" ? "Nome do projeto" : "Título"}</Label>
        <Input id="tri-titulo" value={title} maxLength={kind === "projeto" ? 80 : 200} onChange={(e) => setTitle(e.target.value)} />
      </div>
      {(kind === "tarefa" || kind === "ideia" || kind === "nota" || kind === "projeto") && (
        <div className="grid gap-1.5">
          <Label>Qual área?</Label>
          <AreaSelect areas={areas} value={areaId} onChange={setAreaId} />
        </div>
      )}
      {kind === "tarefa" && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label htmlFor="tri-min">Quanto tempo? (min)</Label>
            <Input id="tri-min" type="number" min={5} max={1440} step={5} value={minutes} onChange={(e) => setMinutes(e.target.value)} />
          </div>
          <div className="grid gap-1.5">
            <Label>Quanta energia pede?</Label>
            <Select value={energy} onValueChange={setEnergy}>
              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Não sei ainda</SelectItem>
                {ENERGY_LEVELS.map((e) => <SelectItem key={e} value={String(e)}>{e} — {ENERGY_LABEL[e]}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="tri-prazo">Tem prazo?</Label>
            <Input id="tri-prazo" type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
          </div>
          <div className="grid gap-1.5">
            <Label>Faz parte de um projeto?</Label>
            <Select value={projectId} onValueChange={setProjectId}>
              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Não</SelectItem>
                {projects.filter((p) => p.status !== "concluido").map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        </div>
      )}
      {kind === "lembrete" && (
        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="tri-dia">Quando?</Label>
            <Input id="tri-dia" type="date" required value={remindOn} onChange={(e) => setRemindOn(e.target.value)} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="tri-hora">Hora (opcional)</Label>
            <Input id="tri-hora" type="time" step={300} value={remindAt} onChange={(e) => setRemindAt(e.target.value)} />
          </div>
        </div>
      )}
      {kind === "projeto" && (
        <>
          <div className="grid gap-1.5">
            <Label htmlFor="tri-obj">Qual o objetivo?</Label>
            <Input id="tri-obj" maxLength={500} value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="Como vou saber que terminou?" />
          </div>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium">Primeiros passos</span>
            {steps.map((s, i) => (
              <div key={i} className="flex gap-2">
                <Input aria-label={`Passo ${i + 1}`} maxLength={200} value={s} onChange={(e) => setSteps(steps.map((x, j) => (j === i ? e.target.value : x)))} />
                {steps.length > 1 && (
                  <Button type="button" size="icon-sm" variant="ghost" aria-label="Remover passo" onClick={() => setSteps(steps.filter((_, j) => j !== i))}>
                    <X />
                  </Button>
                )}
              </div>
            ))}
            {steps.length < 10 && (
              <Button type="button" variant="ghost" size="sm" className="justify-self-start" onClick={() => setSteps([...steps, ""])}>
                <Plus /> Passo
              </Button>
            )}
          </div>
        </>
      )}
      <div>
        <Button type="submit" disabled={pending || (kind === "lembrete" && !remindOn)}>
          Guardar como {TRIAGE_LABEL[kind].toLowerCase()}
        </Button>
      </div>
    </form>
  );
}

export function Triage({ items, areas, projects }: { items: InboxItem[]; areas: AreaView[]; projects: Project[] }) {
  const [kind, setKind] = useState<TriageKind | null>(null);
  const current = items[0];

  if (!current) {
    return (
      <div className="rounded-lg border bg-card px-4 py-10 text-center">
        <p className="font-serif text-xl">Caixa de entrada vazia.</p>
        <p className="mt-1 text-sm text-muted-foreground">Tudo o que você capturar como “entrada livre” aparece aqui para triar.</p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <article className="rounded-lg border bg-card p-4 sm:p-6">
        <p className="text-xs text-muted-foreground">
          {items.length} {items.length === 1 ? "item" : "itens"} para triar · capturado em {formatShortDate(current.createdAt.slice(0, 10))}
        </p>
        <p className="mt-2 font-serif text-2xl leading-snug break-words">{current.text}</p>
        <div className="mt-5 grid gap-2">
          <h2 className="text-lg">O que é isto?</h2>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {TRIAGE_TYPES.map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={kind === t}
                onClick={() => setKind(t)}
                className={`rounded-md border px-3 py-2 text-left text-sm transition-colors ${kind === t ? "border-ink bg-secondary" : "bg-background hover:bg-secondary"}`}
              >
                <span className="block font-medium">{TRIAGE_LABEL[t]}</span>
                <span className="block text-xs text-muted-foreground">{HINT[t]}</span>
              </button>
            ))}
          </div>
        </div>
        {kind && (
          <div className="mt-5 border-t border-dotted pt-4">
            <Fields key={`${current.id}-${kind}`} kind={kind} item={current} areas={areas} projects={projects} onDone={() => setKind(null)} />
          </div>
        )}
      </article>
      {items.length > 1 && (
        <section aria-label="Próximos" className="text-sm text-muted-foreground">
          <h2 className="mb-1 text-base">Depois</h2>
          <ul className="grid gap-1">
            {items.slice(1, 6).map((i) => (
              <li key={i.id} className="truncate rule-dotted pb-1">{i.text}</li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
