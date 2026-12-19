import { DAY_MS } from "@core/day";
import { type Transition, type TransitionTable, transition } from "@core/transition";

export const ITEM_SOURCES = ["http", "share", "interruption"] as const;

export type ItemSource = (typeof ITEM_SOURCES)[number];

export const ITEM_OUTCOMES = ["task", "reference", "discarded", "done_now"] as const;

export type ItemOutcome = (typeof ITEM_OUTCOMES)[number];

/** An item with no outcome is in the inbox. */
export type ItemState = "inbox" | ItemOutcome;

export type ItemAction = ItemOutcome | "reopen";

export const ITEM_VIEWS = ["inbox", "attic"] as const;

export type ItemView = (typeof ITEM_VIEWS)[number];

export interface Item {
  id: string;
  workspaceId: string;
  text: string;
  url: string | null;
  source: ItemSource;
  payload: unknown;
  outcome: ItemOutcome | null;
  processedAt: number | null;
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
  done_now: {},
} as const satisfies TransitionTable<ItemState, ItemAction>;

export function itemState(item: Pick<Item, "outcome">): ItemState {
  return item.outcome ?? "inbox";
}

export function itemTransition(from: ItemState, action: ItemAction): Transition<ItemState> {
  return transition(ITEM_TRANSITIONS, from, action);
}

/**
 * The instant before which an unprocessed item drops out of the inbox. An instant
 * rather than a workspace day, so one comparison answers it in SQL too.
 */
export function atticCutoff(at: number, atticAfterDays: number): number {
  return at - atticAfterDays * DAY_MS;
}

export function isInInbox(item: Pick<Item, "outcome" | "createdAt">, cutoff: number): boolean {
  return item.outcome === null && item.createdAt >= cutoff;
}

export function isInAttic(item: Pick<Item, "outcome" | "createdAt">, cutoff: number): boolean {
  return item.outcome === "reference" || (item.outcome === null && item.createdAt < cutoff);
}
