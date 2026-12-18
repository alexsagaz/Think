/**
 * Importação de projetos e tarefas por JSON (decisão 83, Fase 3).
 *
 * Regras puras: recebem o JSON já lido e o que existe na conta, e devolvem
 * a prévia (criar, atualizar, sem mudança, erros) com as operações a gravar.
 * Nada aqui fala com o banco.
 *
 * Princípios: a `chave` decide criar ou atualizar; campo ausente não muda;
 * nada é apagado (etapas e dependências só são acrescentadas); nada entra no
 * plano do dia nem na agenda; tarefa concluída no app não é reaberta.
 */
import { z } from "zod";
import { FOLLOW_UP_STATUSES, MAX_DEPS, MAX_STEPS, type FollowUpStatus } from "@/lib/scheduler/follow-up";
import { localPartsOf } from "@/lib/scheduler/time";

// ---------- Formato do JSON ----------

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a data no formato AAAA-MM-DD.");
const text = (max: number) => z.string().trim().max(max, `Use no máximo ${max} caracteres.`);
const key = z.string().trim().min(1, "Chave vazia.").max(80, "Chave com mais de 80 caracteres.");

const PROJECT_STATUS = { ideia: "ideia", ativo: "ativo", pausado: "pausado", concluido: "concluido", "concluído": "concluido" } as const;
type ProjectStatus = (typeof PROJECT_STATUS)[keyof typeof PROJECT_STATUS];

const waitingSchema = z.union([
  z.null(),
  text(80).min(1),
  z.object({ quem: text(80).min(1, "Diga quem."), desde: isoDate.nullish(), cobrar_em: isoDate.nullish() }),
]);

export const importProjectSchema = z.object({
  chave: key,
  nome: text(80).min(1, "Projeto sem nome."),
  area: z.string().trim().nullish(),
  status: z
    .string()
    .trim()
    .transform((s) => s.toLowerCase())
    .refine((s) => s in PROJECT_STATUS, "Status do projeto: Ideia, Ativo, Pausado ou Concluído.")
    .transform((s) => PROJECT_STATUS[s as keyof typeof PROJECT_STATUS])
    .optional(),
  objetivo: text(500).nullish(),
  notas: text(4000).nullish(),
});

export const importTaskSchema = z.object({
  chave: key,
  projeto: z.string().trim().nullish(),
  titulo: text(200).min(1, "Tarefa sem título."),
  area: z.string().trim().nullish(),
  prioridade: z.number().int().min(1).max(5, "Prioridade de 1 a 5.").optional(),
  energia: z.number().int().min(1).max(5, "Energia de 1 a 5.").nullish(),
  duracao_min: z.number().int().min(1).max(1440, "Duração de até 1440 min.").nullish(),
  espera_dias: z.number().int().min(0).max(365, "Espera de até 365 dias.").nullish(),
  inicio_sugerido: isoDate.nullish(),
  prazo: isoDate.nullish(),
  divisivel: z.boolean().optional(),
  situacao: z.enum(FOLLOW_UP_STATUSES, "Situação: nao_iniciada, em_andamento, aguardando, bloqueada ou concluida.").optional(),
  aguardando: waitingSchema.optional(),
  motivo_bloqueio: text(300).nullish(),
  proxima_acao: text(200).nullish(),
  criterio_conclusao: text(1000).nullish(),
  notas: text(4000).nullish(),
  depende_de: z.array(key).max(MAX_DEPS, `No máximo ${MAX_DEPS} dependências.`).optional(),
  etapas: z
    .array(z.object({ titulo: text(200).min(1, "Etapa sem título."), duracao_min: z.number().int().min(1).max(600, "Etapa de até 600 min.").nullish() }))
    .max(MAX_STEPS, `No máximo ${MAX_STEPS} etapas.`)
    .optional(),
});

export const importFileSchema = z.object({
  projetos: z.array(importProjectSchema).max(200, "No máximo 200 projetos por vez.").default([]),
  tarefas: z.array(importTaskSchema).max(1000, "No máximo 1000 tarefas por vez.").default([]),
});

export type ImportFile = z.output<typeof importFileSchema>;
type ImportTask = ImportFile["tarefas"][number];
type ImportProject = ImportFile["projetos"][number];

