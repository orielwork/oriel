import { DAY_MS } from "@core/day";
import { type Transition, type TransitionTable, transition } from "@core/transition";

export const ITEM_SOURCES = ["http", "share", "interruption"] as const;

export const ITEM_OUTCOMES = ["task", "reference", "discarded", "done_now"] as const;

export type ItemOutcome = (typeof ITEM_OUTCOMES)[number];

export type ItemState = "inbox" | ItemOutcome;

export type ItemAction = ItemOutcome | "reopen";

export const ITEM_VIEWS = ["inbox", "archive"] as const;

export type ItemView = (typeof ITEM_VIEWS)[number];

export interface Item {
  id: string;
  workspaceId: string;
  text: string;
  source: string;
  payload: unknown;
  payloadExpiresAt: number | null;
  outcome: ItemOutcome | null;
  processedAt: number | null;
  deletedAt: number | null;
  deletionToken: string | null;
  createdAt: number;
  updatedAt: number;
}

const ITEM_TRANSITIONS = {
  inbox: {
    task: "task",
    reference: "reference",
    discarded: "discarded",
    done_now: "done_now",
  },
  task: {},
  reference: { reopen: "inbox" },
  discarded: { reopen: "inbox" },
  done_now: { reopen: "inbox" },
} as const satisfies TransitionTable<ItemState, ItemAction>;

export function itemState(item: Pick<Item, "outcome">): ItemState {
  return item.outcome ?? "inbox";
}

export function itemTransition(from: ItemState, action: ItemAction): Transition<ItemState> {
  return transition(ITEM_TRANSITIONS, from, action);
}

export function archiveCutoff(at: number, archiveAfterDays: number): number {
  return at - archiveAfterDays * DAY_MS;
}

export function isInInbox(item: Pick<Item, "outcome" | "createdAt">, cutoff: number): boolean {
  return item.outcome === null && item.createdAt >= cutoff;
}

export function isInArchive(item: Pick<Item, "outcome" | "createdAt">, cutoff: number): boolean {
  return item.outcome === "reference" || (item.outcome === null && item.createdAt < cutoff);
}
