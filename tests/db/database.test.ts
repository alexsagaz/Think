/**
 * Testes de banco: aplicam as migrations num PostgreSQL local (com a réplica
 * mínima do schema `auth`) e verificam RLS, restrições e funções.
 *
 * Requer TEST_DATABASE_URL apontando para um usuário com permissão de criar
 * bancos, ex.: postgres://postgres:postgres@localhost:5432/postgres
 */
import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { blockRowSchema, profileRowSchema } from "@/lib/db/schemas";
import { findRoutineConflicts } from "@/lib/scheduler/routine";
import { ROTINA_BASE, toSeedPayload } from "@/lib/seed/rotina-base";

const adminUrl = process.env.TEST_DATABASE_URL;
if (!adminUrl) {
  throw new Error(
    "Defina TEST_DATABASE_URL para rodar os testes de banco (ex.: postgres://postgres:postgres@localhost:5432/postgres).",
  );
}

const root = join(import.meta.dirname, "..", "..");
const migrationsDir = join(root, "supabase", "migrations");
const dbName = `think_test_${process.pid}_${Date.now()}`;

const USER_A = randomUUID();
const USER_B = randomUUID();

let admin: pg.Client;
let db: pg.Client;

function withDatabase(url: string, name: string): string {
  const u = new URL(url);
  u.pathname = `/${name}`;
  return u.toString();
}

/** Executa `fn` numa transação como a usuária `uid` (papel authenticated), com rollback no fim. */
async function asUser<T>(uid: string | null, fn: (c: pg.Client) => Promise<T>, opts: { commit?: boolean } = {}): Promise<T> {
  await db.query("begin");
  try {
    await db.query(`set local role ${uid ? "authenticated" : "anon"}`);
    await db.query("select set_config('request.jwt.claim.sub', $1, true)", [uid ?? ""]);
    const result = await fn(db);
    await db.query(opts.commit ? "commit" : "rollback");
    return result;
  } catch (error) {
    await db.query("rollback");
    throw error;
  }
}

/** Espera que `fn` falhe com o código SQLSTATE indicado. */
async function expectSqlError(code: string, fn: () => Promise<unknown>) {
  await expect(fn()).rejects.toMatchObject({ code });
}

const totalSeedBlocks = ROTINA_BASE.profiles.reduce((sum, p) => sum + p.blocks.length, 0);

beforeAll(async () => {
  admin = new pg.Client({ connectionString: adminUrl });
  await admin.connect();
  await admin.query(`create database ${dbName}`);
  db = new pg.Client({ connectionString: withDatabase(adminUrl, dbName) });
  await db.connect();

  await db.query(readFileSync(join(root, "supabase", "tests", "auth-shim.sql"), "utf8"));
  const files = readdirSync(migrationsDir).filter((f) => f.endsWith(".sql")).sort();
  for (const file of files) await db.query(readFileSync(join(migrationsDir, file), "utf8"));

  await db.query("insert into auth.users (id, email) values ($1, 'a@exemplo.test'), ($2, 'b@exemplo.test')", [
    USER_A,
    USER_B,
  ]);
});

afterAll(async () => {
  await db?.end().catch(() => undefined);
  if (admin) {
    await admin.query(`drop database if exists ${dbName} with (force)`).catch(() => undefined);
    await admin.end().catch(() => undefined);
  }
});

describe("migrations", () => {
  it("criam as 27 tabelas com RLS ativo", async () => {
    const { rows } = await db.query<{ relname: string; relrowsecurity: boolean }>(
      `select c.relname, c.relrowsecurity
         from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind = 'r' order by c.relname`,
    );
    expect(rows.map((r) => r.relname)).toEqual([
      "area_scores",
      "areas",
      "day_capacity",
      "execution_records",
      "free_blocks",
      "habit_checks",
      "habits",
      "ideas",
      "inbox_items",
      "integrations",
      "links",
      "month_plans",
      "mood_logs",
      "notes",
      "planning_proposals",
      "projects",
      "recurring_activities",
      "recurring_occurrences",
      "reminders",
      "routine_blocks",
      "routine_profiles",
      "scheduled_items",
      "shopping_items",
      "task_dependencies",
      "task_sessions",
      "task_steps",
      "tasks",
      "user_preferences",
      "week_plans",
    ]);
    expect(rows.every((r) => r.relrowsecurity)).toBe(true);
  });
});

describe("aplicar_rotina_base", () => {
  it("grava a rotina-base completa uma única vez (idempotente)", async () => {
    const payload = JSON.stringify(toSeedPayload());

    const first = await asUser(
      USER_A,
      async (c) => (await c.query("select public.aplicar_rotina_base($1::jsonb) as ok", [payload])).rows[0].ok,
      { commit: true },
    );
    expect(first).toBe(true);

    const second = await asUser(
      USER_A,
      async (c) => (await c.query("select public.aplicar_rotina_base($1::jsonb) as ok", [payload])).rows[0].ok,
      { commit: true },
    );
    expect(second).toBe(false);

    const counts = await asUser(USER_A, async (c) => {
      const q = async (table: string) => Number((await c.query(`select count(*) from public.${table}`)).rows[0].count);
      return {
        profiles: await q("routine_profiles"),
        blocks: await q("routine_blocks"),
        recurring: await q("recurring_activities"),
        preferences: await q("user_preferences"),
      };
    });
    expect(counts).toEqual({
      profiles: ROTINA_BASE.profiles.length,
      blocks: totalSeedBlocks,
      recurring: ROTINA_BASE.recurring.length,
      preferences: 1,
    });
  });

  it("a rotina gravada no banco não tem sobreposições e passa pela validação zod", async () => {
    const routine = await asUser(USER_A, async (c) => {
      const profiles = (await c.query("select id, key, name, weekdays from public.routine_profiles")).rows;
      const blocks = (
        await c.query(
          "select id, profile_id, title, weekdays, start_time, end_time, kind, theme, energy_level, accepts_tasks, active, notes, is_habit from public.routine_blocks",
        )
      ).rows;
      return {
        profiles: profiles.map((r) => profileRowSchema.parse(r)),
        blocks: blocks.map((r) => blockRowSchema.parse(r)),
      };
    });
    expect(routine.blocks).toHaveLength(totalSeedBlocks);
    expect(findRoutineConflicts(routine)).toEqual([]);
    const thursday = routine.profiles.find((p) => p.key === "thursday_exception");
    expect(thursday?.weekdays).toEqual([4]);
  });

  it("recusa chamada sem usuária autenticada", async () => {
    await expectSqlError("42501", () =>
      asUser(null, (c) => c.query("select public.aplicar_rotina_base('{}'::jsonb)")),
    );
  });
});

describe("RLS", () => {
  it("usuária B não enxerga os dados de A", async () => {
    const seen = await asUser(USER_B, async (c) => ({
      profiles: Number((await c.query("select count(*) from public.routine_profiles")).rows[0].count),
      blocks: Number((await c.query("select count(*) from public.routine_blocks")).rows[0].count),
      prefs: Number((await c.query("select count(*) from public.user_preferences")).rows[0].count),
    }));
    expect(seen).toEqual({ profiles: 0, blocks: 0, prefs: 0 });
  });

  it("usuária B não altera nem exclui blocos de A", async () => {
    const result = await asUser(USER_B, async (c) => {
      const updated = await c.query("update public.routine_blocks set title = 'invadido'");
      const deleted = await c.query("delete from public.routine_blocks");
      return { updated: updated.rowCount, deleted: deleted.rowCount };
    });
    expect(result).toEqual({ updated: 0, deleted: 0 });
    const intact = await asUser(USER_A, async (c) =>
      Number((await c.query("select count(*) from public.routine_blocks where title = 'invadido'")).rows[0].count),
    );
    expect(intact).toBe(0);
  });

  it("usuária B não grava registros em nome de A", async () => {
    await expectSqlError("42501", () =>
      asUser(USER_B, (c) =>
        c.query("insert into public.routine_profiles (user_id, key, name, weekdays) values ($1, 'x_perfil', 'X', '{}')", [
          USER_A,
        ]),
      ),
    );
  });

  it("usuária B não liga um bloco ao perfil de A (FK composta)", async () => {
    const profileOfA = await asUser(USER_A, async (c) => (await c.query("select id from public.routine_profiles limit 1")).rows[0].id);
    await expectSqlError("23503", () =>
      asUser(USER_B, (c) =>
        c.query(
          "insert into public.routine_blocks (profile_id, title, start_time, end_time, kind) values ($1, 'X', '10:00', '11:00', 'ancora_fixa')",
          [profileOfA],
        ),
      ),
    );
  });

  it("anônimos não têm acesso às tabelas", async () => {
    await expectSqlError("42501", () => asUser(null, (c) => c.query("select * from public.routine_blocks")));
  });
});

