"use client";

import { AlertTriangle, Check, FileUp, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { applyImportAction, previewImportAction, type ImportPreview } from "@/app/(app)/import-actions";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

const ACTION_LABEL = { criar: "criar", atualizar: "atualizar", sem_mudanca: "sem mudança" } as const;

const EXAMPLE = `{
  "projetos": [
    {"chave": "SONIC-A", "nome": "Escala 5x2 e jornada", "area": "Trabalho/sustento", "status": "Ativo"}
  ],
  "tarefas": [
    {"chave": "SONIC-A1", "projeto": "SONIC-A", "titulo": "Levantar as folgas atuais", "duracao_min": 30,
     "etapas": [{"titulo": "Pedir a planilha", "duracao_min": 10}]},
    {"chave": "SONIC-A2", "projeto": "SONIC-A", "titulo": "Montar a nova escala", "depende_de": ["SONIC-A1"]}
  ]
}`;

/** Importação por JSON (decisão 83, Fase 3): colar, ver a prévia, marcar vínculos e confirmar. */
export function ImportForm() {
  const router = useRouter();
  const [text, setText] = useState("");
  const [links, setLinks] = useState<string[]>([]);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [loading, startLoading] = useTransition();
  const [saving, startSaving] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);

  const runPreview = (nextText = text, nextLinks = links) =>
    startLoading(async () => {
      const r = await previewImportAction({ text: nextText, links: nextLinks });
      if (!r.ok) return void toast.error(r.error);
      setPreview(r.data);
    });

  const toggleLink = (key: string, on: boolean) => {
    const next = on ? [...links, key] : links.filter((k) => k !== key);
    setLinks(next);
    runPreview(text, next);
  };

  const apply = () =>
    startSaving(async () => {
      const r = await applyImportAction({ text, links });
      if (!r.ok) return void toast.error(r.error ?? "Não foi possível importar.");
      toast.success(r.message ?? "Importado.");
      router.push("/tarefas");
    });

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    const content = await f.text();
    setText(content);
    setLinks([]);
    runPreview(content, []);
  };

  return (
    <div className="grid gap-4">
      <div className="grid gap-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Label htmlFor="importar-json">JSON</Label>
          <div className="flex gap-2">
            <Button type="button" size="sm" variant="ghost" onClick={() => setText(EXAMPLE)}>
              Ver exemplo
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => fileRef.current?.click()}>
              <FileUp /> Escolher arquivo
            </Button>
            <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" onChange={(e) => void onFile(e.target.files?.[0])} />
          </div>
        </div>
        <Textarea
          id="importar-json"
          rows={10}
          className="font-mono text-xs"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setPreview(null);
          }}
          placeholder='{"projetos": [...], "tarefas": [...]}'
        />
      </div>
      <Button type="button" className="justify-self-start" disabled={!text.trim() || loading} onClick={() => runPreview()}>
        {loading ? <Loader2 className="animate-spin" /> : null} Ver prévia
      </Button>

      {preview && <PreviewPanel preview={preview} busy={loading} saving={saving} onToggleLink={toggleLink} onApply={apply} />}
    </div>
  );
}

/** Painel da prévia: contagens, erros, itens e o botão de confirmar. */
export function PreviewPanel({
  preview,
  busy,
  saving,
  onToggleLink,
  onApply,
}: {
  preview: ImportPreview;
  busy: boolean;
  saving: boolean;
  onToggleLink: (key: string, on: boolean) => void;
  onApply: () => void;
}) {
  const c = preview.counts;
  const changes = c.criar + c.atualizar;
  return (
    <section aria-label="Prévia da importação" className="grid gap-3 rounded-2xl border p-3 sm:p-4">
      <p className="font-serif text-lg">
        Vai criar {c.criar}, atualizar {c.atualizar}, sem mudança {c.sem_mudanca}.
      </p>

      {preview.errors.length > 0 && (
        <div role="alert" className="grid gap-1 rounded-xl bg-destructive/10 p-3 text-sm">
          <p className="flex items-center gap-1.5 font-medium text-destructive">
            <AlertTriangle className="size-4" /> {preview.errors.length} erro(s). Corrija o JSON; nada será gravado assim.
          </p>
          <ul className="grid gap-0.5 pl-5">
            {preview.errors.map((e, i) => (
              <li key={i} className="list-disc">
                <span className="font-medium">{e.where}:</span> {e.message}
              </li>
            ))}
          </ul>
        </div>
      )}

      {preview.projects.length > 0 && (
        <ItemList
          title="Projetos"
          items={preview.projects.map((p) => ({ key: p.key, title: p.name, action: p.action, changes: p.changes, notes: [] }))}
        />
      )}
      {preview.tasks.length > 0 && (
        <ItemList
          title="Tarefas"
          items={preview.tasks}
          renderExtra={(t) =>
            t.linkCandidate ? (
              <label className="flex items-center gap-2 text-xs">
                <Checkbox checked={t.linked} disabled={busy} onCheckedChange={(v) => onToggleLink(t.key, v === true)} />
                Já existe “{t.linkCandidate}” sem chave. Vincular a esta chave em vez de criar outra?
              </label>
            ) : null
          }
        />
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" disabled={saving || busy || preview.errors.length > 0 || changes === 0} onClick={onApply}>
          {saving ? <Loader2 className="animate-spin" /> : <Check />} Confirmar importação
        </Button>
        {changes === 0 && preview.errors.length === 0 && <span className="text-sm text-muted-foreground">Nada a mudar.</span>}
      </div>
    </section>
  );
}

interface Item {
  key: string;
  title: string;
  action: keyof typeof ACTION_LABEL;
  changes: string[];
  notes: string[];
  linkCandidate?: string | null;
  linked?: boolean;
}

function ItemList<T extends Item>({ title, items, renderExtra }: { title: string; items: T[]; renderExtra?: (item: T) => React.ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <h2 className="text-sm font-medium">{title}</h2>
      <ul className="divide-y rounded-xl border text-sm">
        {items.map((it) => (
          <li key={it.key} className="grid gap-1 px-3 py-2">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span
                className={cn(
                  "rounded px-1.5 py-0.5 text-xs",
                  it.action === "criar" && "bg-broto/40 text-ink",
                  it.action === "atualizar" && "bg-muted text-foreground",
                  it.action === "sem_mudanca" && "text-muted-foreground",
                )}
              >
                {ACTION_LABEL[it.action]}
              </span>
              <span className="font-mono text-xs text-muted-foreground">{it.key}</span>
              <span className="min-w-0 break-words font-medium">{it.title}</span>
            </div>
            {it.action === "atualizar" && it.changes.length > 0 && <p className="text-xs text-muted-foreground">Muda: {it.changes.join(", ")}</p>}
            {it.notes.map((n, i) => (
              <p key={i} className="text-xs text-muted-foreground">
                {n}
              </p>
            ))}
            {renderExtra?.(it)}
          </li>
        ))}
      </ul>
    </div>
  );
}
