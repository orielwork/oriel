import type { components } from "@/api/schema";

export type TaskChanges = components["schemas"]["TaskChanges"];

// A calendar date, and a real one: "2026-02-31" parses as March and would plan the wrong day.
export function isCalendarDate(value: string | null): value is string {
  if (value === null || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}
