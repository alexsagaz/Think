"use client";

import { CircleHelp, Loader2, Sparkles } from "lucide-react";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { organizeCaptureAction, saveCapturedAction, type SavedCaptureItem } from "@/app/(app)/ai-actions";
import { DictateButton } from "@/components/app/dictate-button";
import type { AreaView } from "@/components/calendar/types";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { CAPTURE_KIND_LABEL, CAPTURE_KINDS, requiredMissing, type CaptureItem, type CaptureKind, type QuestionField } from "@/lib/ai/capture";
import type { Project } from "@/lib/db/schemas";
import { appendDictation } from "@/lib/voice/dictation";
import { cn } from "@/lib/utils";

interface Row extends CaptureItem {
  key: number;
  include: boolean;
}

const SELECT = "h-9 w-full rounded-md border bg-card px-2 text-sm";

function Question({ text }: { text?: string }) {
  if (!text) return null;
  return (
    <span className="flex items-center gap-1 text-xs font-semibold text-framboesa">
      <CircleHelp className="size-3.5 shrink-0" aria-hidden /> {text}
    </span>
  );
}

/** Campo com a pergunta da IA em cima; a resposta é o próprio campo. */
function Field({ label, question, children, className }: { label: string; question?: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={cn("grid content-start gap-1 text-xs text-muted-foreground", question && "rounded-xl bg-algodao/30 p-1.5", className)}>
      <Question text={question} />
      <span>{label}</span>
      {children}
    </label>
  );
}

/**
 * Organizar com IA (decisão 82): a IA separa o texto em itens e pergunta o que
 * falta; a usuária responde nos campos, revisa e salva. Nada é salvo sem ela.
 */
