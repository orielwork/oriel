import type { ActivityEvent, DailyStats, ManualActivityType } from "@core/activity";
import type { CalendarDate } from "@core/day";
import type { Item, ItemOutcome, ItemView } from "@core/item";
import type { Session, SessionEvent } from "@core/session";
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

export interface NewSession {
  id: string;
  taskId: string;
  plannedFocusMinutes: number;
  at: number;
}

export type SessionEventInput =
  | { type: "interrupt"; note: string | null; at: number }
  | { type: "break"; at: number }
  | { type: "resume"; at: number }
  | { type: "end"; completeTask: boolean; at: number };

export interface SessionDetails {
  session: Session;
  events: SessionEvent[];
}

export type SessionCreate =
  | { kind: "ok"; details: SessionDetails; created: boolean }
  | { kind: "missing-task" }
  | { kind: "task-not-open" }
  | { kind: "active" }
  | { kind: "id-taken" };

export type SessionMutation =
  | { kind: "ok"; details: SessionDetails }
  | { kind: "missing" }
  | { kind: "conflict" }
  | { kind: "earlier-event" };

export interface CarryTask {
  id: string;
  plannedFor: CalendarDate;
}

export interface CloseSummary {
  day: CalendarDate;
  tasksPlanned: number;
  tasksCarried: number;
  tasksReturned: number;
}

export type CloseMutation =
  | { kind: "ok"; summary: CloseSummary }
  | { kind: "missing-task"; id: string }
  | { kind: "task-not-open"; id: string }
  | { kind: "task-not-today"; id: string }
  | { kind: "invalid-day"; id: string };

export type DeleteMutation = { kind: "ok" } | { kind: "missing" };

export type RestoreMutation<T> =
  | { kind: "ok"; record: T }
  | { kind: "missing" }
  | { kind: "not-deleted" }
  | { kind: "token-mismatch" }
  | { kind: "parent-deleted" }
  | { kind: "active-session" };

export interface CleanupResult {
  purged: boolean;
  payloadsCleared: number;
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
  createSession(workspace: Workspace, session: NewSession, now: number): Promise<SessionCreate>;
  getSession(
    workspaceId: string,
    id: string,
    includeDeleted: boolean,
  ): Promise<SessionDetails | null>;
  getActiveSession(workspaceId: string): Promise<SessionDetails | null>;
  applySessionEvent(
    workspace: Workspace,
    id: string,
    event: SessionEventInput,
    now: number,
  ): Promise<SessionMutation>;
  closeDay(workspace: Workspace, carry: CarryTask[], at: number): Promise<CloseMutation>;
  recordActivity(
    workspace: Workspace,
    type: ManualActivityType,
    at: number,
  ): Promise<ActivityEvent>;
  dailyStats(
    workspaceId: string,
    from: CalendarDate,
    to: CalendarDate,
    at: number,
  ): Promise<DailyStats[]>;
  eraseActivity(workspaceId: string): Promise<void>;
  deleteItem(workspace: Workspace, id: string, at: number): Promise<DeleteMutation>;
  restoreItem(
    workspace: Workspace,
    id: string,
    token: string,
    at: number,
  ): Promise<RestoreMutation<Item>>;
  deleteTask(workspace: Workspace, id: string, at: number): Promise<DeleteMutation>;
  restoreTask(
    workspace: Workspace,
    id: string,
    token: string,
    at: number,
  ): Promise<RestoreMutation<Task>>;
  deleteSession(workspace: Workspace, id: string, at: number): Promise<DeleteMutation>;
  restoreSession(
    workspace: Workspace,
    id: string,
    token: string,
    at: number,
  ): Promise<RestoreMutation<Session>>;
  cleanup(workspaceId: string, at: number): Promise<CleanupResult>;
}
