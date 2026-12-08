import type { Metadata } from "next";
import { RoutineEditor } from "@/components/routines/routine-editor";
import { CapacitySettingsForm, HabitsManager, HouseManager } from "@/components/routines/flex-config";
import { WeekdayAssignment } from "@/components/routines/weekday-assignment";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { getAppContext } from "@/lib/app-context";
import { AreasManager } from "@/components/areas/areas-manager";
import { toAreaView, toBlockView, toProfileView } from "@/lib/calendar/views";
import { listHabits, loadCapacitySettings } from "@/lib/db/flex";
import { casaAreaId, loadPreferences, loadRecurring, loadRoutine } from "@/lib/db/routine";
import { ENERGY_LABEL, formatWeekdayList, WEEKDAY_SHORT } from "@/lib/labels";
import { timed } from "@/lib/perf/timing";
import { findRoutineConflicts, weekdayAssignmentIssues } from "@/lib/scheduler/routine";
import { formatHHMM } from "@/lib/scheduler/time";

export const metadata: Metadata = { title: "Rotina" };

export default async function RotinasPage() {
  const ctx = await getAppContext();
  if (ctx.status !== "ok") return null;

  const [routine, recurring, preferences, settings, habits] = await timed("rotinas", () =>
    Promise.all([loadRoutine(ctx.db), loadRecurring(ctx.db), loadPreferences(ctx.db), loadCapacitySettings(ctx.db), listHabits(ctx.db)]),
  );
  const conflicts = findRoutineConflicts(routine);
  const issues = weekdayAssignmentIssues(routine.profiles);
  const titleOf = (id: string) => routine.blocks.find((b) => b.id === id)?.title ?? "?";
  const areas = (routine.areas ?? []).filter((a) => !a.archived).map(toAreaView);
  // Perfis em uso (com dias) mostram as âncoras; os antigos, sem dias, ficam guardados mais abaixo (decisão 70).
  const inUse = routine.profiles.filter((p) => p.weekdays.length > 0);
  const old = routine.profiles.filter((p) => p.weekdays.length === 0);
  const blocksOf = (ids: Set<string>) => routine.blocks.filter((b) => ids.has(b.profileId)).map((b) => toBlockView(b, routine));

  return (
    <div className="mx-auto grid max-w-4xl grid-cols-[minmax(0,1fr)] gap-8">
      <div>
        <h1 className="text-3xl">Rotina</h1>
        <p className="text-sm text-muted-foreground">
          Sem horários fixos além das âncoras. O dia se organiza por capacidade, hábitos com meta semanal e casa quando vence.
        </p>
      </div>

      {(conflicts.length > 0 || issues.missing.length > 0) && (
        <Alert>
          <AlertTitle>Pontos de atenção na rotina</AlertTitle>
          <AlertDescription>
            <ul className="list-disc pl-4">
              {issues.missing.length > 0 && <li>Dias sem perfil: {formatWeekdayList(issues.missing)}.</li>}
              {conflicts.map((c, i) => (
                <li key={i}>
                  {WEEKDAY_SHORT[c.weekday]}: “{titleOf(c.blockId)}” sobrepõe “{titleOf(c.otherBlockId)}” ({formatHHMM(c.start)}–
                  {formatHHMM(c.end)}).
                </li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}

      <section aria-labelledby="capacidade" className="grid grid-cols-[minmax(0,1fr)] gap-3">
        <div>
          <h2 id="capacidade" className="text-xl">Capacidade</h2>
          <p className="text-sm text-muted-foreground">Quanto de tarefa cabe num dia leve, normal ou cheio.</p>
        </div>
        <CapacitySettingsForm settings={settings} />
      </section>

      <section id="habitos" aria-labelledby="habitos-t" className="grid grid-cols-[minmax(0,1fr)] scroll-mt-20 gap-3">
        <div>
          <h2 id="habitos-t" className="text-xl">Hábitos</h2>
          <p className="text-sm text-muted-foreground">Metas da semana, sem horário. Marque no Hoje em qualquer dia.</p>
        </div>
        <HabitsManager habits={habits} areas={areas} />
      </section>

      <section aria-labelledby="ancoras" className="grid grid-cols-[minmax(0,1fr)] gap-3">
        <div>
          <h2 id="ancoras" className="text-xl">Âncoras fixas</h2>
          <p className="text-sm text-muted-foreground">
            Só o que tem hora marcada toda semana (hoje, o trabalho). Compromissos de um dia só você cria no Hoje.
          </p>
        </div>
        <RoutineEditor profiles={inUse.map(toProfileView)} blocks={blocksOf(new Set(inUse.map((p) => p.id)))} areas={areas} />
      </section>

      <section aria-labelledby="casa-cfg" className="grid grid-cols-[minmax(0,1fr)] gap-3">
        <div>
          <h2 id="casa-cfg" className="text-xl">Casa e cuidados</h2>
          <p className="text-sm text-muted-foreground">Cada item aparece no Hoje nos dias marcados, no horário de costume se tiver um. Atrasou? Aparece uma vez só, sem acumular.</p>
        </div>
        <HouseManager activities={recurring} areas={areas} defaultAreaId={casaAreaId(routine.areas ?? [])} />
      </section>

      <section aria-labelledby="areas" className="grid grid-cols-[minmax(0,1fr)] gap-3">
        <div>
          <h2 id="areas" className="text-xl">Áreas da vida</h2>
          <p className="text-sm text-muted-foreground">Etiquetas para organizar tarefas, projetos, hábitos e ideias.</p>
        </div>
        <AreasManager areas={routine.areas ?? []} />
      </section>

      <details className="rounded-3xl bg-soft p-4">
        <summary className="cursor-pointer font-semibold">Rotina antiga em blocos (desativada)</summary>
        <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-6">
          <p className="text-sm text-muted-foreground">
            Os blocos de antes continuam guardados, desligados, e os perfis antigos ficaram sem dias. Para voltar, atribua os dias a um perfil antigo e
            reative os blocos.
          </p>
          <section aria-labelledby="dias" className="grid gap-3">
            <h3 id="dias" className="font-semibold">Perfil de cada dia</h3>
            <WeekdayAssignment profiles={routine.profiles.map(toProfileView)} />
          </section>
          {old.length > 0 && (
            <section aria-labelledby="blocos-antigos" className="grid gap-3">
              <h3 id="blocos-antigos" className="font-semibold">Blocos dos perfis antigos</h3>
              <RoutineEditor profiles={old.map(toProfileView)} blocks={blocksOf(new Set(old.map((p) => p.id)))} areas={areas} />
            </section>
          )}
          {preferences && (
            <section aria-labelledby="energia" className="grid gap-3">
              <h3 id="energia" className="font-semibold">Curva de energia</h3>
              <p className="text-sm text-muted-foreground">Usada pelo encaixe em blocos (modelo antigo).</p>
              <ol className="flex flex-wrap gap-2 text-sm">
                {preferences.energyCurve.map((band) => (
                  <li key={band.start} className="rounded-xl bg-card px-2.5 py-1.5">
                    <span className="tabular-nums">
                      {formatHHMM(band.start)}–{formatHHMM(band.end)}
                    </span>{" "}
                    · {ENERGY_LABEL[band.level]}
                  </li>
                ))}
              </ol>
            </section>
          )}
        </div>
      </details>
    </div>
  );
}