export function AiCaptureDialog({
  open,
  onOpenChange,
  initialText,
  areas,
  projects,
  initialItems = null,
}: {
  /** Itens já organizados (abre direto na revisão). */
  initialItems?: CaptureItem[] | null;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  initialText: string;
  areas: AreaView[];
  projects: Project[];
}) {
  const [text, setText] = useState(initialText);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [thinking, startThinking] = useTransition();
  const [saving, startSaving] = useTransition();

  useEffect(() => {
    if (open) {
      setText(initialText);
      setRows(initialItems ? initialItems.map((it, i) => ({ ...it, key: i, include: true })) : null);
    }
  }, [open, initialText, initialItems]);

  const activeProjects = projects.filter((p) => !p.archived && p.status === "ativo");

  const organize = () =>
    startThinking(async () => {
      const r = await organizeCaptureAction({ text });
      if (!r.ok) return void toast.error(r.error);
      if (r.data.length === 0) return void toast.info("Não encontrei nada para organizar nesse texto.");
      setRows(r.data.map((it, i) => ({ ...it, key: i, include: true })));
    });

  const update = (key: number, patch: Partial<Row>) =>
    setRows((rs) =>
      rs?.map((r) => {
        if (r.key !== key) return r;
        const next = { ...r, ...patch };
        // Respondeu: a pergunta daquele campo sai.
        const questions = { ...next.questions };
        for (const f of Object.keys(patch) as QuestionField[]) if (f in questions && next[f as keyof Row] != null && next[f as keyof Row] !== "") delete questions[f];
        return { ...next, questions };
      }) ?? null,
    );

  const chosen = rows?.filter((r) => r.include) ?? [];
  const blocked = chosen.filter((r) => !r.title.trim() || requiredMissing(r).length > 0);

  const save = () =>
    startSaving(async () => {
      const items: SavedCaptureItem[] = chosen.map((r) => ({
        kind: r.kind,
        title: r.title,
        date: r.date || null,
        start: r.start || null,
        end: r.end || null,
        estimatedMin: r.estimatedMin,
        areaId: r.areaId,
        projectId: r.kind === "tarefa" ? r.projectId : null,
        notes: r.notes,
      }));
      const res = await saveCapturedAction({ items });
      if (res.ok) {
        toast.success(res.message ?? "Salvo.");
        onOpenChange(false);
      } else toast.error(res.error ?? "Não foi possível salvar.");
    });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="size-5" aria-hidden /> Organizar com IA
          </DialogTitle>
          <DialogDescription>Fale ou escreva tudo de uma vez. A IA separa em itens e pergunta o que faltar. Você revisa antes de salvar.</DialogDescription>
        </DialogHeader>

        <div className="relative">
          <Textarea
            rows={rows ? 2 : 4}
            value={text}
            maxLength={4000}
            onChange={(e) => setText(e.target.value)}
            placeholder="Ex.: amanhã dentista às 15h, comprar leite e linha, cortar os papéis do clube de cartas, lembrar de pagar a luz dia 10"
            aria-label="Texto para organizar"
            className="pr-11"
          />
          <DictateButton className="absolute top-2 right-1.5 rounded-full" onText={(t) => setText((cur) => appendDictation(cur, t, 4000))} />
        </div>
        <Button type="button" variant={rows ? "outline" : "default"} className="justify-self-start" disabled={thinking || text.trim().length < 3} onClick={organize}>
          {thinking ? <Loader2 className="animate-spin" /> : <Sparkles />} {rows ? "Organizar de novo" : "Organizar"}
        </Button>

        {rows && (
          <ul className="grid gap-2">
            {rows.map((r) => (
              <li key={r.key} className={cn("grid gap-2 rounded-2xl bg-card p-3 ring-1 ring-rule", !r.include && "opacity-50")}>
                <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
                  <Checkbox checked={r.include} onCheckedChange={(c) => update(r.key, { include: c === true })} aria-label={`Incluir ${r.title}`} />
                  <select className={cn(SELECT, "w-32 shrink-0")} value={r.kind} onChange={(e) => update(r.key, { kind: e.target.value as CaptureKind })} aria-label="Tipo">
                    {CAPTURE_KINDS.map((k) => (
                      <option key={k} value={k}>
                        {CAPTURE_KIND_LABEL[k]}
                      </option>
                    ))}
                  </select>
                  <Input value={r.title} maxLength={200} onChange={(e) => update(r.key, { title: e.target.value })} aria-label="Título" className="min-w-0 basis-full sm:basis-auto" />
                </div>
                {r.include && r.kind !== "compra" && (
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {r.kind !== "nota" && (
                      <Field label={r.kind === "tarefa" ? "Dia (opcional)" : "Dia"} question={r.questions.date}>
                        <Input type="date" value={r.date ?? ""} onChange={(e) => update(r.key, { date: e.target.value || null })} />
                      </Field>
                    )}
                    {(r.kind === "compromisso" || r.kind === "lembrete") && (
                      <Field label={r.kind === "lembrete" ? "Hora (opcional)" : "Início"} question={r.questions.start}>
                        <Input type="time" value={r.start ?? ""} onChange={(e) => update(r.key, { start: e.target.value || null })} />
                      </Field>
                    )}
                    {r.kind === "compromisso" && (
                      <Field label="Fim (opcional)" question={r.questions.end}>
                        <Input type="time" value={r.end ?? ""} onChange={(e) => update(r.key, { end: e.target.value || null })} />
                      </Field>
                    )}
                    {r.kind === "tarefa" && (
                      <Field label="Duração (min)" question={r.questions.estimatedMin}>
                        <Input
                          type="number"
                          min={5}
                          max={1440}
                          step={5}
                          inputMode="numeric"
                          value={r.estimatedMin ?? ""}
                          onChange={(e) => update(r.key, { estimatedMin: e.target.value ? Math.max(5, Math.min(1440, Number(e.target.value))) : null })}
                        />
                      </Field>
                    )}
                    {(r.kind === "tarefa" || r.kind === "nota") && (
                      <Field label="Área" question={r.questions.areaId}>
                        <select className={SELECT} value={r.areaId ?? ""} onChange={(e) => update(r.key, { areaId: e.target.value || null })}>
                          <option value="">Sem área</option>
                          {areas.map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.name}
                            </option>
                          ))}
                        </select>
                      </Field>
                    )}
                    {r.kind === "tarefa" && activeProjects.length > 0 && (
                      <Field label="Projeto">
                        <select className={SELECT} value={r.projectId ?? ""} onChange={(e) => update(r.key, { projectId: e.target.value || null })}>
                          <option value="">Sem projeto</option>
                          {activeProjects.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))}
                        </select>
                      </Field>
                    )}
                    {r.kind === "nota" && (
                      <Field label="Texto da nota" className="col-span-2">
                        <Textarea rows={2} value={r.notes ?? ""} maxLength={4000} onChange={(e) => update(r.key, { notes: e.target.value || null })} />
                      </Field>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}

        {rows && (
          <DialogFooter className="items-center gap-2">
            {blocked.length > 0 && <p className="text-xs text-framboesa sm:mr-auto">Responda as perguntas marcadas (ou desmarque o item) para salvar.</p>}
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="button" disabled={saving || chosen.length === 0 || blocked.length > 0} onClick={save}>
              {saving ? "Salvando…" : chosen.length === 1 ? "Salvar 1 item" : `Salvar ${chosen.length} itens`}
            </Button>
          </DialogFooter>
        )}
        <p className="text-[11px] text-muted-foreground">Vai para a IA só este texto, a data de hoje e os nomes das suas áreas e projetos.</p>
      </DialogContent>
    </Dialog>
  );
}