// ---------- O que já existe na conta ----------

export interface ExistingArea {
  id: string;
  name: string;
}

export interface ExistingProject {
  id: string;
  name: string;
  key: string | null;
  areaId: string | null;
  status: ProjectStatus;
  goal: string | null;
  notes: string | null;
}

export interface ExistingTask {
  id: string;
  title: string;
  key: string | null;
  status: string;
  projectId: string | null;
  areaId: string | null;
  priority: number;
  energyLevel: number | null;
  estimatedMin: number | null;
  waitDays: number | null;
  startOn: string | null;
  deadlineAt: string | null;
  divisibility: "divisivel" | "nao_divisivel";
  followUpStatus: FollowUpStatus;
  waitingFor: string | null;
  waitingSince: string | null;
  followUpOn: string | null;
  blockedReason: string | null;
  nextAction: string | null;
  doneCriteria: string | null;
  notes: string | null;
  steps: { id: string; title: string; estimatedMin: number | null }[];
  dependsOn: string[];
}

export interface ExistingState {
  areas: ExistingArea[];
  projects: ExistingProject[];
  tasks: ExistingTask[];
}

// ---------- Prévia e operações ----------

export type ItemAction = "criar" | "atualizar" | "sem_mudanca";

/** Referência a um projeto: um que já existe (id) ou um que esta importação cria (chave). */
export type ProjectRef = { id: string } | { key: string } | null;
/** Referência a uma tarefa: existente (id) ou criada nesta importação (chave). */
export type TaskRef = { id: string } | { key: string };

export interface ProjectOp {
  key: string;
  name: string;
  action: ItemAction;
  /** Projeto existente que vai receber a chave (achado pelo nome). */
  linkedByName: boolean;
  id: string | null;
  /** Colunas a gravar (só as que mudam, ou todas ao criar). */
  row: Record<string, unknown>;
  changes: string[];
}

export interface TaskOp {
  key: string;
  title: string;
  action: ItemAction;
  id: string | null;
  /** Tarefa sem chave com o mesmo título: pode ser vinculada, se ela marcar. */
  linkCandidate: { id: string; title: string } | null;
  linked: boolean;
  project: ProjectRef | undefined;
  row: Record<string, unknown>;
  stepsToAdd: { title: string; estimatedMin: number | null }[];
  stepsToUpdate: { id: string; estimatedMin: number | null }[];
  depsToAdd: TaskRef[];
  changes: string[];
  notes: string[];
}

export interface ImportError {
  where: string;
  message: string;
}

export interface ImportPlan {
  projects: ProjectOp[];
  tasks: TaskOp[];
  errors: ImportError[];
  counts: Record<ItemAction, number>;
}

const norm = (s: string) => s.trim().toLocaleLowerCase("pt-BR");
const nullable = <T>(v: T | null | undefined): T | null => (v === undefined ? null : v);

/** Lê o texto colado e valida o formato. Erros saem em pt-BR, com o caminho do campo. */
export function parseImportText(raw: string): { ok: true; data: ImportFile } | { ok: false; errors: ImportError[] } {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return { ok: false, errors: [{ where: "arquivo", message: "Não é um JSON válido. Confira vírgulas, aspas e chaves." }] };
  }
  const r = importFileSchema.safeParse(json);
  if (r.success) return { ok: true, data: r.data };
  return {
    ok: false,
    errors: r.error.issues.slice(0, 50).map((i) => ({ where: describePath(json, i.path), message: i.message })),
  };
}

function describePath(json: unknown, path: PropertyKey[]): string {
  const [list, index, ...rest] = path;
  if ((list === "tarefas" || list === "projetos") && typeof index === "number") {
    const item = (json as Record<string, unknown[]>)[list]?.[index] as Record<string, unknown> | undefined;
    const label = typeof item?.chave === "string" ? item.chave : `nº ${index + 1}`;
    return `${list === "tarefas" ? "tarefa" : "projeto"} ${label}${rest.length ? ` (${rest.join(".")})` : ""}`;
  }
  return path.length ? path.join(".") : "arquivo";
}

/**
 * Monta a prévia. `links` são as chaves que ela confirmou vincular a uma
 * tarefa existente de mesmo título. `today` é a data local (AAAA-MM-DD).
 */
