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
  it("criam as 11 tabelas do núcleo com RLS ativo", async () => {
    const { rows } = await db.query<{ relname: string; relrowsecurity: boolean }>(
      `select c.relname, c.relrowsecurity
         from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind = 'r' order by c.relname`,
    );
    expect(rows.map((r) => r.relname)).toEqual([
      "execution_records",
      "integrations",
      "planning_proposals",
      "recurring_activities",
      "recurring_occurrences",
      "routine_blocks",
      "routine_profiles",
      "scheduled_items",
      "task_sessions",
      "tasks",
      "user_preferences",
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
          "select id, profile_id, title, weekdays, start_time, end_time, kind, theme, energy_level, accepts_tasks, active, notes from public.routine_blocks",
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
