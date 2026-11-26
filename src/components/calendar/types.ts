import type { DayPlanView } from "@/components/day/types";
import type { AreaColor, BlockKind, EnergyLevel, Theme, Weekday } from "@/lib/scheduler/types";

export interface AreaView {
  id: string;
  name: string;
  color: AreaColor;
  icon: string | null;
}

/** Bloco serializável enviado do servidor para os componentes de cliente. */
export interface BlockView {
  id: string;
  profileId: string;
  title: string;
  weekdays: Weekday[] | null;
  /** Dias em que o bloco realmente vale (segundo o perfil). */
  appliesTo: Weekday[];
  start: number;
  end: number;
  kind: BlockKind;
  theme: Theme | null;
  areaId: string | null;
  area: AreaView | null;
  energyLevel: EnergyLevel | null;
  acceptsTasks: boolean;
  active: boolean;
  notes: string | null;
  isHabit: boolean;
}

export interface ProfileView {
  id: string;
  key: string;
  name: string;
  weekdays: Weekday[];
}

export interface DayColumnView {
  date: string;
  weekday: Weekday;
  profile: ProfileView | null;
  isToday: boolean;
  blocks: BlockView[];
  /** Conteúdo da data (atividades, encaixes). */
  plan?: DayPlanView;
}

/** Valores iniciais para criar um bloco novo. */
export interface NewBlockDraft {
  profileId: string;
  weekdays: Weekday[] | null;
  start: number;
  end: number;
}