export function planImport(file: ImportFile, existing: ExistingState, opts: { links: ReadonlySet<string>; today: string }): ImportPlan {
  const errors: ImportError[] = [];
  const areaByName = new Map(existing.areas.map((a) => [norm(a.name), a.id]));
  const projectByKey = new Map(existing.projects.filter((p) => p.key).map((p) => [p.key!, p]));
  const projectByName = new Map(existing.projects.map((p) => [norm(p.name), p]));
  const taskByKey = new Map(existing.tasks.filter((t) => t.key).map((t) => [t.key!, t]));

  const resolveArea = (name: string | null | undefined, where: string): string | null | undefined => {
    if (name === undefined) return undefined;
    if (name === null || name === "") return null;
    const id = areaByName.get(norm(name));
    if (!id) errors.push({ where, message: `Área "${name}" não existe. Use o nome como aparece em Áreas.` });
    return id ?? null;
  };

  // Chaves repetidas no próprio arquivo.
  for (const [list, label] of [[file.projetos, "projeto"], [file.tarefas, "tarefa"]] as const) {
    const seen = new Set<string>();
    for (const item of list) {
      if (seen.has(item.chave)) errors.push({ where: `${label} ${item.chave}`, message: "Chave repetida no arquivo." });
      seen.add(item.chave);
    }
  }

  // ----- Projetos -----
  const projects: ProjectOp[] = [];
  const projectNamesInFile = new Map<string, string>();
  for (const p of file.projetos) {
    const where = `projeto ${p.chave}`;
    const other = projectNamesInFile.get(norm(p.nome));
    if (other && other !== p.chave) errors.push({ where, message: `Mesmo nome do projeto ${other}.` });
    projectNamesInFile.set(norm(p.nome), p.chave);
    projects.push(planProject(p, where, projectByKey, projectByName, resolveArea, errors));
  }
  const fileProjectKeys = new Set(file.projetos.map((p) => p.chave));
  const projectAreaByKey = new Map<string, string | null>();
  for (const op of projects) {
    const area = (op.row.area_id as string | null | undefined) ?? existing.projects.find((x) => x.id === op.id)?.areaId ?? null;
    projectAreaByKey.set(op.key, area);
  }

  // ----- Tarefas -----
  const keylessByTitle = new Map<string, ExistingTask[]>();
  for (const t of existing.tasks) {
    if (t.key) continue;
    const k = t.title.trim();
    keylessByTitle.set(k, [...(keylessByTitle.get(k) ?? []), t]);
  }
  const fileTaskKeys = new Set(file.tarefas.map((t) => t.chave));
  const usedLinks = new Set<string>();

  const tasks: TaskOp[] = [];
  for (const t of file.tarefas) {
    const where = `tarefa ${t.chave}`;
    let current = taskByKey.get(t.chave) ?? null;
    let linkCandidate: TaskOp["linkCandidate"] = null;
    let linked = false;
    const notes: string[] = [];
    if (!current) {
      const same = keylessByTitle.get(t.titulo.trim()) ?? [];
      if (same.length === 1 && !usedLinks.has(same[0]!.id)) {
        linkCandidate = { id: same[0]!.id, title: same[0]!.title };
        if (opts.links.has(t.chave)) {
          current = same[0]!;
          linked = true;
          usedLinks.add(current.id);
        }
      } else if (same.length > 1) {
        notes.push(`Há ${same.length} tarefas com esse título; nenhuma foi sugerida para vincular.`);
      }
    }

    // Projeto
    let project: ProjectRef | undefined;
    if (t.projeto === undefined) project = undefined;
    else if (t.projeto === null || t.projeto === "") project = null;
    else if (fileProjectKeys.has(t.projeto)) {
      const op = projects.find((p) => p.key === t.projeto)!;
      project = op.id ? { id: op.id } : { key: op.key };
    } else if (projectByKey.has(t.projeto)) project = { id: projectByKey.get(t.projeto)!.id };
    else {
      errors.push({ where, message: `Projeto "${t.projeto}" não existe (nem no arquivo, nem no app).` });
      project = undefined;
    }

    // Área: a informada; ao criar sem área, herda a do projeto.
    let areaId = resolveArea(t.area, where);
    if (areaId === undefined && !current && t.projeto) {
      areaId = projectAreaByKey.get(t.projeto) ?? existing.projects.find((p) => p.key === t.projeto)?.areaId ?? undefined;
    }

    const op = planTask(t, current, { where, project, areaId, today: opts.today, errors, notes });
    op.linkCandidate = linkCandidate;
    op.linked = linked;
    if (linked) op.changes.unshift("vincula a chave à tarefa existente");

    // Dependências (só acrescenta)
    const deps: TaskRef[] = [];
    for (const d of t.depende_de ?? []) {
      if (d === t.chave) {
        errors.push({ where, message: "A tarefa não pode depender dela mesma." });
        continue;
      }
      const ref: TaskRef | null = fileTaskKeys.has(d) ? { key: d } : taskByKey.has(d) ? { id: taskByKey.get(d)!.id } : null;
      if (!ref) {
        errors.push({ where, message: `Dependência "${d}" não existe (nem no arquivo, nem no app).` });
        continue;
      }
      deps.push(ref);
    }
    op.depsToAdd = deps; // filtrado depois, quando os ids das tarefas do arquivo estiverem resolvidos
    tasks.push(op);
  }

  // Resolve referências a tarefas do arquivo que já existem (atualizar) e tira dependências que já existem.
  const idByKey = new Map<string, string>();
  for (const op of tasks) if (op.id) idByKey.set(op.key, op.id);
  for (const op of tasks) {
    const current = op.id ? existing.tasks.find((x) => x.id === op.id) : null;
    const have = new Set(current?.dependsOn ?? []);
    op.depsToAdd = op.depsToAdd
      .map((r): TaskRef => ("key" in r && idByKey.has(r.key) ? { id: idByKey.get(r.key)! } : r))
      .filter((r) => !("id" in r) || !have.has(r.id));
    if (op.depsToAdd.length) op.changes.push(`${op.depsToAdd.length} dependência(s) nova(s)`);
  }

  // Ciclos no grafo completo (existente + novo).
  const cycle = findCycle(existing.tasks, tasks);
  if (cycle) errors.push({ where: "dependências", message: `Ciclo: ${cycle.join(" → ")}. Uma tarefa acabaria esperando por ela mesma.` });

  for (const op of tasks) if (op.action !== "criar") op.action = op.changes.length ? "atualizar" : "sem_mudanca";
  for (const op of projects) if (op.action !== "criar") op.action = op.changes.length ? "atualizar" : "sem_mudanca";

  const counts: Record<ItemAction, number> = { criar: 0, atualizar: 0, sem_mudanca: 0 };
  for (const op of [...projects, ...tasks]) counts[op.action]++;
  return { projects, tasks, errors, counts };
}