describe("restrições do banco", () => {
  async function profileId(key: string): Promise<string> {
    return asUser(USER_A, async (c) => (await c.query("select id from public.routine_profiles where key = $1", [key])).rows[0].id);
  }

  const insertBlock = (profile: string, start: string, end: string, extra: Record<string, unknown> = {}) =>
    asUser(USER_A, (c) =>
      c.query(
        `insert into public.routine_blocks (profile_id, title, start_time, end_time, kind, energy_level, weekdays)
         values ($1, 'Teste', $2, $3, $4, $5, $6)`,
        [profile, start, end, extra.kind ?? "ancora_fixa", extra.energy ?? null, extra.weekdays ?? null],
      ),
    );

  it("rejeita fim antes ou igual ao início", async () => {
    const p = await profileId("standard");
    await expectSqlError("23514", () => insertBlock(p, "10:00", "10:00"));
    await expectSqlError("23514", () => insertBlock(p, "10:00", "09:00"));
  });

  it("rejeita energia fora de 1–5, tipo inválido e dia inválido", async () => {
    const p = await profileId("standard");
    await expectSqlError("23514", () => insertBlock(p, "10:00", "11:00", { energy: 6 }));
    await expectSqlError("23514", () => insertBlock(p, "10:00", "11:00", { kind: "qualquer" }));
    await expectSqlError("23514", () => insertBlock(p, "10:00", "11:00", { weekdays: [8] }));
    await expectSqlError("23514", () => insertBlock(p, "10:00", "11:00", { weekdays: [1, 1] }));
  });

  it("impede que um dia pertença a dois perfis", async () => {
    await expectSqlError("P0001", () =>
      asUser(USER_A, (c) => c.query("update public.routine_profiles set weekdays = '{4,5}' where key = 'standard'")),
    );
  });

  it("evento externo exige external_event_id e é único por usuária (sincronização idempotente)", async () => {
    await expectSqlError("23514", () =>
      asUser(USER_A, (c) =>
        c.query(
          `insert into public.scheduled_items (date, start_at, end_at, source, title, kind)
           values ('2026-11-24', '2026-11-24T13:00:00Z', '2026-11-24T14:00:00Z', 'externo', 'Consulta', 'ancora_fixa')`,
        ),
      ),
    );
    await expectSqlError("23505", () =>
      asUser(USER_A, async (c) => {
        const sql = `insert into public.scheduled_items (date, start_at, end_at, source, external_event_id, title, kind)
                     values ('2026-11-24', '2026-11-24T13:00:00Z', '2026-11-24T14:00:00Z', 'externo', 'evt-1', 'Consulta', 'ancora_fixa')`;
        await c.query(sql);
        await c.query(sql);
      }),
    );
  });
});

describe("atribuir_dia_perfil", () => {
  it("move um dia entre perfis numa operação só", async () => {
    const after = await asUser(USER_A, async (c) => {
      const weekend = (await c.query("select id from public.routine_profiles where key = 'weekend_light'")).rows[0].id;
      await c.query("select public.atribuir_dia_perfil(5::smallint, $1)", [weekend]);
      const { rows } = await c.query("select key, weekdays from public.routine_profiles order by key");
      return Object.fromEntries(rows.map((r) => [r.key, r.weekdays]));
    });
    expect(after).toEqual({ standard: [1, 2, 3], thursday_exception: [4], weekend_light: [5, 6, 7] });
  });

  it("recusa perfil de outra usuária", async () => {
    const profileOfA = await asUser(USER_A, async (c) => (await c.query("select id from public.routine_profiles limit 1")).rows[0].id);
    await expectSqlError("P0001", () =>
      asUser(USER_B, (c) => c.query("select public.atribuir_dia_perfil(1::smallint, $1)", [profileOfA])),
    );
  });
});

describe("dividir_bloco", () => {
  it("separa um dia de um bloco compartilhado, mantendo os demais dias", async () => {
    const result = await asUser(USER_A, async (c) => {
      const original = (
        await c.query(
          `select b.id from public.routine_blocks b join public.routine_profiles p on p.id = b.profile_id
            where p.key = 'standard' and b.title = 'Bloco de estudos'`,
        )
      ).rows[0].id;
      const newId = (
        await c.query("select public.dividir_bloco($1, 2::smallint, '17:30', '19:30') as id", [original])
      ).rows[0].id;
      const rows = (
        await c.query("select id, weekdays, start_time, end_time from public.routine_blocks where id in ($1, $2)", [original, newId])
      ).rows;
      return { original, newId, rows };
    });
    expect(result.newId).not.toBe(result.original);
    const orig = result.rows.find((r) => r.id === result.original);
    const copy = result.rows.find((r) => r.id === result.newId);
    expect(orig).toMatchObject({ weekdays: [1, 3, 5], start_time: "17:10:00", end_time: "19:10:00" });
    expect(copy).toMatchObject({ weekdays: [2], start_time: "17:30:00", end_time: "19:30:00" });
  });

  it("em bloco de um dia só, apenas atualiza o horário", async () => {
    const result = await asUser(USER_A, async (c) => {
      const id = (
        await c.query("select id from public.routine_blocks where title = 'Bloco temático — Conteúdo'")
      ).rows[0].id;
      const returned = (await c.query("select public.dividir_bloco($1, 1::smallint, '09:45', '11:00') as id", [id])).rows[0].id;
      const row = (await c.query("select start_time, weekdays from public.routine_blocks where id = $1", [id])).rows[0];
      const total = Number((await c.query("select count(*) from public.routine_blocks")).rows[0].count);
      return { id, returned, row, total };
    });
    expect(result.returned).toBe(result.id);
    expect(result.row).toEqual({ start_time: "09:45:00", weekdays: [1] });
    expect(result.total).toBe(totalSeedBlocks);
  });

  it("recusa dia em que o bloco não vale", async () => {
    await expectSqlError("P0001", () =>
      asUser(USER_A, async (c) => {
        const id = (await c.query("select id from public.routine_blocks where title = 'Bloco temático — Conteúdo'")).rows[0].id;
        await c.query("select public.dividir_bloco($1, 2::smallint, '09:45', '11:00')", [id]);
      }),
    );
  });
});

