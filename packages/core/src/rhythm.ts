import type { CalendarDate } from "@core/day";

export const RHYTHM_KINDS = ["sweep", "close", "review"] as const;

export type RhythmKind = (typeof RHYTHM_KINDS)[number];

export interface RhythmEvent {
  id: string;
  workspaceId: string;
  kind: RhythmKind;
  day: CalendarDate;
  at: number;
  stats: Record<string, unknown>;
  createdAt: number;
  updatedAt: number;
}
