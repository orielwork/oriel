import type { DailyStats } from "@core/activity";
import type { Capture, CaptureView } from "@core/capture";
import type { CalendarDate } from "@core/day";
import type { Session, SessionEvent } from "@core/session";
import type { Step } from "@core/step";
import type { Task, TaskStatusAction, TaskView } from "@core/task";
import type { Workspace } from "@core/workspace";

export type WorkspaceChanges = Partial<
  Pick<
    Workspace,
    | "name"
    | "timeZone"
    | "dayStartHour"
    | "olderAfterDays"
    | "purgeAfterDays"
    | "payloadRetentionDays"
    | "focusMinutes"
    | "focusCheckInMinutes"
    | "checkInGraceMinutes"
    | "abandonAfterMinutes"
    | "breakMinutes"
    | "longerBreaks"
  >
>;

export interface NewCapture {
  id: string;
  title: string | null;
  text: string;
  source: string;
  payload: unknown;
  createdAt: number;
  updatedAt: number;
}

export interface NewTaskDraft {
  id: string;
  title: string;
  description: string | null;
  firstStep: string | null;
  deadline: CalendarDate | null;
  alreadyDone: boolean;
}

export type CaptureProcessing =
  | { kind: "tasks"; tasks: NewTaskDraft[] }
  | { kind: "task-text"; taskId: string; description: string };

export type TaskPosition =
  { kind: "end" } | { kind: "before"; id: string } | { kind: "after"; id: string };

export interface NewTask {
  id: string;
  title: string;
  description: string | null;
  firstStep: string | null;
  trigger: string | null;
  deadline: CalendarDate | null;
  plannedFor: CalendarDate | null;
  status: Extract<Task["status"], "draft" | "open" | "done">;
  position?: TaskPosition;
}

export interface TaskChanges {
  title?: string;
  description?: string | null;
  trigger?: string | null;
  deadline?: CalendarDate | null;
  plannedFor?: CalendarDate | null;
  position?: TaskPosition;
}

export type StepPosition =
  { kind: "end" } | { kind: "before"; id: string } | { kind: "after"; id: string };

export interface NewStep {
  id: string;
  content: string;
  position?: StepPosition;
}

export interface StepChanges {
  content?: string;
  position?: StepPosition;
}

export interface CaptureCursor {
  createdAt: number;
  id: string;
}

export type TaskCursor =
  { kind: "rank"; rank: string | null; id: string } | { kind: "time"; at: number; id: string };

export interface CaptureListQuery {
  view: CaptureView;
  cutoff: number;
  includeDeleted: boolean;
  limit: number;
  after?: CaptureCursor;
}

export interface TaskListQuery {
  view: TaskView;
  // The day being asked about, which the caller resolves once. `planned` and `backlog` are both
  // measured against it; the other views ignore it.
  date: CalendarDate;
  includeDeleted: boolean;
  limit: number;
  after?: TaskCursor;
}

export interface TaskDetails {
  task: Task;
  steps: Step[];
}

// How many open tasks a day holds, for the days in a range that hold any. A day with none is
// absent rather than present with a zero, because the question asked is which days still have
// something to do: it has to match what the planned view would list, or a day is marked and opens
// empty.
export interface PlannedDay {
  day: CalendarDate;
  tasks: number;
}

export type CaptureMutation =
  | { kind: "ok"; capture: Capture; tasks: TaskDetails[] }
  | { kind: "missing" }
  | { kind: "conflict" };

export interface ReplacedDescription {
  taskId: string;
  previousDescription: string | null;
}

export type CaptureProcessed =
  | { kind: "ok"; capture: Capture; tasks: TaskDetails[]; replaced: ReplacedDescription | null }
  | { kind: "missing" }
  | { kind: "missing-task" }
  | { kind: "missing-step" }
  | { kind: "conflict" };

export type TaskMutation =
  | { kind: "ok"; details: TaskDetails }
  | { kind: "missing" }
  | { kind: "conflict" }
  | { kind: "missing-reference" }
  | { kind: "invalid-position" };

export type TaskCreate =
  | { kind: "ok"; details: TaskDetails; created: boolean }
  | { kind: "missing-step" }
  | { kind: "planned-draft" }
  | { kind: "missing-reference" }
  | { kind: "invalid-position" }
  | { kind: "tombstone" };

export type StepCreate =
  | { kind: "ok"; details: TaskDetails; step: Step }
  | { kind: "missing-task" }
  | { kind: "missing-reference" }
  | { kind: "invalid-position" };

export type StepMutation =
  | { kind: "ok"; details: TaskDetails; step: Step }
  | { kind: "missing-task" }
  | { kind: "missing" }
  | { kind: "missing-reference" }
  | { kind: "invalid-position" };