function planProject(
  p: ImportProject,
  where: string,
  byKey: Map<string, ExistingProject>,
  byName: Map<string, ExistingProject>,
  resolveArea: (n: string | null | undefined, w: string) => string | null | undefined,
  errors: ImportError[],
): ProjectOp {
  let current = byKey.get(p.chave) ?? null;
  let linkedByName = false;
  if (!current) {
    const sameName = byName.get(norm(p.nome));
    if (sameName && !sameName.key) {
      current = sameName;
      linkedByName = true;
    } else if (sameName) {
      errors.push({ where, message: `Já existe o projeto "${sameName.name}" com outra chave (${sameName.key}).` });
    }
  }
  const areaId = resolveArea(p.area, where);
  const wanted: Record<string, unknown> = { name: p.nome };
  if (areaId !== undefined) wanted.area_id = areaId;
  if (p.status !== undefined) wanted.status = p.status;
  if (p.objetivo !== undefined) wanted.goal = nullable(p.objetivo) || null;
  if (p.notas !== undefined) wanted.notes = nullable(p.notas) || null;

  if (!current) {
    return { key: p.chave, name: p.nome, action: "criar", linkedByName: false, id: null, row: { ...wanted, import_key: p.chave }, changes: [] };
  }
  const before: Record<string, unknown> = { name: current.name, area_id: current.areaId, status: current.status, goal: current.goal, notes: current.notes };
  const LABEL: Record<string, string> = { name: "nome", area_id: "área", status: "status", goal: "objetivo", notes: "notas" };
  const row: Record<string, unknown> = {};
  const changes: string[] = [];
  if (linkedByName) {
    row.import_key = p.chave;
    changes.push("vincula a chave ao projeto de mesmo nome");
  }
  for (const [k, v] of Object.entries(wanted)) {
    if ((before[k] ?? null) !== (v ?? null)) {
      row[k] = v;
      changes.push(LABEL[k] ?? k);
    }
  }
  return { key: p.chave, name: p.nome, action: "atualizar", linkedByName, id: current.id, row, changes };
}

