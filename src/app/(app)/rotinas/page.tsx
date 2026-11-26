import type { Metadata } from "next";
import { RoutineEditor } from "@/components/routines/routine-editor";
import { WeekdayAssignment } from "@/components/routines/weekday-assignment";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { getAppContext } from "@/lib/app-context";
import { AreasManager } from "@/components/areas/areas-manager";
import { toAreaView, toBlockView, toProfileView } from "@/lib/calendar/views";
import { loadPreferences, loadRecurring, loadRoutine } from "@/lib/db/routine";
import { ENERGY_LABEL, formatWeekdayList, KIND_LABEL, WEEKDAY_SHORT } from "@/lib/labels";
import { findRoutineConflicts, weekdayAssignmentIssues } from "@/lib/scheduler/routine";
import { formatHHMM } from "@/lib/scheduler/time";

export const metadata: Metadata = { title: "Rotinas" };

export default async function RotinasPage() {
  const ctx = await getAppContext();
  if (ctx.status !== "ok") return null;

  const [routine, recurring, preferences] = await Promise.all([
    loadRoutine(ctx.db),
    loadRecurring(ctx.db),
    loadPreferences(ctx.db),
  ]);
  const conflicts = findRoutineConflicts(routine);
  const issues = weekdayAssignmentIssues(routine.profiles);
  const titleOf = (id: string) => routine.blocks.find((b) => b.id === id)?.title ?? "?";

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-8">
      <div>
        <h1 className="text-3xl">Rotinas e blocos</h1>
        <p className="text-sm text-muted-foreground">Modelo semanal: perfis, dias de cada perfil e blocos.</p>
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

      <section aria-labelledby="dias" className="grid gap-3">
        <h2 id="dias" className="font-medium">
          Perfil de cada dia
        </h2>
        <WeekdayAssignment profiles={routine.profiles.map(toProfileView)} />
      </section>

      <section aria-labelledby="blocos" className="grid gap-3">
        <h2 id="blocos" className="font-medium">
          Blocos por perfil
        </h2>
        <RoutineEditor
          profiles={routine.profiles.map(toProfileView)}
          blocks={routine.blocks.map((b) => toBlockView(b, routine))}
          areas={(routine.areas ?? []).filter((a) => !a.archived).map(toAreaView)}
        />
      </section>

      <section aria-labelledby="areas" className="grid grid-cols-[minmax(0,1fr)] gap-3">
        <div>
          <h2 id="areas" className="text-xl">Áreas da vida</h2>
          <p className="text-sm text-muted-foreground">Etiquetas para organizar blocos, tarefas, projetos e ideias.</p>
        </div>
        <AreasManager areas={routine.areas ?? []} />
      </section>

      <section aria-labelledby="recorrencias" className="grid gap-3">
        <div>
          <h2 id="recorrencias" className="font-medium">
            Atividades recorrentes
          </h2>
          <p className="text-sm text-muted-foreground">
            Somente leitura nesta fase. A geração das ocorrências na agenda e a edição chegam na Fase 2.
          </p>
        </div>
        <div className="overflow-x-auto rounded-lg border bg-card">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr className="border-b">
                <th className="px-3 py-2 font-medium">Atividade</th>
                <th className="px-3 py-2 font-medium">Dias preferidos</th>
                <th className="px-3 py-2 font-medium">Duração</th>
                <th className="px-3 py-2 font-medium">Energia</th>
                <th className="px-3 py-2 font-medium">Tipo</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {recurring.map((r) => (
                <tr key={r.id}>
                  <td className="px-3 py-2">
                    <div className="font-medium">{r.title}</div>
                    {r.notes && <div className="text-xs text-muted-foreground">{r.notes}</div>}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    {r.weekdays.length ? formatWeekdayList(r.weekdays) : "—"}
                    {r.targetIntervalDays ? ` · a cada ~${r.targetIntervalDays} dias` : ""}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">{r.durationMin} min</td>
                  <td className="px-3 py-2 whitespace-nowrap">{r.energyLevel ? ENERGY_LABEL[r.energyLevel] : "—"}</td>
                  <td className="px-3 py-2 whitespace-nowrap">{KIND_LABEL[r.kind]}</td>
                </tr>
              ))}
              {recurring.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-3 py-4 text-muted-foreground">
                    Nenhuma atividade recorrente.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {preferences && (
        <section aria-labelledby="energia" className="grid gap-3">
          <div>
            <h2 id="energia" className="font-medium">
              Curva de energia
            </h2>
            <p className="text-sm text-muted-foreground">
              Energia disponível por horário, usada pelo motor de planejamento (Fase 2). A edição chega junto com o motor.
            </p>
          </div>
          <ol className="flex flex-wrap gap-2 text-sm">
            {preferences.energyCurve.map((band) => (
              <li key={band.start} className="rounded-md border bg-card px-2.5 py-1.5">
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
  );
}
