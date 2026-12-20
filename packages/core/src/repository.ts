import type { CalendarDate } from "@core/day";
import type { Item, ItemOutcome, ItemView } from "@core/item";
import type { Task, TaskStatusAction, TaskView } from "@core/task";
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

export type TaskPosition =
  { kind: "end" } | { kind: "before"; id: string } | { kind: "after"; id: string };

export interface NewTask {
  id: string;
  title: string;
  nextAction: string;
  trigger: string | null;
  deadline: CalendarDate | null;
  plannedFor: CalendarDate | null;
  position?: TaskPosition;
}

export interface TaskChanges {
  title?: string;
  nextAction?: string;
  trigger?: string | null;
  deadline?: CalendarDate | null;
  plannedFor?: CalendarDate | null;
  position?: TaskPosition;
}

export interface ItemCursor {
  createdAt: number;
  id: string;
}

export type TaskCursor =
  { kind: "rank"; rank: string | null; id: string } | { kind: "time"; at: number; id: string };

export interface ItemListQuery {
  view: ItemView;
  cutoff: number;
  includeDeleted: boolean;
  limit: number;
  after?: ItemCursor;
}

export interface TaskListQuery {
  view: TaskView;
  today: CalendarDate;
  includeDeleted: boolean;
  limit: number;
  after?: TaskCursor;
}

export interface ItemDetails {
  item: Item;
  tasks: Task[];
}

export type ItemMutation =
  { kind: "ok"; item: Item; tasks: Task[] } | { kind: "missing" } | { kind: "conflict" };

export type TaskMutation =
  | { kind: "ok"; task: Task }
  | { kind: "missing" }
  | { kind: "conflict" }
  | { kind: "missing-reference" }
  | { kind: "invalid-position" };

export type TaskCreate =
  | { kind: "ok"; task: Task; created: boolean }
  | { kind: "missing-reference" }
  | { kind: "invalid-position" };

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
  createTask(workspace: Workspace, task: NewTask, at: number): Promise<TaskCreate>;
  getTask(workspaceId: string, id: string, includeDeleted: boolean): Promise<Task | null>;
  listTasks(workspaceId: string, query: TaskListQuery): Promise<Task[]>;
  updateTask(
    workspace: Workspace,
    id: string,
    changes: TaskChanges,
    at: number,
  ): Promise<TaskMutation>;
  changeTaskStatus(
    workspace: Workspace,
    id: string,
    action: TaskStatusAction,
    at: number,
  ): Promise<TaskMutation>;
}