const TASK_LABEL: Record<string, string> = {
  title: "título",
  project_id: "projeto",
  area_id: "área",
  priority: "prioridade",
  energy_level: "energia",
  estimated_min: "duração",
  wait_days: "espera",
  start_on: "início sugerido",
  deadline: "prazo",
  divisibility: "divisível",
  follow_up_status: "situação",
  waiting_for: "aguardando quem",
  waiting_since: "aguardando desde",
  follow_up_on: "cobrar em",
  blocked_reason: "motivo do bloqueio",
  next_action: "próxima ação",
  done_criteria: "critério de conclusão",
  notes: "notas",
};

function planTask(
  t: ImportTask,
  current: ExistingTask | null,
  ctx: { where: string; project: ProjectRef | undefined; areaId: string | null | undefined; today: string; errors: ImportError[]; notes: string[] },
): TaskOp {
  const wanted: Record<string, unknown> = { title: t.titulo };
  if (ctx.areaId !== undefined) wanted.area_id = ctx.areaId;
  if (t.prioridade !== undefined) wanted.priority = t.prioridade;
  if (t.energia !== undefined) wanted.energy_level = t.energia;
  if (t.duracao_min !== undefined) wanted.estimated_min = t.duracao_min;
  if (t.espera_dias !== undefined) wanted.wait_days = t.espera_dias;
  if (t.inicio_sugerido !== undefined) wanted.start_on = t.inicio_sugerido;
  if (t.prazo !== undefined) wanted.deadline = t.prazo;
  if (t.divisivel !== undefined) wanted.divisibility = t.divisivel ? "divisivel" : "nao_divisivel";
  if (t.proxima_acao !== undefined) wanted.next_action = nullable(t.proxima_acao) || null;
  if (t.criterio_conclusao !== undefined) wanted.done_criteria = nullable(t.criterio_conclusao) || null;
  if (t.notas !== undefined) wanted.notes = nullable(t.notas) || null;

  // Situação. Não reabre tarefa concluída no app.
  const doneInApp = current?.status === "concluida" || current?.status === "cancelada";
  if (t.situacao !== undefined) {
    if (doneInApp && t.situacao !== "concluida") {
      ctx.notes.push("Já está concluída no app; a situação do arquivo foi ignorada.");
    } else {
      wanted.follow_up_status = t.situacao;
      const waiting = t.situacao === "aguardando";
      if (waiting) {
        const a = t.aguardando;
        const who = typeof a === "string" ? a : (a?.quem ?? current?.waitingFor ?? null);
        if (!who) ctx.errors.push({ where: ctx.where, message: "Situação aguardando pede \"aguardando\": quem (ex.: \"a contadora\")." });
        wanted.waiting_for = who;
        wanted.waiting_since = (a && typeof a === "object" ? a.desde : null) ?? current?.waitingSince ?? ctx.today;
        wanted.follow_up_on = a && typeof a === "object" ? (a.cobrar_em ?? null) : (current?.followUpOn ?? null);
      } else {
        wanted.waiting_for = null;
        wanted.waiting_since = null;
        wanted.follow_up_on = null;
      }
      wanted.blocked_reason = t.situacao === "bloqueada" ? (t.motivo_bloqueio !== undefined ? nullable(t.motivo_bloqueio) || null : (current?.blockedReason ?? null)) : null;
    }
  }

  // Projeto: undefined = não mexe. Projeto que esta importação cria é resolvido na gravação.
  const projectChange = ctx.project !== undefined && (ctx.project === null ? current?.projectId != null || !current : "key" in ctx.project ? true : current?.projectId !== ctx.project.id);

  const stepsToAdd: TaskOp["stepsToAdd"] = [];
  const stepsToUpdate: TaskOp["stepsToUpdate"] = [];
  const currentSteps = current?.steps ?? [];
  for (const s of t.etapas ?? []) {
    const same = currentSteps.find((c) => norm(c.title) === norm(s.titulo));
    const min = s.duracao_min ?? null;
    if (!same) stepsToAdd.push({ title: s.titulo, estimatedMin: min });
    else if (s.duracao_min !== undefined && same.estimatedMin !== min) stepsToUpdate.push({ id: same.id, estimatedMin: min });
  }
  if (currentSteps.length + stepsToAdd.length > MAX_STEPS) ctx.errors.push({ where: ctx.where, message: `Passaria de ${MAX_STEPS} etapas.` });

  if (!current) {
    return {
      key: t.chave,
      title: t.titulo,
      action: "criar",
      id: null,
      linkCandidate: null,
      linked: false,
      project: ctx.project,
      row: { ...wanted, import_key: t.chave },
      stepsToAdd,
      stepsToUpdate: [],
      depsToAdd: [],
      changes: [],
      notes: ctx.notes,
    };
  }

  const before: Record<string, unknown> = {
    title: current.title,
    area_id: current.areaId,
    priority: current.priority,
    energy_level: current.energyLevel,
    estimated_min: current.estimatedMin,
    wait_days: current.waitDays,
    start_on: current.startOn,
    deadline: current.deadlineAt ? localPartsOf(current.deadlineAt).date : null,
    divisibility: current.divisibility,
    follow_up_status: current.followUpStatus,
    waiting_for: current.waitingFor,
    waiting_since: current.waitingSince,
    follow_up_on: current.followUpOn,
    blocked_reason: current.blockedReason,
    next_action: current.nextAction,
    done_criteria: current.doneCriteria,
    notes: current.notes,
  };
  const row: Record<string, unknown> = {};
  const changes: string[] = [];
  for (const [k, v] of Object.entries(wanted)) {
    if ((before[k] ?? null) !== (v ?? null)) {
      row[k] = v;
      const label = TASK_LABEL[k] ?? k;
      if (!changes.includes(label)) changes.push(label);
    }
  }
  if (projectChange) changes.push("projeto");
  if (stepsToAdd.length) changes.push(`${stepsToAdd.length} etapa(s) nova(s)`);
  if (stepsToUpdate.length) changes.push(`duração de ${stepsToUpdate.length} etapa(s)`);
  return {
    key: t.chave,
    title: t.titulo,
    action: "atualizar",
    id: current.id,
    linkCandidate: null,
    linked: false,
    project: projectChange ? ctx.project : undefined,
    row,
    stepsToAdd,
    stepsToUpdate,
    depsToAdd: [],
    changes,
    notes: ctx.notes,
  };
}

