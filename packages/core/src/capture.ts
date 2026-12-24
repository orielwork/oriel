import { DAY_MS } from "@core/day";
import { type Transition, type TransitionTable, transition } from "@core/transition";

export const CAPTURE_SOURCES = ["http", "share", "interruption"] as const;

export const CAPTURE_VIEWS = ["inbox", "older", "processed", "deleted"] as const;

export type CaptureView = (typeof CAPTURE_VIEWS)[number];

export type CaptureState = "unprocessed" | "processed";

export type CaptureAction = "process" | "reopen";

export interface Capture {
  id: string;
  workspaceId: string;
  title: string | null;
  text: string;
  source: string;
  payload: unknown;
  payloadExpiresAt: number | null;
  processedAt: number | null;
  deletedAt: number | null;
  deletionToken: string | null;
  createdAt: number;
  updatedAt: number;
}

const CAPTURE_TRANSITIONS = {
  unprocessed: { process: "processed" },
  processed: { reopen: "unprocessed" },
} as const satisfies TransitionTable<CaptureState, CaptureAction>;

export function captureState(capture: Pick<Capture, "processedAt">): CaptureState {
  return capture.processedAt === null ? "unprocessed" : "processed";
}

export function captureTransition(
  from: CaptureState,
  action: CaptureAction,
): Transition<CaptureState> {
  return transition(CAPTURE_TRANSITIONS, from, action);
}

export function olderCutoff(at: number, olderAfterDays: number): number {
  return at - olderAfterDays * DAY_MS;
}

export function isInInbox(
  capture: Pick<Capture, "processedAt" | "createdAt">,
  cutoff: number,
): boolean {
  return capture.processedAt === null && capture.createdAt >= cutoff;
}

export function isInOlder(
  capture: Pick<Capture, "processedAt" | "createdAt">,
  cutoff: number,
): boolean {
  return capture.processedAt === null && capture.createdAt < cutoff;
}