describe("Fase 2A", () => {
  const q = async <T = Record<string, unknown>>(c: pg.Client, sql: string, params: unknown[] = []) =>
    (await c.query(sql, params)).rows as T[];

  async function newTask(c: pg.Client, title = "Bordar a peça", extra = "") {
    return (
      await q<{ id: string }>(
        c,
        `insert into public.tasks (title, theme, energy_level, estimated_min, divisibility, min_session_min${extra ? ", " + extra.split("=")[0] : ""})
         values ($1, 'artesanato', 3, 60, 'divisivel', 20${extra ? ", " + extra.split("=")[1] : ""}) returning id`,
        [title],
      )
    )[0]!.id;
  }
  async function blockId(c: pg.Client, title: string) {
    return (await q<{ id: string }>(c, "select id from public.routine_blocks where title = $1 limit 1", [title]))[0]!.id;
  }

  it("projetos têm RLS e se ligam a tarefas da mesma usuária", async () => {
    const pid = await asUser(
      USER_A,
      async (c) => {
        const p = (await q<{ id: string }>(c, "insert into public.projects (name, theme) values ('Reel bastidores', 'conteudo') returning id"))[0]!.id;
        await c.query("insert into public.tasks (title, project_id) values ('Gravar', $1)", [p]);
        return p;
      },
      { commit: true },
    );
    const seen = await asUser(USER_B, async (c) => (await q(c, "select * from public.projects")).length);
    expect(seen).toBe(0);
    await expectSqlError("23503", () =>
      asUser(USER_B, (c) => c.query("insert into public.tasks (title, project_id) values ('X', $1)", [pid])),
    );
  });

  it("encaixar tarefa marca como agendada; desencaixar devolve para a fila", async () => {
    const res = await asUser(USER_A, async (c) => {
      const t = await newTask(c);
      const b = await blockId(c, "Bloco temático — Artesanato");
      const item = (
        await q<{ id: string }>(
          c,
          "select public.encaixar_tarefa($1, $2, '2026-12-01', '2026-12-01T12:30:00Z', '2026-12-01T13:30:00Z') as id",
          [t, b],
        )
      )[0]!.id;
      const s1 = (await q<{ status: string }>(c, "select status from public.tasks where id = $1", [t]))[0]!.status;
      await c.query("select public.desencaixar_item($1)", [item]);
      const s2 = (await q<{ status: string }>(c, "select status from public.tasks where id = $1", [t]))[0]!.status;
      const left = (await q(c, "select 1 from public.scheduled_items where id = $1", [item])).length;
      return { s1, s2, left };
    });
    expect(res).toEqual({ s1: "agendada", s2: "na_fila", left: 0 });
  });

  it("invariantes 6 e 7: parcial guarda progresso; adiada volta para a fila com histórico", async () => {
    const res = await asUser(USER_A, async (c) => {
      const t = await newTask(c);
      const b = await blockId(c, "Bloco temático — Artesanato");
      const enc = async (day: string) =>
        (
          await q<{ id: string }>(
            c,
            `select public.encaixar_tarefa($1, $2, $3::date, ($3 || 'T12:30:00Z')::timestamptz, ($3 || 'T13:00:00Z')::timestamptz) as id`,
            [t, b, day],
          )
        )[0]!.id;
      const i1 = await enc("2026-12-01");
      await c.query("select public.registrar_execucao($1, 'parcial', 25)", [i1]);
      const after1 = (await q(c, "select status, times_postponed from public.tasks where id = $1", [t]))[0];
      const i2 = await enc("2026-12-04");
      await c.query("select public.registrar_execucao($1, 'adiada')", [i2]);
      const after2 = (await q(c, "select status, times_postponed from public.tasks where id = $1", [t]))[0];
      const i3 = await enc("2026-12-07");
      await c.query("select public.registrar_execucao($1, 'concluida', 35)", [i3]);
      const after3 = (await q(c, "select status from public.tasks where id = $1", [t]))[0];
      const minutes = (await q<{ sum: string }>(c, "select sum(minutes) from public.task_sessions where task_id = $1", [t]))[0]!.sum;
      const records = (await q(c, "select outcome from public.execution_records where task_id = $1 order by recorded_at, outcome", [t])).length;
      const items = (await q(c, "select status from public.scheduled_items where task_id = $1 order by date", [t])).map((r) => r.status);
      return { after1, after2, after3, minutes: Number(minutes), records, items };
    });
    expect(res.after1).toEqual({ status: "na_fila", times_postponed: 0 });
    expect(res.after2).toEqual({ status: "na_fila", times_postponed: 1 });
    expect(res.after3).toEqual({ status: "concluida" });
    expect(res.minutes).toBe(60);
    expect(res.records).toBe(3);
    expect(res.items).toEqual(["parcial", "adiado", "concluido"]);
  });

  it("devolve para a fila tarefas cujos encaixes ficaram no passado", async () => {
    const res = await asUser(USER_A, async (c) => {
      const t = await newTask(c, "Passada");
      const b = await blockId(c, "Bloco temático — Artesanato");
      await c.query("select public.encaixar_tarefa($1, $2, '2026-11-20', '2026-11-20T12:30:00Z', '2026-11-20T13:00:00Z')", [t, b]);
      const n = (await q<{ n: number }>(c, "select public.devolver_tarefas_vencidas('2026-11-26') as n"))[0]!.n;
      const st = (await q<{ status: string }>(c, "select status from public.tasks where id = $1", [t]))[0]!.status;
      return { n, st };
    });
    expect(res.n).toBeGreaterThanOrEqual(1);
    expect(res.st).toBe("na_fila");
  });

  it("invariante 8: proposta só grava o que foi aprovado; rejeitada não grava nada", async () => {
    const res = await asUser(USER_A, async (c) => {
      const act = (await q<{ id: string }>(c, "select id from public.recurring_activities where title = 'Limpar banheiro'"))[0]!.id;
      const casa = await blockId(c, "Casa");
      const payload = {
        items: [
          { key: "k1", activity_id: act, original_date: "2026-12-02", planned_date: "2026-12-02", block_id: casa, start_at: "2026-12-02T14:00:00Z", end_at: "2026-12-02T14:30:00Z", title: "Limpar banheiro" },
          { key: "k2", activity_id: act, original_date: "2026-12-09", planned_date: "2026-12-09", block_id: casa, start_at: "2026-12-09T14:00:00Z", end_at: "2026-12-09T14:30:00Z", title: "Limpar banheiro" },
        ],
        unplaced: [],
      };
      const newProp = async () =>
        (
          await q<{ id: string }>(
            c,
            "insert into public.planning_proposals (type, range_start, range_end, payload) values ('semana', '2026-11-30', '2026-12-13', $1) returning id",
            [JSON.stringify(payload)],
          )
        )[0]!.id;
      const count = async () => Number((await q<{ count: string }>(c, "select count(*) from public.scheduled_items where source = 'recorrencia'"))[0]!.count);

      const p0 = await newProp();
      const before = await count();
      const p1 = await newProp();
      await c.query("select public.aprovar_proposta($1, $2)", [p1, ["k1"]]);
      const afterPartial = await count();
      const p2 = await newProp();
      await c.query("select public.aprovar_proposta($1, $2)", [p2, []]);
      const afterReject = await count();
      const statuses = (await q<{ id: string; status: string }>(c, "select id, status from public.planning_proposals where id = any($1)", [[p0, p1, p2]]));
      const occ = (await q(c, "select status from public.recurring_occurrences where activity_id = $1 and original_date = '2026-12-02'", [act]))[0];
      return { before, afterPartial, afterReject, statuses: Object.fromEntries(statuses.map((s) => [s.id === p0 ? "p0" : s.id === p1 ? "p1" : "p2", s.status])), occ };
    });
    expect(res.before).toBe(0);
    expect(res.afterPartial).toBe(1);
    expect(res.afterReject).toBe(1);
    expect(res.statuses).toEqual({ p0: "pendente", p1: "aprovada_parcial", p2: "rejeitada" });
    expect(res.occ).toEqual({ status: "agendada" });
  });

  it("registrar execução de ocorrência atualiza o histórico da recorrência", async () => {
    const res = await asUser(USER_A, async (c) => {
      const act = (await q<{ id: string }>(c, "select id from public.recurring_activities where title = 'Regar plantas'"))[0]!.id;
      const occ = (
        await q<{ id: string }>(
          c,
          "insert into public.recurring_occurrences (activity_id, original_date, planned_date, status) values ($1, '2026-12-01', '2026-12-01', 'agendada') returning id",
          [act],
        )
      )[0]!.id;
      const item = (
        await q<{ id: string }>(
          c,
          `insert into public.scheduled_items (date, start_at, end_at, source, occurrence_id, title, kind, theme)
           values ('2026-12-01', '2026-12-01T14:00:00Z', '2026-12-01T14:10:00Z', 'recorrencia', $1, 'Regar plantas', 'remanejavel_semana', 'casa') returning id`,
          [occ],
        )
      )[0]!.id;
      await c.query("select public.registrar_execucao($1, 'concluida')", [item]);
      return (await q(c, "select status, done_at is not null as feito from public.recurring_occurrences where id = $1", [occ]))[0];
    });
    expect(res).toEqual({ status: "concluida", feito: true });
  });

  it("outra usuária não registra execução nem aprova propostas alheias", async () => {
    const item = await asUser(
      USER_A,
      async (c) =>
        (
          await q<{ id: string }>(
            c,
            `insert into public.scheduled_items (date, start_at, end_at, source, title, kind)
             values ('2026-12-01', '2026-12-01T10:00:00Z', '2026-12-01T10:30:00Z', 'tarefa', 'Minha', 'remanejavel_dia') returning id`,
          )
        )[0]!.id,
      { commit: true },
    );
    await expectSqlError("P0001", () => asUser(USER_B, (c) => c.query("select public.registrar_execucao($1, 'concluida')", [item])));
  });
});

describe("Fase 2A — reencaixe de casa", () => {
  it("tarefa de casa adiada pode ser encaixada de novo; duas planejadas ao mesmo tempo, não", async () => {
    const res = await asUser(USER_A, async (c) => {
      const act = (await c.query("select id from public.recurring_activities where title = 'Lavar roupas'")).rows[0].id;
      const occ = (
        await c.query(
          "insert into public.recurring_occurrences (activity_id, original_date, planned_date, status) values ($1, '2026-12-05', '2026-12-05', 'pendente') returning id",
          [act],
        )
      ).rows[0].id;
      const enc = (day: string) =>
        c.query(
          `select public.encaixar_ocorrencia($1, null, $2::date, ($2 || 'T19:00:00Z')::timestamptz, ($2 || 'T19:20:00Z')::timestamptz) as id`,
          [occ, day],
        );
      const i1 = (await enc("2026-12-04")).rows[0].id;
      let duplicate = "";
      await c.query("savepoint s");
      try {
        await enc("2026-12-04");
      } catch (e) {
        duplicate = (e as { code?: string }).code ?? "";
        await c.query("rollback to savepoint s");
      }
      await c.query("select public.registrar_execucao($1, 'adiada')", [i1]);
      await enc("2026-12-07");
      const o = (await c.query("select status, planned_date::text from public.recurring_occurrences where id = $1", [occ])).rows[0];
      const items = (await c.query("select status from public.scheduled_items where occurrence_id = $1 order by date", [occ])).rows.map((r) => r.status);
      return { duplicate, o, items };
    });
    expect(res.duplicate).toBe("P0001");
    expect(res.o).toEqual({ status: "agendada", planned_date: "2026-12-07" });
    expect(res.items).toEqual(["adiado", "planejado"]);
  });
});

describe("migration casa_manha (conta existente)", () => {
  it("move o Casa das 11:00 para 07:40 e cria quinta e fim de semana, sem duplicar ao repetir", async () => {
    const C = randomUUID();
    await db.query("insert into auth.users (id, email) values ($1, 'c@exemplo.test')", [C]);
    // conta "antiga": perfis + Casa às 11:00 no padrão
    await db.query(
      `insert into public.routine_profiles (user_id, key, name, weekdays) values
         ($1, 'standard', 'Padrão', '{1,2,3,5}'), ($1, 'thursday_exception', 'Quinta', '{4}'), ($1, 'weekend_light', 'Fds', '{6,7}')`,
      [C],
    );
    const std = (await db.query("select id from public.routine_profiles where user_id = $1 and key = 'standard'", [C])).rows[0].id;
    const old = (
      await db.query(
        `insert into public.routine_blocks (user_id, profile_id, title, start_time, end_time, kind, theme, accepts_tasks)
         values ($1, $2, 'Casa', '11:00', '11:30', 'remanejavel_dia', 'casa', true) returning id`,
        [C, std],
      )
    ).rows[0].id;
    const sql = readFileSync(join(migrationsDir, "20261127000001_casa_manha.sql"), "utf8");
    await db.query(sql);
    await db.query(sql); // idempotente
    const rows = (
      await db.query(
        `select p.key, b.id, b.start_time::text s, b.end_time::text e from public.routine_blocks b
           join public.routine_profiles p on p.id = b.profile_id where b.user_id = $1 and b.theme = 'casa' order by p.key`,
        [C],
      )
    ).rows;
    expect(rows.map((r) => [r.key, r.s, r.e])).toEqual([
      ["standard", "07:40:00", "08:00:00"],
      ["thursday_exception", "07:40:00", "08:00:00"],
      ["weekend_light", "09:30:00", "11:00:00"],
    ]);
    expect(rows.find((r) => r.key === "standard")!.id).toBe(old);
  });
});