export type StepDeletion = { kind: "ok" } | { kind: "missing-task" } | { kind: "missing" };

export type CaptureCreate =
  { kind: "ok"; capture: Capture; created: boolean } | { kind: "tombstone" };

export interface ClearedCaptures {
  cleared: number;
  deletionToken: string | null;
}

export interface NewSession {
  id: string;
  taskId: string;
  plannedFocusMinutes: number;
  at: number;
}

export type SessionEventInput =
  | { type: "interrupt"; note: string | null; noteTitle: string | null; at: number }
  | { type: "break"; at: number }
  | { type: "resume"; at: number }
  | { type: "checkin"; at: number }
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
  | { kind: "id-taken" }
  | { kind: "tombstone" };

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

// What a close would record if it ran now. `tasksPlanned` is the number the close writes
// verbatim; the open ones are the pool it would split between carried and returned.
export interface ClosePreview {
  day: CalendarDate;
  tasksPlanned: number;
  tasksDone: number;
  tasksDropped: number;
  tasksOpen: number;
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
  sessionsEnded: number;
}

export interface EmptiedTrash {
  captures: number;
  tasks: number;
  sessions: number;
}

export interface Repository {
  workspace(id: string): Promise<Workspace | null>;
  updateWorkspace(id: string, changes: WorkspaceChanges, at: number): Promise<Workspace | null>;
  createCapture(workspace: Workspace, capture: NewCapture): Promise<CaptureCreate>;
  getCapture(workspaceId: string, id: string, includeDeleted: boolean): Promise<Capture | null>;
  listCaptures(workspaceId: string, query: CaptureListQuery): Promise<Capture[]>;
  processCapture(
    workspace: Workspace,
    id: string,
    processing: CaptureProcessing,
    at: number,
  ): Promise<CaptureProcessed>;
  clearProcessedCaptures(
    workspace: Workspace,
    before: number | null,
    at: number,
  ): Promise<ClearedCaptures>;
  reopenCapture(workspace: Workspace, id: string, at: number): Promise<CaptureMutation>;
  createTask(workspace: Workspace, task: NewTask, at: number): Promise<TaskCreate>;
  getTask(workspaceId: string, id: string, includeDeleted: boolean): Promise<TaskDetails | null>;
  listTasks(workspaceId: string, query: TaskListQuery): Promise<TaskDetails[]>;
  plannedDays(workspaceId: string, from: CalendarDate, to: CalendarDate): Promise<PlannedDay[]>;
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
  addStep(workspace: Workspace, taskId: string, step: NewStep, at: number): Promise<StepCreate>;
  updateStep(
    workspace: Workspace,
    taskId: string,
    id: string,
    changes: StepChanges,
    at: number,
  ): Promise<StepMutation>;
  setStepCompletion(
    workspace: Workspace,
    taskId: string,
    id: string,
    complete: boolean,
    at: number,
  ): Promise<StepMutation>;
  deleteStep(workspace: Workspace, taskId: string, id: string, at: number): Promise<StepDeletion>;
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
  previewClose(workspace: Workspace, at: number): Promise<ClosePreview>;
  closeDay(workspace: Workspace, carry: CarryTask[], at: number): Promise<CloseMutation>;
  dailyStats(
    workspaceId: string,
    from: CalendarDate,
    to: CalendarDate,
    at: number,
  ): Promise<DailyStats[]>;
  eraseActivity(workspaceId: string): Promise<void>;
  deleteCapture(workspace: Workspace, id: string, at: number): Promise<DeleteMutation>;
  deleteCapturePermanently(workspace: Workspace, id: string, at: number): Promise<DeleteMutation>;
  restoreCapture(
    workspace: Workspace,
    id: string,
    token: string | null,
    at: number,
  ): Promise<RestoreMutation<Capture>>;
  deleteTask(workspace: Workspace, id: string, at: number): Promise<DeleteMutation>;
  deleteTaskPermanently(workspace: Workspace, id: string, at: number): Promise<DeleteMutation>;
  restoreTask(
    workspace: Workspace,
    id: string,
    token: string | null,
    at: number,
  ): Promise<RestoreMutation<TaskDetails>>;
  deleteSession(workspace: Workspace, id: string, at: number): Promise<DeleteMutation>;
  deleteSessionPermanently(workspace: Workspace, id: string, at: number): Promise<DeleteMutation>;
  restoreSession(
    workspace: Workspace,
    id: string,
    token: string | null,
    at: number,
  ): Promise<RestoreMutation<Session>>;
  emptyTrash(workspace: Workspace, at: number): Promise<EmptiedTrash>;
  cleanup(workspaceId: string, at: number): Promise<CleanupResult>;
}