/** Procura um ciclo nas dependências (as que existem mais as que o arquivo acrescenta). Devolve os nomes no caminho. */
function findCycle(existing: ExistingTask[], ops: TaskOp[]): string[] | null {
  const node = (r: TaskRef) => ("id" in r ? `id:${r.id}` : `key:${r.key}`);
  const label = new Map<string, string>();
  const edges = new Map<string, string[]>();
  const add = (from: string, to: string) => edges.set(from, [...(edges.get(from) ?? []), to]);
  for (const t of existing) {
    label.set(`id:${t.id}`, t.key ?? t.title);
    for (const d of t.dependsOn) add(`id:${t.id}`, `id:${d}`);
  }
  for (const op of ops) {
    const self = op.id ? `id:${op.id}` : `key:${op.key}`;
    label.set(self, op.key);
    for (const d of op.depsToAdd) add(self, node(d));
  }
  const state = new Map<string, 1 | 2>();
  const stack: string[] = [];
  const visit = (n: string): string[] | null => {
    state.set(n, 1);
    stack.push(n);
    for (const m of edges.get(n) ?? []) {
      if (state.get(m) === 1) return [...stack.slice(stack.indexOf(m)), m].map((x) => label.get(x) ?? x);
      if (!state.has(m)) {
        const c = visit(m);
        if (c) return c;
      }
    }
    stack.pop();
    state.set(n, 2);
    return null;
  };
  for (const n of edges.keys()) {
    if (!state.has(n)) {
      const c = visit(n);
      if (c) return c;
    }
  }
  return null;
}