describe("áreas, captura e triagem", () => {
  it("seed cria as 9 áreas e liga blocos e recorrências (edição → criação de conteúdo)", async () => {
    const res = await asUser(USER_A, async (c) => {
      const areas = (await c.query("select name from public.areas order by position")).rows.map((r) => r.name);
      const edicao = (
        await c.query("select a.name from public.routine_blocks b join public.areas a on a.id = b.area_id where b.title = 'Bloco temático — Edição'")
      ).rows[0]?.name;
      const casa = (
        await c.query("select count(*)::int n from public.recurring_activities r join public.areas a on a.id = r.area_id where a.name = 'Casa'")
      ).rows[0].n;
      const semArea = (await c.query("select count(*)::int n from public.routine_blocks where theme is not null and area_id is null")).rows[0].n;
      return { areas, edicao, casa, semArea };
    });
    expect(res.areas).toEqual(["Casa", "Relacionamentos", "Estudos", "You Bloom", "Artesanato", "Criação de conteúdo", "Saúde mental", "Saúde física", "Hobby"]);
    expect(res.edicao).toBe("Criação de conteúdo");
    expect(res.casa).toBe(9);
    expect(res.semArea).toBe(0);
  });

  it("triagem cria o item certo e marca a entrada como triada", async () => {
    const res = await asUser(USER_A, async (c) => {
      const area = (await c.query("select id from public.areas where name = 'You Bloom'")).rows[0].id;
      const add = async (text: string) => (await c.query("insert into public.inbox_items (text) values ($1) returning id", [text])).rows[0].id;
      const a = await add("comprar linha de bordar verde");
      const b = await add("lançar coleção de bastidores");
      const d = await add("ligar para a vet sexta");
      const e = await add("bobagem");
      await c.query("select public.triar_item($1, 'compra', '{}'::jsonb)", [a]);
      const pid = (
        await c.query("select public.triar_item($1, 'projeto', $2::jsonb) as id", [b, JSON.stringify({ area_id: area, goal: "Lançar em março", steps: ["Definir peças", "Fotografar"] })])
      ).rows[0].id;
      await c.query("select public.triar_item($1, 'lembrete', $2::jsonb)", [d, JSON.stringify({ title: "Ligar para a vet", remind_on: "2026-11-27", remind_at: "10:00" })]);
      await c.query("select public.triar_item($1, 'descartar', '{}'::jsonb)", [e]);
      const steps = (await c.query("select title, area_id = $2 as mesma_area from public.tasks where project_id = $1 order by title", [pid, area])).rows;
      const statuses = (await c.query("select status, result_type from public.inbox_items order by created_at")).rows;
      const compras = (await c.query("select title from public.shopping_items")).rows.map((r) => r.title);
      const lembrete = (await c.query("select title, remind_on::text, remind_at::text from public.reminders")).rows[0];
      return { steps, statuses, compras, lembrete };
    });
    expect(res.steps).toEqual([
      { title: "Definir peças", mesma_area: true },
      { title: "Fotografar", mesma_area: true },
    ]);
    expect(res.statuses.map((s) => s.status)).toEqual(["triada", "triada", "triada", "descartada"]);
    expect(res.compras).toEqual(["comprar linha de bordar verde"]);
    expect(res.lembrete).toEqual({ title: "Ligar para a vet", remind_on: "2026-11-27", remind_at: "10:00:00" });
  });

  it("não tria duas vezes, exige data no lembrete e isola por usuária", async () => {
    const item = await asUser(USER_A, async (c) => (await c.query("insert into public.inbox_items (text) values ('x') returning id")).rows[0].id, { commit: true });
    await expectSqlError("P0001", () => asUser(USER_A, (c) => c.query("select public.triar_item($1, 'lembrete', '{}'::jsonb)", [item])));
    await expectSqlError("P0001", () => asUser(USER_B, (c) => c.query("select public.triar_item($1, 'compra', '{}'::jsonb)", [item])));
    const seen = await asUser(USER_B, async (c) => (await c.query("select count(*)::int n from public.inbox_items")).rows[0].n);
    expect(seen).toBe(0);
  });

  it("migration converte temas de conta existente em áreas", async () => {
    const D = randomUUID();
    await db.query("insert into auth.users (id, email) values ($1, 'd@exemplo.test')", [D]);
    await db.query("insert into public.routine_profiles (user_id, key, name, weekdays) values ($1, 'standard', 'P', '{1}')", [D]);
    const p = (await db.query("select id from public.routine_profiles where user_id = $1", [D])).rows[0].id;
    await db.query(
      "insert into public.routine_blocks (user_id, profile_id, title, start_time, end_time, kind, theme) values ($1, $2, 'Edição', '09:30', '11:00', 'remanejavel_semana', 'edicao'), ($1, $2, 'Estudos', '17:00', '18:00', 'remanejavel_dia', 'estudos')",
      [D, p],
    );
    await db.query("insert into public.tasks (user_id, title, theme) values ($1, 'Bordar', 'artesanato')", [D]);
    const sql = readFileSync(join(migrationsDir, "20261127000002_areas_captura.sql"), "utf8");
    const conversion = sql.slice(sql.indexOf("insert into public.areas (user_id, name, color, legacy_theme, position)\nselect u.user_id"), sql.indexOf("-- ---------- Seed: cria as áreas"));
    await db.query(conversion);
    const blocks = (await db.query("select b.title, a.name from public.routine_blocks b join public.areas a on a.id = b.area_id where b.user_id = $1 order by b.title", [D])).rows;
    const task = (await db.query("select a.name from public.tasks t join public.areas a on a.id = t.area_id where t.user_id = $1", [D])).rows[0].name;
    expect(blocks).toEqual([
      { title: "Edição", name: "Criação de conteúdo" },
      { title: "Estudos", name: "Estudos" },
    ]);
    expect(task).toBe("Artesanato");
  });
});

describe("foco da semana", () => {
  it("um plano por semana (segunda-feira) e por usuária, com RLS", async () => {
    await asUser(USER_A, (c) => c.query("insert into public.week_plans (week_start, note) values ('2026-11-30', 'foco no You Bloom')"), { commit: true });
    await expectSqlError("23514", () => asUser(USER_A, (c) => c.query("insert into public.week_plans (week_start) values ('2026-12-01')")));
    await expectSqlError("23505", () => asUser(USER_A, (c) => c.query("insert into public.week_plans (week_start) values ('2026-11-30')")));
    const seen = await asUser(USER_B, async (c) => (await c.query("select count(*)::int n from public.week_plans")).rows[0].n);
    expect(seen).toBe(0);
  });
});

describe("Etapa 1A — manutenção diária e Execução", () => {
  const q = async <T = Record<string, unknown>>(c: pg.Client, sql: string, params: unknown[] = []) =>
    (await c.query(sql, params)).rows as T[];
  const one = async <T = Record<string, unknown>>(c: pg.Client, sql: string, params: unknown[] = []) => (await q<T>(c, sql, params))[0]!;

  async function task(c: pg.Client, title: string, status = "na_fila") {
    return (await one<{ id: string }>(c, "insert into public.tasks (title, status) values ($1, $2) returning id", [title, status])).id;
  }

  it("manutenção diária devolve tarefas vencidas só uma vez por dia", async () => {
    await asUser(USER_A, async (c) => {
      const id = await task(c, "Tarefa vencida", "agendada");
      expect((await one<{ n: number }>(c, "select public.manutencao_diaria('2026-11-30') n")).n).toBe(1);
      expect((await one<{ status: string }>(c, "select status from public.tasks where id = $1", [id])).status).toBe("na_fila");
      // No mesmo dia, não roda de novo (mesmo que exista outra tarefa vencida).
      await task(c, "Outra vencida", "agendada");
      expect((await one<{ n: number }>(c, "select public.manutencao_diaria('2026-11-30') n")).n).toBe(0);
      // No dia seguinte, roda.
      expect((await one<{ n: number }>(c, "select public.manutencao_diaria('2026-12-01') n")).n).toBe(1);
    });
  });

  it("subpassos: no máximo 12", async () => {
    const steps = JSON.stringify(Array.from({ length: 13 }, (_, i) => ({ text: `passo ${i}`, done: false })));
    await expectSqlError("23514", () => asUser(USER_A, (c) => c.query("insert into public.tasks (title, steps) values ('x', $1::jsonb)", [steps])));
  });

  it("iniciar foco: uma sessão aberta por vez, duração válida e só tarefas próprias", async () => {
    await asUser(USER_A, async (c) => {
      const id = await task(c, "Editar reel do bordado");
      const s = (await one<{ s: string }>(c, "select public.iniciar_sessao_foco($1, 45) s", [id])).s;
      const row = await one<{ ended_at: string | null; planned_min: number }>(c, "select ended_at, planned_min from public.task_sessions where id = $1", [s]);
      expect(row).toEqual({ ended_at: null, planned_min: 45 });
      await expect(c.query("select public.iniciar_sessao_foco($1, 45)", [id])).rejects.toMatchObject({ code: "P0001", message: "Já existe um foco ou bloco em andamento." });
    });
    await asUser(USER_A, async (c) => {
      const id = await task(c, "Outra");
      await expect(c.query("select public.iniciar_sessao_foco($1, 0)", [id])).rejects.toMatchObject({ code: "P0001" });
    });
    const idA = await asUser(USER_A, (c) => task(c, "Só da A"), { commit: true });
    await expectSqlError("P0001", () => asUser(USER_B, (c) => c.query("select public.iniciar_sessao_foco($1, 45)", [idA])));
  });

  it("encerrar foco limita os minutos ao planejado e, se pedido, conclui a tarefa e os encaixes", async () => {
    await asUser(USER_A, async (c) => {
      const id = await task(c, "Bordar flor", "agendada");
      const bloco = (await one<{ id: string }>(c, "select id from public.routine_blocks where accepts_tasks limit 1")).id;
      await c.query(
        `insert into public.scheduled_items (date, start_at, end_at, source, routine_block_id, task_id, title, kind, status)
         values ('2026-12-02', '2026-12-02T12:00:00Z', '2026-12-02T13:00:00Z', 'tarefa', $1, $2, 'Bordar flor', 'remanejavel_dia', 'planejado')`,
        [bloco, id],
      );
      // Sessão "esquecida" aberta há 70 minutos, planejada para 45.
      const s = (
        await one<{ id: string }>(
          c,
          "insert into public.task_sessions (task_id, started_at, planned_min) values ($1, now() - interval '70 minutes', 45) returning id",
          [id],
        )
      ).id;
      await c.query("select public.registrar_interrupcao($1, 'Asta pediu atenção')", [s]);
      expect((await one<{ m: number }>(c, "select public.registrar_sessao_foco($1, 'parei no miolo', true) m", [s])).m).toBe(45);
      const sess = await one<{ minutes: number; notes: string; n: number; dur: number }>(
        c,
        "select minutes, notes, jsonb_array_length(interruptions) n, extract(epoch from ended_at - started_at)::int / 60 dur from public.task_sessions where id = $1",
        [s],
      );
      expect(sess).toEqual({ minutes: 45, notes: "parei no miolo", n: 1, dur: 45 });
      expect((await one<{ status: string }>(c, "select status from public.tasks where id = $1", [id])).status).toBe("concluida");
      expect((await one<{ status: string }>(c, "select status from public.scheduled_items where task_id = $1", [id])).status).toBe("concluido");
      expect((await one<{ outcome: string; actual_min: number }>(c, "select outcome, actual_min from public.execution_records where task_id = $1", [id]))).toEqual({
        outcome: "concluida",
        actual_min: 45,
      });
      // Não encerra duas vezes nem aceita interrupção depois de encerrada.
      await expect(c.query("select public.registrar_sessao_foco($1, null, false)", [s])).rejects.toMatchObject({ code: "P0001" });
    });
  });

  it("encerrar sem concluir mantém a tarefa na fila e conta os minutos reais", async () => {
    await asUser(USER_A, async (c) => {
      const id = await task(c, "Estudar Figma");
      const s = (
        await one<{ id: string }>(c, "insert into public.task_sessions (task_id, started_at, planned_min) values ($1, now() - interval '20 minutes 30 seconds', 45) returning id", [id])
      ).id;
      expect((await one<{ m: number }>(c, "select public.registrar_sessao_foco($1, '', false) m", [s])).m).toBe(20);
      expect((await one<{ status: string }>(c, "select status from public.tasks where id = $1", [id])).status).toBe("na_fila");
      expect((await one<{ notes: string | null }>(c, "select notes from public.task_sessions where id = $1", [s])).notes).toBeNull();
    });
  });

  it("outra usuária não encerra, não anota nem vê a sessão alheia", async () => {
    const s = await asUser(
      USER_A,
      async (c) => {
        const id = await task(c, "Sessão da A");
        return (await one<{ s: string }>(c, "select public.iniciar_sessao_foco($1, 45) s", [id])).s;
      },
      { commit: true },
    );
    await expectSqlError("P0001", () => asUser(USER_B, (c) => c.query("select public.registrar_sessao_foco($1, null, true)", [s])));
    await expectSqlError("P0001", () => asUser(USER_B, (c) => c.query("select public.registrar_interrupcao($1, 'oi')", [s])));
    const seen = await asUser(USER_B, async (c) => (await one<{ n: number }>(c, "select count(*)::int n from public.task_sessions where id = $1", [s])).n);
    expect(seen).toBe(0);
  });
});

