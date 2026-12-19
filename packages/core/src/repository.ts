import type { CalendarDate } from "@core/day";
import type { Item, ItemOutcome, ItemView } from "@core/item";
import type { Task } from "@core/task";
import type { Workspace } from "@core/workspace";

export type WorkspaceChanges = Partial<
  Pick<
    Workspace,
    | "name"
    | "timeZone"
    | "dayStartHour"
    | "archiveAfterDays"
    | "purgeAfterDays"
    | "payloadRetentionDays"
  >
>;

export interface NewItem {
  id: string;
  text: string;
  source: string;
  payload: unknown;
  createdAt: number;
  updatedAt: number;
}

export interface NewTaskDraft {
  id: string;
  title: string;
  nextAction: string;
  trigger: string | null;
  deadline: CalendarDate | null;
  plannedFor: CalendarDate | null;
}

export interface ItemCursor {
  createdAt: number;
  id: string;
}

export interface ItemListQuery {
  view: ItemView;
  cutoff: number;
  includeDeleted: boolean;
  limit: number;
  before?: ItemCursor;
}

export interface ItemDetails {
  item: Item;
  tasks: Task[];
}

export type ItemMutation =
  { kind: "ok"; item: Item; tasks: Task[] } | { kind: "missing" } | { kind: "conflict" };

export interface ItemCapture {
  item: Item;
  created: boolean;
}

export interface Repository {
  workspace(id: string): Promise<Workspace | null>;
  updateWorkspace(id: string, changes: WorkspaceChanges, at: number): Promise<Workspace | null>;
  createItem(workspace: Workspace, item: NewItem): Promise<ItemCapture>;
  getItem(workspaceId: string, id: string, includeDeleted: boolean): Promise<ItemDetails | null>;
  listItems(workspaceId: string, query: ItemListQuery): Promise<Item[]>;
  processItem(
    workspace: Workspace,
    id: string,
    outcome: ItemOutcome,
    tasks: NewTaskDraft[],
    at: number,
  ): Promise<ItemMutation>;
  reopenItem(workspace: Workspace, id: string, at: number): Promise<ItemMutation>;
}
