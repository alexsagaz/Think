/** Contexto mínimo enviado à IA (decisão 82): só nomes de áreas e projetos e a data de hoje. */

export interface AiArea {
  id: string;
  name: string;
  parentName: string | null;
}

export interface AiProject {
  id: string;
  name: string;
  areaName: string | null;
}

export interface AiContext {
  today: string;
  weekday: string;
  areas: AiArea[];
  projects: AiProject[];
}

/** Lista legível para o prompt; ids entre colchetes para a IA devolver. */
export function contextText(c: AiContext): string {
  const areas = c.areas.length ? c.areas.map((a) => `- [${a.id}] ${a.name}${a.parentName ? ` (dentro de ${a.parentName})` : ""}`).join("\n") : "- (nenhuma)";
  const projects = c.projects.length ? c.projects.map((p) => `- [${p.id}] ${p.name}${p.areaName ? ` (área ${p.areaName})` : ""}`).join("\n") : "- (nenhum)";
  return `Hoje é ${c.weekday}, ${c.today} (fuso America/Sao_Paulo).\n\nÁreas:\n${areas}\n\nProjetos ativos:\n${projects}`;
}

/** Enum de ids para o schema; com lista vazia, só `null` é possível. */
export function idsOf(list: readonly { id: string }[]): [string, ...string[]] | null {
  return list.length ? (list.map((x) => x.id) as [string, ...string[]]) : null;
}