describe("Fase 2.1 — rotina por capacidade", () => {
  const one = async <T = Record<string, unknown>>(c: pg.Client, sql: string, params: unknown[] = []) =>
    (await c.query(sql, params)).rows[0] as T;
  const task = async (c: pg.Client, title: string) =>
    (await one<{ id: string }>(c, "insert into public.tasks (title) values ($1) returning id", [title])).id;

  it("rotina flexível: desativa blocos antigos, cria Trabalho seg–sáb e hábitos, sem repetir", async () => {
    // USER_A já tem a rotina-base (testes anteriores). A função roda como dona do banco, como na migration.
    await db.query("select public._aplicar_rotina_flexivel($1)", [USER_A]);
    await db.query("select public._aplicar_rotina_flexivel($1)", [USER_A]);
    await asUser(USER_A, async (c) => {
      const active = await c.query<{ title: string; weekdays: number[]; start_time: string; end_time: string }>(
        "select title, weekdays, start_time::text, end_time::text from public.routine_blocks where active",
      );
      expect(active.rows).toEqual([{ title: "Trabalho", weekdays: [1, 2, 3, 4, 5, 6], start_time: "08:00:00", end_time: "14:00:00" }]);
      const profiles = await c.query<{ key: string; weekdays: number[] }>("select key, weekdays from public.routine_profiles order by key");
      expect(profiles.rows.find((p) => p.key === "semana_flexivel")?.weekdays).toEqual([1, 2, 3, 4, 5, 6, 7]);
      expect(profiles.rows.filter((p) => p.key !== "semana_flexivel").every((p) => p.weekdays.length === 0)).toBe(true);
      const inactive = await one<{ n: number }>(c, "select count(*)::int n from public.routine_blocks where not active");
      expect(inactive.n).toBeGreaterThan(0);
      const habits = await c.query<{ title: string; target_per_week: number }>("select title, target_per_week from public.habits order by position");
      expect(habits.rows).toEqual([
        { title: "Páginas matinais", target_per_week: 5 },
        { title: "Academia / exercício", target_per_week: 3 },
      ]);
    });
    // Ninguém autenticado chama a função de migração.
    await expectSqlError("42501", () => asUser(USER_A, (c) => c.query("select public._aplicar_rotina_flexivel($1)", [USER_A])));
  });

  it("hábitos: uma marcação por dia, só da própria usuária", async () => {
    const habitId = await asUser(
      USER_A,
      async (c) => (await one<{ id: string }>(c, "insert into public.habits (title, target_per_week) values ('Ler', 4) returning id")).id,
      { commit: true },
    );
    await asUser(USER_A, async (c) => {
      await c.query("insert into public.habit_checks (habit_id, date) values ($1, '2026-12-07')", [habitId]);
      await expectSqlError("23505", () => c.query("insert into public.habit_checks (habit_id, date) values ($1, '2026-12-07')", [habitId]));
    });
    await expectSqlError("23514", () => asUser(USER_A, (c) => c.query("insert into public.habits (title, target_per_week) values ('X', 8)")));
    // B não vê o hábito de A nem consegue marcar nele.
    const seen = await asUser(USER_B, async (c) => (await one<{ n: number }>(c, "select count(*)::int n from public.habits where id = $1", [habitId])).n);
    expect(seen).toBe(0);
    await expectSqlError("23503", () => asUser(USER_B, (c) => c.query("insert into public.habit_checks (habit_id, date) values ($1, '2026-12-07')", [habitId])));
  });

  it("capacidade do dia: um nível por data e por usuária", async () => {
    await asUser(USER_A, async (c) => {
      await c.query("insert into public.day_capacity (date, level) values ('2026-12-07', 'leve')");
      await expectSqlError("23505", () => c.query("insert into public.day_capacity (date, level) values ('2026-12-07', 'cheio')"));
    });
    await expectSqlError("23514", () => asUser(USER_A, (c) => c.query("insert into public.day_capacity (date, level) values ('2026-12-08', 'muito')")));
    await asUser(USER_B, (c) => c.query("insert into public.day_capacity (date, level) values ('2026-12-07', 'cheio')"));
  });

  it("plano do dia: horário só com data; compromisso entra na agenda por data", async () => {
    await asUser(USER_A, async (c) => {
      const id = await task(c, "Separar linhas");
      await c.query("update public.tasks set planned_for = '2026-12-07', planned_time = '15:30' where id = $1", [id]);
      await expectSqlError("23514", () => c.query("update public.tasks set planned_for = null where id = $1", [id]));
    });
    await asUser(USER_A, async (c) => {
      await c.query(
        `insert into public.scheduled_items (date, start_at, end_at, source, title, kind, notes)
         values ('2026-12-07', '2026-12-07T18:00:00-03:00', '2026-12-07T19:00:00-03:00', 'compromisso', 'Dentista', 'ancora_fixa', 'levar exame')`,
      );
      await expectSqlError("23514", () =>
        c.query(
          `insert into public.scheduled_items (date, start_at, end_at, source, title, kind)
           values ('2026-12-07', '2026-12-07T18:00:00-03:00', '2026-12-07T19:00:00-03:00', 'outro', 'X', 'ancora_fixa')`,
        ),
      );
    });
  });
});

