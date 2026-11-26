import type { Weekday } from "@/lib/scheduler/types";

export interface ConflictView {
  weekday: Weekday;
  otherTitle: string;
  otherRange: string;
  overlap: string;
}

export type ActionResult =
  | { ok: true; message?: string }
  | { ok: false; error: string; fieldErrors?: Record<string, string>; conflicts?: undefined; warnings?: undefined }
  | { ok: false; conflicts: ConflictView[]; error?: undefined; warnings?: undefined; fieldErrors?: undefined }
  | { ok: false; warnings: string[]; error?: undefined; conflicts?: undefined; fieldErrors?: undefined };
