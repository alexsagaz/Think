"use server";

import { z } from "zod";
import { runAction, runQuery } from "@/lib/actions/run";
import { applyImport, loadImportState } from "@/lib/db/import";
import { parseImportText, planImport, type ImportError, type ImportPlan, type ItemAction } from "@/lib/import/plan";
import { localPartsOf } from "@/lib/scheduler/time";
import type { ActionResult } from "./action-types";

const inputSchema = z.object({
  text: z.string().min(1, "Cole o JSON ou escolha um arquivo.").max(900_000, "Arquivo grande demais; divida em partes."),
  links: z.array(z.string().max(80)).max(1000).default([]),
});

export interface ImportPreview {
  counts: Record<ItemAction, number>;
  errors: ImportError[];
  projects: { key: string; name: string; action: ItemAction; changes: string[] }[];
  tasks: {
    key: string;
    title: string;
    action: ItemAction;
    changes: string[];
    notes: string[];
    linkCandidate: string | null;
    linked: boolean;
  }[];
}

const today = () => localPartsOf(new Date().toISOString()).date;

function toPreview(plan: ImportPlan): ImportPreview {
  return {
    counts: plan.counts,
    errors: plan.errors,
    projects: plan.projects.map((p) => ({ key: p.key, name: p.name, action: p.action, changes: p.changes })),
    tasks: plan.tasks.map((t) => ({
      key: t.key,
      title: t.title,
      action: t.action,
      changes: t.changes,
      notes: t.notes,
      linkCandidate: t.linkCandidate?.title ?? null,
      linked: t.linked,
    })),
  };
}

/** Prévia: não grava nada. */
export async function previewImportAction(input: { text: string; links?: string[] }) {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: parsed.error.issues[0]?.message ?? "Pedido inválido." };
  const file = parseImportText(parsed.data.text);
  if (!file.ok) {
    const empty: ImportPreview = { counts: { criar: 0, atualizar: 0, sem_mudanca: 0 }, errors: file.errors, projects: [], tasks: [] };
    return { ok: true as const, data: empty };
  }
  return runQuery(async ({ db }) => {
    const state = await loadImportState(db);
    return toPreview(planImport(file.data, state, { links: new Set(parsed.data.links), today: today() }));
  });
}

/** Grava. A prévia é recalculada aqui, com os dados atuais do banco. */
export async function applyImportAction(input: { text: string; links?: string[] }): Promise<ActionResult> {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Pedido inválido." };
  const file = parseImportText(parsed.data.text);
  if (!file.ok) return { ok: false, error: "O arquivo tem erros; nada foi gravado." };
  return runAction(async ({ db }) => {
    const state = await loadImportState(db);
    const plan = planImport(file.data, state, { links: new Set(parsed.data.links), today: today() });
    if (plan.errors.length) return { ok: false, error: `A importação tem ${plan.errors.length} erro(s); nada foi gravado. Veja a prévia.` };
    await applyImport(db, plan, state.stepCount);
    const c = plan.counts;
    return { ok: true, message: `Importação feita: ${c.criar} criado(s), ${c.atualizar} atualizado(s), ${c.sem_mudanca} sem mudança.` };
  }, "importar_json");
}