describe("Entrega 1.5 — notas, ligações e captura", () => {
  const one = async <T = Record<string, unknown>>(c: pg.Client, sql: string, params: unknown[] = []) =>
    (await c.query(sql, params)).rows[0] as T;

  it("triagem: ideia e nota viram notas; arquivar tira da Caixa de entrada", async () => {
    await asUser(USER_A, async (c) => {
      const add = async (text: string) => (await one<{ id: string }>(c, "insert into public.inbox_items (text) values ($1) returning id", [text])).id;
      const a = await add("bastidor com flores secas");
      const b = await add("anotar medidas da gola: 38 cm, folga de 2 cm");
      const d = await add("talvez depois");
      const ideia = (await one<{ id: string }>(c, "select public.triar_item($1, 'ideia', '{}'::jsonb) id", [a])).id;
      const nota = (await one<{ id: string }>(c, "select public.triar_item($1, 'nota', $2::jsonb) id", [b, JSON.stringify({ title: "Medidas da gola" })])).id;
      await c.query("select public.triar_item($1, 'arquivar', '{}'::jsonb)", [d]);
      const notes = (await c.query("select id, kind, title, body from public.notes where id = any($1) order by kind", [[ideia, nota]])).rows;
      expect(notes.map((n) => [n.kind, n.title, n.body])).toEqual([
        ["ideia", "bastidor com flores secas", ""],
        ["nota", "Medidas da gola", "anotar medidas da gola: 38 cm, folga de 2 cm"],
      ]);
      const status = (await c.query("select status, result_type from public.inbox_items where id = any($1) order by text", [[a, b, d]])).rows;
      expect(status).toEqual([
        { status: "triada", result_type: "nota" },
        { status: "triada", result_type: "ideia" },
        { status: "arquivada", result_type: null },
      ]);
    });
  });

  it("ligações: só entre registros próprios, sem duplicar, e somem com o registro", async () => {
    const ids = await asUser(
      USER_A,
      async (c) => {
        const note = (await one<{ id: string }>(c, "insert into public.notes (title, body) values ('Referências de bordado', '# Ideias') returning id")).id;
        const proj = (await one<{ id: string }>(c, "insert into public.projects (name) values ('Coleção de verão') returning id")).id;
        await c.query("insert into public.links (from_type, from_id, to_type, to_id) values ('nota', $1, 'projeto', $2)", [note, proj]);
        // Savepoint: o erro esperado não pode abortar a transação que vai ser gravada.
        await c.query("savepoint dup");
        await expectSqlError("23505", () => c.query("insert into public.links (from_type, from_id, to_type, to_id) values ('nota', $1, 'projeto', $2)", [note, proj]));
        await c.query("rollback to savepoint dup");
        return { note, proj };
      },
      { commit: true },
    );
    // B não liga nada a registros de A (nem vê as ligações).
    await expectSqlError("P0001", () =>
      asUser(USER_B, async (c) => {
        const mine = (await one<{ id: string }>(c, "insert into public.notes (title) values ('minha') returning id")).id;
        await c.query("insert into public.links (from_type, from_id, to_type, to_id) values ('nota', $1, 'projeto', $2)", [mine, ids.proj]);
      }),
    );
    await expectSqlError("23514", () => asUser(USER_A, (c) => c.query("insert into public.links (from_type, from_id, to_type, to_id) values ('nota', $1, 'nota', $1)", [ids.note])));
    const left = await asUser(USER_A, async (c) => {
      await c.query("delete from public.projects where id = $1", [ids.proj]);
      return (await one<{ n: number }>(c, "select count(*)::int n from public.links where from_id = $1", [ids.note])).n;
    });
    expect(left).toBe(0);
    const seen = await asUser(USER_B, async (c) => (await one<{ n: number }>(c, "select count(*)::int n from public.notes where id = $1", [ids.note])).n);
    expect(seen).toBe(0);
  });

  it("notas: tipo e status válidos", async () => {
    await expectSqlError("23514", () => asUser(USER_A, (c) => c.query("insert into public.notes (title, kind) values ('x', 'foto')")));
    await expectSqlError("23514", () => asUser(USER_A, (c) => c.query("insert into public.notes (title) values ('')")));
  });
});

describe("Entregas 1.3 e 1.4 — humor e busca", () => {
  const one = async <T = Record<string, unknown>>(c: pg.Client, sql: string, params: unknown[] = []) =>
    (await c.query(sql, params)).rows[0] as T;

  it("humor: um registro por dia, de 1 a 5, só da própria conta", async () => {
    await asUser(USER_A, async (c) => {
      await c.query("insert into public.mood_logs (date, mood) values ('2026-12-04', 4)");
      await c.query(
        "insert into public.mood_logs (date, mood, note) values ('2026-12-04', 2, 'dormi mal') on conflict (user_id, date) do update set mood = excluded.mood, note = excluded.note",
      );
      const r = await one<{ mood: number; note: string; n: number }>(c, "select mood, note, (select count(*)::int from public.mood_logs) n from public.mood_logs");
      expect(r).toEqual({ mood: 2, note: "dormi mal", n: 1 });
      await c.query("savepoint s");
      await expectSqlError("23514", () => c.query("insert into public.mood_logs (date, mood) values ('2026-12-05', 6)"));
      await c.query("rollback to savepoint s");
    }, { commit: true });
    const seen = await asUser(USER_B, async (c) => (await one<{ n: number }>(c, "select count(*)::int n from public.mood_logs")).n);
    expect(seen).toBe(0);
  });

  it("busca: sem acento, por prefixo e por plural, e só nos registros da conta", async () => {
    await asUser(
      USER_A,
      async (c) => {
        await c.query("insert into public.notes (title, body, kind) values ('Encadernação copta', 'Costura com agulha curva', 'nota')");
        await c.query("insert into public.tasks (title, notes) values ('Comprar linhas de bordado', 'verde-oliva')");
        await c.query("insert into public.projects (name, goal) values ('Clube de Cartas', 'primeira edição em dezembro')");
        await c.query("insert into public.reminders (title, remind_on) values ('Pagar o boleto da gráfica', '2026-12-10')");
      },
      { commit: true },
    );
    const busca = (uid: string, q: string) =>
      asUser(uid, async (c) => (await c.query("select tipo, titulo from public.buscar($1)", [q])).rows as { tipo: string; titulo: string }[]);

    expect(await busca(USER_A, "encadernacao")).toEqual([{ tipo: "nota", titulo: "Encadernação copta" }]);
    expect(await busca(USER_A, "encad")).toEqual([{ tipo: "nota", titulo: "Encadernação copta" }]);
    expect((await busca(USER_A, "linha")).map((r) => r.tipo)).toEqual(["tarefa"]);
    expect((await busca(USER_A, "edicao dezembro")).map((r) => r.tipo)).toEqual(["projeto"]);
    expect((await busca(USER_A, "grafica")).map((r) => r.tipo)).toEqual(["lembrete"]);
    expect(await busca(USER_A, "  ?? ")).toEqual([]);
    expect(await busca(USER_B, "encadernacao")).toEqual([]);
    await expectSqlError("42501", () => asUser(null, (c) => c.query("select * from public.buscar('x')")));
  });
});

describe("Bloco livre (decisão 77)", () => {
  const one = async <T = Record<string, unknown>>(c: pg.Client, sql: string, params: unknown[] = []) =>
    (await c.query(sql, params)).rows[0] as T;
  const task = async (c: pg.Client, title: string) => (await one<{ id: string }>(c, "insert into public.tasks (title) values ($1) returning id", [title])).id;

  // Testes anteriores deixam uma sessão de foco aberta; o bloco precisa começar sem nada em andamento.
  beforeAll(() => asUser(USER_A, (c) => c.query("delete from public.task_sessions where ended_at is null"), { commit: true }));

  it("divide o tempo entre as tarefas, conclui só as marcadas e não conta como foco", async () => {
    await asUser(USER_A, async (c) => {
      const a = await task(c, "Devolver produto");
      const b = await task(c, "Ir ao mercado");
      const z = await task(c, "Passar na farmácia");
      const block = (await one<{ id: string }>(c, "select public.iniciar_bloco_livre($1::uuid[]) id", [[a, b, z]])).id;

      // Nada de foco ou outro bloco junto.
      await c.query("savepoint s");
      await expect(c.query("select public.iniciar_sessao_foco($1, 25)", [a])).rejects.toThrow(/em andamento/);
      await c.query("rollback to savepoint s");
      await expect(c.query("select public.iniciar_bloco_livre($1::uuid[])", [[a]])).rejects.toThrow(/em andamento/);
      await c.query("rollback to savepoint s");

      // Marcada só a primeira e a terceira; feitas precisam ser do bloco.
      await c.query("update public.free_blocks set done_ids = $2::uuid[], started_at = now() - interval '80 minutes' where id = $1", [block, [a, z]]);
      await expect(c.query("update public.free_blocks set done_ids = array[gen_random_uuid()] where id = $1", [block])).rejects.toMatchObject({ code: "23514" });
      await c.query("rollback to savepoint s");
      await c.query("update public.free_blocks set done_ids = $2::uuid[], started_at = now() - interval '80 minutes' where id = $1", [block, [a, z]]);

      expect((await one<{ m: number }>(c, "select public.encerrar_bloco_livre($1, ' fila do mercado ') m", [block])).m).toBe(80);

      const sessions = (await c.query("select task_id, minutes, kind from public.task_sessions where task_id = any($1::uuid[]) order by minutes desc, task_id", [[a, b, z]])).rows as { task_id: string; minutes: number; kind: string }[];
      expect(sessions.map((s) => s.kind)).toEqual(["livre", "livre", "livre"]);
      expect(sessions.reduce((sum, s) => sum + s.minutes, 0)).toBe(80);
      expect(sessions.find((s) => s.task_id === a)?.minutes).toBe(27);

      const status = Object.fromEntries(
        ((await c.query("select id, status from public.tasks where id = any($1::uuid[])", [[a, b, z]])).rows as { id: string; status: string }[]).map((r) => [r.id, r.status]),
      );
      expect(status).toEqual({ [a]: "concluida", [b]: "na_fila", [z]: "concluida" });
      expect((await one<{ notes: string; aberto: boolean }>(c, "select notes, ended_at is null aberto from public.free_blocks where id = $1", [block]))).toEqual({ notes: "fila do mercado", aberto: false });

      // Depois de voltar, o foco libera.
      await c.query("select public.iniciar_sessao_foco($1, 25)", [b]);
    });
  });

  it("valida as tarefas e respeita a conta", async () => {
    await asUser(USER_A, async (c) => {
      await c.query("savepoint s");
      await expect(c.query("select public.iniciar_bloco_livre('{}'::uuid[])")).rejects.toThrow(/1 a 10/);
      await c.query("rollback to savepoint s");
      const done = (await one<{ id: string }>(c, "insert into public.tasks (title, status, completed_at) values ('Feita', 'concluida', now()) returning id")).id;
      await expect(c.query("select public.iniciar_bloco_livre($1::uuid[])", [[done]])).rejects.toThrow(/não foi encontrada/);
    });
    const other = await asUser(USER_A, async (c) => task(c, "Só da A"), { commit: true });
    await expect(asUser(USER_B, (c) => c.query("select public.iniciar_bloco_livre($1::uuid[])", [[other]]))).rejects.toThrow(/não foi encontrada/);
    await expectSqlError("42501", () => asUser(null, (c) => c.query("select public.iniciar_bloco_livre('{}'::uuid[])")));
  });

  it("bloco esquecido aberto conta no máximo 12 horas", async () => {
    await asUser(USER_A, async (c) => {
      const a = await task(c, "Resolver coisas na rua");
      const block = (await one<{ id: string }>(c, "select public.iniciar_bloco_livre($1::uuid[]) id", [[a]])).id;
      await c.query("update public.free_blocks set started_at = now() - interval '30 hours' where id = $1", [block]);
      expect((await one<{ m: number }>(c, "select public.encerrar_bloco_livre($1, null) m", [block])).m).toBe(720);
    });
  });
});

describe("Entrega 1a — horários e cuidados (decisão 78)", () => {
  it("horário padrão em atividade e hábito, horário do dia na ocorrência, e sem tema vira cuidado", async () => {
    await asUser(USER_A, async (c) => {
      const a = (
        await c.query(
          "insert into public.recurring_activities (title, theme, kind, weekdays, duration_min, preferred_time) values ('Tomar banho', 'pessoal', 'remanejavel_semana', '{1,2,3,4,5,6,7}', 30, '19:00') returning id, preferred_time::text t",
        )
      ).rows[0] as { id: string; t: string };
      expect(a.t).toBe("19:00:00");
      await c.query(
        "insert into public.recurring_occurrences (activity_id, original_date, planned_date, status, planned_time) values ($1, '2026-12-07', '2026-12-07', 'pendente', '16:30')",
        [a.id],
      );
      const o = (await c.query("select planned_time::text t from public.recurring_occurrences where activity_id = $1", [a.id])).rows[0] as { t: string };
      expect(o.t).toBe("16:30:00");
      const h = (await c.query("insert into public.habits (title, preferred_time) values ('Ler', '22:00') returning preferred_time::text t")).rows[0] as { t: string };
      expect(h.t).toBe("22:00:00");
    });
  });
});

describe("Entrega 1b — cores (decisão 79)", () => {
  it("áreas e projetos aceitam paleta nova e #rrggbb; recusam o resto", async () => {
    await asUser(USER_A, async (c) => {
      await c.query("insert into public.areas (name, color) values ('Finanças', 'lavanda'), ('Criatividade', '#A1B2C3')");
      await c.query("savepoint s");
      await expectSqlError("23514", () => c.query("insert into public.areas (name, color) values ('X', 'roxo')"));
      await c.query("rollback to savepoint s");
      await expectSqlError("23514", () => c.query("insert into public.areas (name, color) values ('Y', '#abc')"));
      await c.query("rollback to savepoint s");
      const p = (await c.query("insert into public.projects (name) values ('Projeto com cor') returning id, color")).rows[0] as { id: string; color: string | null };
      expect(p.color).toBeNull();
      await c.query("update public.projects set color = 'menta' where id = $1", [p.id]);
      await expectSqlError("23514", () => c.query("update public.projects set color = 'qualquer' where id = $1", [p.id]));
    });
  });
});

describe("Pacote 3 — roda da vida (decisão 81)", () => {
  it("subáreas têm um nível só", async () => {
    await asUser(USER_A, async (c) => {
      const ins = async (name: string, parent: string | null = null) =>
        ((await c.query("insert into public.areas (name, parent_id) values ($1, $2) returning id", [name, parent])).rows[0] as { id: string }).id;
      const mae = await ins("Projetos P3");
      const filha = await ins("You Bloom P3", mae);
      await c.query("savepoint s");
      await expectSqlError("23514", () => ins("Neta P3", filha));
      await c.query("rollback to savepoint s");
      const outra = await ins("Outra P3");
      await expectSqlError("23514", () => c.query("update public.areas set parent_id = $1 where id = $2", [outra, mae]));
    });
  });

  it("notas de 1 a 10, por semana (segunda) ou mês (dia 1), uma por período", async () => {
    await asUser(USER_A, async (c) => {
      const a = ((await c.query("insert into public.areas (name) values ('Saúde P3') returning id")).rows[0] as { id: string }).id;
      await c.query("insert into public.area_scores (area_id, period, period_start, score) values ($1, 'semana', '2026-12-07', 7), ($1, 'mes', '2026-12-01', 10)", [a]);
      for (const bad of [
        ["semana", "2026-12-08", 5],
        ["mes", "2026-12-02", 5],
        ["semana", "2026-12-14", 0],
        ["semana", "2026-12-14", 11],
      ] as const) {
        await c.query("savepoint s");
        await expectSqlError("23514", () => c.query("insert into public.area_scores (area_id, period, period_start, score) values ($1, $2, $3, $4)", [a, ...bad]));
        await c.query("rollback to savepoint s");
      }
      await expectSqlError("23505", () => c.query("insert into public.area_scores (area_id, period, period_start, score) values ($1, 'semana', '2026-12-07', 3)", [a]));
    });
  });

  it("outra conta não vê notas nem plano do mês", async () => {
    await asUser(
      USER_A,
      async (c) => {
        const a = ((await c.query("insert into public.areas (name) values ('Privada P3') returning id")).rows[0] as { id: string }).id;
        await c.query("insert into public.area_scores (area_id, period, period_start, score) values ($1, 'mes', '2026-11-01', 6)", [a]);
        await c.query("insert into public.month_plans (month_start, note) values ('2026-11-01', 'plano')");
      },
      { commit: true },
    );
    await asUser(USER_B, async (c) => {
      expect((await c.query("select count(*)::int n from public.area_scores")).rows[0].n).toBe(0);
      expect((await c.query("select count(*)::int n from public.month_plans")).rows[0].n).toBe(0);
    });
  });

  it("mesclar_area passa tudo para o destino e arquiva a origem", async () => {
    await asUser(USER_A, async (c) => {
      const ins = async (name: string, parent: string | null = null) =>
        ((await c.query("insert into public.areas (name, parent_id) values ($1, $2) returning id", [name, parent])).rows[0] as { id: string }).id;
      const origem = await ins("Hobby M");
      const sub = await ins("Sub M", origem);
      const destino = await ins("Criatividade M");
      await c.query("insert into public.tasks (title, area_id) values ('t1', $1), ('t2', $1)", [origem]);
      await c.query("insert into public.projects (name, area_id) values ('Proj M', $1)", [origem]);
      await c.query("insert into public.habits (title, area_id) values ('Hab M', $1)", [origem]);
      await c.query("insert into public.week_plans (week_start, focus_area_ids) values ('2025-06-02', array[$1::uuid, $2::uuid])", [origem, destino]);
      await c.query("insert into public.area_scores (area_id, period, period_start, score) values ($1, 'mes', '2026-10-01', 4), ($1, 'mes', '2026-09-01', 5), ($2, 'mes', '2026-09-01', 8)", [origem, destino]);

      const n = (await c.query("select public.mesclar_area($1, $2) n", [origem, destino])).rows[0].n as number;
      expect(n).toBe(4);
      expect((await c.query("select count(*)::int n from public.tasks where area_id = $1", [destino])).rows[0].n).toBe(2);
      expect((await c.query("select archived, parent_id from public.areas where id = $1", [origem])).rows[0]).toEqual({ archived: true, parent_id: null });
      expect((await c.query("select parent_id from public.areas where id = $1", [sub])).rows[0].parent_id).toBe(destino);
      expect((await c.query("select focus_area_ids from public.week_plans where week_start = '2025-06-02'")).rows[0].focus_area_ids).toEqual([destino]);
      const scores = (await c.query("select area_id = $1 as no_destino, period_start::text, score from public.area_scores where area_id in ($1, $2) order by period_start, score desc", [destino, origem])).rows;
      expect(scores).toEqual([
        { no_destino: true, period_start: "2026-09-01", score: 8 },
        { no_destino: false, period_start: "2026-09-01", score: 5 },
        { no_destino: true, period_start: "2026-10-01", score: 4 },
      ]);
      await expectSqlError("23514", () => c.query("select public.mesclar_area($1, $1)", [destino]));
    });
  });
});

describe("Projetos de trabalho, Fase 1 — etapas e situação (decisão 83)", () => {
  const one = async <T = Record<string, unknown>>(c: pg.Client, sql: string, params: unknown[] = []) =>
    (await c.query(sql, params)).rows[0] as T;
  const task = async (c: pg.Client, title: string, extra = "") =>
    (await one<{ id: string }>(c, `insert into public.tasks (title${extra ? ", status" : ""}) values ($1${extra ? ", $2" : ""}) returning id`, extra ? [title, extra] : [title])).id;
  const sit = async (c: pg.Client, id: string) => one<{ status: string; follow_up_status: string; done: boolean }>(c, "select status, follow_up_status, completed_at is not null done from public.tasks where id = $1", [id]);

  it("tarefa nova começa não iniciada; criada concluída vira situação concluída", async () => {
    await asUser(USER_A, async (c) => {
      expect(await sit(c, await task(c, "Nova F1"))).toEqual({ status: "na_fila", follow_up_status: "nao_iniciada", done: false });
      expect((await sit(c, await task(c, "Já feita F1", "concluida"))).follow_up_status).toBe("concluida");
    });
  });

  it("concluir por qualquer caminho deixa as duas coisas coerentes, e desmarcar volta", async () => {
    await asUser(USER_A, async (c) => {
      const a = await task(c, "Coerência F1");
      await c.query("update public.tasks set follow_up_status = 'aguardando', waiting_for = 'contadora', waiting_since = '2026-12-16' where id = $1", [a]);
      await c.query("update public.tasks set status = 'concluida', completed_at = now() where id = $1", [a]);
      expect(await sit(c, a)).toEqual({ status: "concluida", follow_up_status: "concluida", done: true });
      await c.query("update public.tasks set status = 'na_fila', completed_at = null where id = $1", [a]);
      expect(await sit(c, a)).toEqual({ status: "na_fila", follow_up_status: "nao_iniciada", done: false });

      // Pela situação: concluída marca a tarefa; sair de concluída devolve à fila.
      await c.query("update public.tasks set follow_up_status = 'concluida' where id = $1", [a]);
      expect(await sit(c, a)).toEqual({ status: "concluida", follow_up_status: "concluida", done: true });
      await c.query("update public.tasks set follow_up_status = 'em_andamento' where id = $1", [a]);
      expect(await sit(c, a)).toEqual({ status: "na_fila", follow_up_status: "em_andamento", done: false });

      // Fechar sessão de foco concluindo também passa pelo gatilho.
      await c.query("delete from public.task_sessions where ended_at is null");
      await c.query("delete from public.free_blocks where ended_at is null");
      const s = (await one<{ id: string }>(c, "select public.iniciar_sessao_foco($1, 25) id", [a])).id;
      await c.query("select public.registrar_sessao_foco($1, null, true)", [s]);
      expect((await sit(c, a)).follow_up_status).toBe("concluida");
    });
  });

  it("aguardando pede quem e desde quando; campos novos têm limites", async () => {
    await asUser(USER_A, async (c) => {
      const a = await task(c, "Aguardando F1");
      await c.query("savepoint s");
      await expectSqlError("23514", () => c.query("update public.tasks set follow_up_status = 'aguardando' where id = $1", [a]));
      await c.query("rollback to savepoint s");
      await expectSqlError("23514", () => c.query("update public.tasks set wait_days = 400 where id = $1", [a]));
      await c.query("rollback to savepoint s");
      await expectSqlError("23514", () => c.query("update public.tasks set follow_up_status = 'pausada' where id = $1", [a]));
      await c.query("rollback to savepoint s");
      await c.query(
        "update public.tasks set follow_up_status = 'aguardando', waiting_for = 'contadora', waiting_since = '2026-12-16', follow_up_on = '2026-12-18', next_action = 'Mandar e-mail', done_criteria = 'Guia paga', wait_days = 2, start_on = '2026-12-16' where id = $1",
        [a],
      );
      expect((await one(c, "select follow_up_on::text, wait_days from public.tasks where id = $1", [a]))).toEqual({ follow_up_on: "2026-12-18", wait_days: 2 });
    });
  });

  it("etapas: marcar uma deixa a tarefa em andamento; apagar a tarefa apaga as etapas", async () => {
    await asUser(USER_A, async (c) => {
      const a = await task(c, "Com etapas F1");
      await c.query("insert into public.task_steps (task_id, title, estimated_min, position) values ($1, 'um', 30, 0), ($1, 'dois', null, 1), ($1, 'três', 15, 2)", [a]);
      expect((await sit(c, a)).follow_up_status).toBe("nao_iniciada");
      await c.query("update public.task_steps set done = true where task_id = $1 and position < 2", [a]);
      expect((await sit(c, a)).follow_up_status).toBe("em_andamento");
      expect((await one(c, "select count(*) filter (where done)::int feitas, count(*)::int total from public.task_steps where task_id = $1", [a]))).toEqual({ feitas: 2, total: 3 });
      // Etapa não conclui a tarefa sozinha.
      await c.query("update public.task_steps set done = true where task_id = $1", [a]);
      expect((await sit(c, a)).status).toBe("na_fila");
      await c.query("delete from public.tasks where id = $1", [a]);
      expect((await one<{ n: number }>(c, "select count(*)::int n from public.task_steps where task_id = $1", [a])).n).toBe(0);
    });
  });

  it("etapas são da conta: outra conta não vê nem pendura etapa em tarefa alheia", async () => {
    const a = await asUser(
      USER_A,
      async (c) => {
        const id = await task(c, "Privada F1");
        await c.query("insert into public.task_steps (task_id, title) values ($1, 'segredo')", [id]);
        return id;
      },
      { commit: true },
    );
    await asUser(USER_B, async (c) => {
      expect((await one<{ n: number }>(c, "select count(*)::int n from public.task_steps")).n).toBe(0);
      await expect(c.query("insert into public.task_steps (task_id, title) values ($1, 'invasão')", [a])).rejects.toMatchObject({ code: "23503" });
    });
  });

  it("o script de desfazer roda e deixa o resto como antes", async () => {
    const down = readFileSync(join(root, "supabase", "rollback", "20261216000001_etapas_situacao.down.sql"), "utf8");
    await db.query("begin");
    try {
      await db.query(down);
      const cols = (await db.query("select column_name from information_schema.columns where table_schema = 'public' and table_name = 'tasks' and column_name in ('follow_up_status', 'status')")).rows.map((r) => r.column_name);
      expect(cols).toEqual(["status"]);
      expect((await db.query("select to_regclass('public.task_steps') t")).rows[0].t).toBeNull();
    } finally {
      await db.query("rollback");
    }
  });
});

describe("Projetos de trabalho, Fase 2 — dependências (decisão 83)", () => {
  const one = async <T = Record<string, unknown>>(c: pg.Client, sql: string, params: unknown[] = []) =>
    (await c.query(sql, params)).rows[0] as T;
  const task = async (c: pg.Client, title: string) =>
    (await one<{ id: string }>(c, "insert into public.tasks (title) values ($1) returning id", [title])).id;
  const dep = (c: pg.Client, a: string, b: string) =>
    c.query("insert into public.task_dependencies (task_id, depends_on_id) values ($1, $2)", [a, b]);
  const released = async (c: pg.Client, id: string) =>
    (await one<{ r: boolean }>(c, "select released_at is not null r from public.tasks where id = $1", [id])).r;

  it("várias dependências; libera só quando a última é concluída ou cancelada; reabrir tira o aviso", async () => {
    await asUser(USER_A, async (c) => {
      const a = await task(c, "Depende F2");
      const b = await task(c, "Antes 1 F2");
      const d = await task(c, "Antes 2 F2");
      await dep(c, a, b);
      await dep(c, a, d);
      await c.query("update public.tasks set status = 'concluida', completed_at = now() where id = $1", [b]);
      expect(await released(c, a)).toBe(false);
      await c.query("update public.tasks set status = 'cancelada' where id = $1", [d]);
      expect(await released(c, a)).toBe(true);
      await c.query("update public.tasks set status = 'na_fila', completed_at = null where id = $1", [b]);
      expect(await released(c, a)).toBe(false);
      // Apagar a tarefa de que se depende apaga a ligação.
      await c.query("delete from public.tasks where id = $1", [b]);
      expect((await one<{ n: number }>(c, "select count(*)::int n from public.task_dependencies where task_id = $1", [a])).n).toBe(1);
    });
  });

  it("recusa ciclo direto, indireto e depender de si mesma", async () => {
    await asUser(USER_A, async (c) => {
      const a = await task(c, "Ciclo A");
      const b = await task(c, "Ciclo B");
      const d = await task(c, "Ciclo C");
      await dep(c, a, b);
      await dep(c, b, d);
      await c.query("savepoint s");
      await expectSqlError("23514", () => dep(c, b, a));
      await c.query("rollback to savepoint s");
      await expectSqlError("23514", () => dep(c, d, a));
      await c.query("rollback to savepoint s");
      await expectSqlError("23514", () => dep(c, a, a));
      await c.query("rollback to savepoint s");
      await dep(c, d, await task(c, "Ciclo D"));
    });
  });

  it("dependências são da conta: outra conta não vê nem liga tarefa alheia", async () => {
    const a = await asUser(USER_A, async (c) => {
      const x = await task(c, "Privada F2");
      await dep(c, x, await task(c, "Privada F2 antes"));
      return x;
    }, { commit: true });
    await asUser(USER_B, async (c) => {
      expect((await one<{ n: number }>(c, "select count(*)::int n from public.task_dependencies")).n).toBe(0);
      const mine = await task(c, "Minha F2");
      await expect(dep(c, mine, a)).rejects.toMatchObject({ code: "23503" });
    });
  });

  it("o script de desfazer roda e deixa o resto como antes", async () => {
    const down = readFileSync(join(root, "supabase", "rollback", "20261218000001_dependencias.down.sql"), "utf8");
    await db.query("begin");
    try {
      await db.query(down);
      expect((await db.query("select to_regclass('public.task_dependencies') t")).rows[0].t).toBeNull();
      expect((await db.query("select count(*)::int n from information_schema.columns where table_name = 'tasks' and column_name = 'released_at'")).rows[0].n).toBe(0);
      expect((await db.query("select to_regclass('public.task_steps') t")).rows[0].t).not.toBeNull();
    } finally {
      await db.query("rollback");
    }
  });
});

describe("Projetos de trabalho, Fase 3 — chaves de importação (decisão 83)", () => {
  it("chave é única por conta, mas duas contas podem usar a mesma", async () => {
    await asUser(USER_A, async (c) => {
      await c.query("insert into public.tasks (title, import_key) values ('Importada', 'SONIC-A1')");
      await c.query("savepoint s");
      await expectSqlError("23505", () => c.query("insert into public.tasks (title, import_key) values ('Outra', 'SONIC-A1')"));
      await c.query("rollback to savepoint s");
      await c.query("insert into public.tasks (title) values ('Sem chave'), ('Sem chave 2')");
      await c.query("insert into public.projects (name, import_key) values ('Projeto importado F3', 'SONIC-A')");
    }, { commit: true });
    await asUser(USER_B, async (c) => {
      await c.query("insert into public.tasks (title, import_key) values ('Da B', 'SONIC-A1')");
      await c.query("insert into public.projects (name, import_key) values ('Projeto da B', 'SONIC-A')");
    });
  });

  it("o script de desfazer roda", async () => {
    const down = readFileSync(join(root, "supabase", "rollback", "20261218000002_importacao.down.sql"), "utf8");
    await db.query("begin");
    try {
      await db.query(down);
      expect((await db.query("select count(*)::int n from information_schema.columns where table_schema = 'public' and column_name = 'import_key'")).rows[0].n).toBe(0);
    } finally {
      await db.query("rollback");
    }
  });
});
