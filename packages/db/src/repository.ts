import { atomically, type Reader, type Unit } from "@db/atomically";
import type { Database } from "@db/database";
import {
  activityEvents,
  type CaptureRow,
  captures,
  dailyStats,
  type SessionEventRow,
  type SessionRow,
  type StepRow,
  sessionEvents,
  sessions,
  steps,
  type TaskRow,
  tasks,
  tombstones,
  workspaces,
} from "@db/schema";
import { workspaceColumns } from "@db/workspace";
import {
  addDays,
  type CalendarDate,
  type CaptureMutation,
  type CaptureProcessed,
  type CloseMutation,
  type ClosePreview,
  captureState,
  captureTransition,
  DAY_MS,
  type DailyStats,
  type DeleteMutation,
  daysBetween,
  type IdGenerator,
  type PlannedDay,
  type ReplacedDescription,
  type Repository,
  rankBetween,
  type SessionCreate,
  type SessionMutation,
  type StepCreate,
  type StepDeletion,
  type StepMutation,
  type StepPosition,
  sessionDurations,
  sessionLimits,
  sessionTiming,
  sessionTransition,
  type TaskCreate,
  type TaskDetails,
  type TaskMutation,
  type TaskPosition,
  type TaskStatusAction,
  taskTransition,
  type Workspace,
  workspaceDay,
} from "@oriel/core";
import {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  ne,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import type { SQLiteColumn } from "drizzle-orm/sqlite-core";

// D1 takes at most 100 parameters in a statement, so a list of ids travels as one.
const idIn = (column: SQLiteColumn, ids: string[]): SQL =>
  sql`${column} in (select value from json_each(${JSON.stringify(ids)}))`;

const NEW_CAPTURE = {
  payloadExpiresAt: null,
  processedAt: null,
  deletedAt: null,
  deletionToken: null,
} as const;

const NEW_TASK = {
  description: null,
  trigger: null,
  deadline: null,
  plannedFor: null,
  rank: null,
  timesCarried: 0,
  completedAt: null,
  deletedAt: null,
  deletionToken: null,
} as const;

const NEW_SESSION = { endedAt: null, deletedAt: null, deletionToken: null } as const;

const hasOutstanding = (rows: StepRow[]): boolean => rows.some((row) => row.completedAt === null);

const inRankOrder = (rows: StepRow[]): StepRow[] =>
  [...rows].sort((a, b) => {
    const [left, right] = a.rank === b.rank ? [a.id, b.id] : [a.rank, b.rank];
    return left < right ? -1 : 1;
  });

const sameReading = (stored: DailyStats | undefined, fresh: DailyStats): boolean =>
  stored !== undefined &&
  (Object.keys(fresh) as (keyof DailyStats)[]).every(
    (key) => key === "computedAt" || stored[key] === fresh[key],
  );

// Read back by time, and by arrival where times are equal, as `sessionEventsFor` does.
const withEvent = (events: SessionEventRow[], event: SessionEventRow): SessionEventRow[] =>
  [...events, event].sort((a, b) => a.at - b.at);

function sessionEventsOf(reader: Reader, workspaceId: string, which: SQL) {
  return reader
    .select()
    .from(sessionEvents)
    .where(and(eq(sessionEvents.workspaceId, workspaceId), which))
    .orderBy(
      asc(sessionEvents.at),
      // SQLite rowid preserves append order when events share an event time.
      asc(sql`session_events.rowid`),
    );
}

async function sessionEventsFor(
  reader: Reader,
  workspaceId: string,
  sessionId: string,
): Promise<SessionEventRow[]> {
  return sessionEventsOf(reader, workspaceId, eq(sessionEvents.sessionId, sessionId));
}

async function stepsFor(reader: Reader, workspaceId: string, taskId: string): Promise<StepRow[]> {
  return reader
    .select()
    .from(steps)
    .where(and(eq(steps.workspaceId, workspaceId), eq(steps.taskId, taskId)))
    .orderBy(asc(steps.rank), asc(steps.id));
}

async function liveTask(reader: Reader, workspaceId: string, id: string): Promise<TaskRow | null> {
  const [row] = await reader
    .select()
    .from(tasks)
    .where(and(eq(tasks.workspaceId, workspaceId), eq(tasks.id, id)))
    .limit(1);
  return !row || row.deletedAt !== null ? null : row;
}

async function taskDetailsFor(
  reader: Reader,
  workspaceId: string,
  task: TaskRow,
): Promise<TaskDetails> {
  return { task, steps: await stepsFor(reader, workspaceId, task.id) };
}

async function taskDetailsForAll(
  reader: Reader,
  workspaceId: string,
  rows: TaskRow[],
): Promise<TaskDetails[]> {
  if (rows.length === 0) {
    return [];
  }
  const stepRows = await reader
    .select()
    .from(steps)
    .where(
      and(
        eq(steps.workspaceId, workspaceId),
        idIn(
          steps.taskId,
          rows.map((row) => row.id),
        ),
      ),
    )
    .orderBy(asc(steps.rank), asc(steps.id));
  const byTask = new Map<string, StepRow[]>(rows.map((row) => [row.id, []]));
  for (const step of stepRows) {
    byTask.get(step.taskId)?.push(step);
  }
  return rows.map((task) => ({ task, steps: byTask.get(task.id) ?? [] }));
}

// A client compares this against the last sync it finished, so it may only ever move forward,
// even when two removals land on the same millisecond.
async function movePurgeMarker(tx: Unit, workspaceId: string, at: number): Promise<void> {
  const [row] = await tx
    .select({ lastPurgedAt: workspaces.lastPurgedAt })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .limit(1);
  const previous = row?.lastPurgedAt ?? null;
  tx.update(
    workspaces,
    { lastPurgedAt: previous === null ? at : Math.max(at, previous + 1) },
    eq(workspaces.id, workspaceId),
  );
}

function nextPayloadExpiry(
  capture: Pick<CaptureRow, "createdAt" | "processedAt" | "payloadExpiresAt">,
  workspace: Workspace,
  at: number | null,
): number {
  const deadlines = [capture.createdAt + workspace.olderAfterDays * DAY_MS];
  if (capture.processedAt !== null) {
    deadlines.push(capture.processedAt);
  }
  if (at !== null) {
    deadlines.push(at);
  }
  const candidate = Math.min(...deadlines) + workspace.payloadRetentionDays * DAY_MS;
  return capture.payloadExpiresAt === null
    ? candidate
    : Math.min(capture.payloadExpiresAt, candidate);
}

interface RunningSession {
  session: SessionRow;
  events: SessionEventRow[];
}

async function runningSession(
  reader: Reader,
  workspaceId: string,
  which: SQL | undefined,
): Promise<RunningSession | null> {
  const [session] = await reader
    .select()
    .from(sessions)
    .where(and(eq(sessions.workspaceId, workspaceId), isNull(sessions.endedAt), which))
    .limit(1);
  return session
    ? { session, events: await sessionEventsFor(reader, workspaceId, session.id) }
    : null;
}

const lastEventAt = (events: SessionEventRow[]): number | null => events.at(-1)?.at ?? null;

type RankResult =
  { kind: "ok"; rank: string } | { kind: "missing-reference" } | { kind: "invalid-position" };

async function orderedDayTasks(
  tx: Unit,
  workspaceId: string,
  day: CalendarDate,
  excludeId: string | null,
): Promise<TaskRow[]> {
  const conditions: SQL[] = [
    eq(tasks.workspaceId, workspaceId),
    isNull(tasks.deletedAt),
    eq(tasks.status, "open"),
    eq(tasks.plannedFor, day),
  ];
  if (excludeId !== null) {
    conditions.push(ne(tasks.id, excludeId));
  }
  return tx
    .select()
    .from(tasks)
    .where(and(...conditions))
    .orderBy(
      sql`case when ${tasks.rank} is null then 1 else 0 end`,
      asc(tasks.rank),
      asc(tasks.id),
    );
}

async function dayRanks(
  tx: Unit,
  workspaceId: string,
  day: CalendarDate,
  excludeId: string | null,
): Promise<string[]> {
  const conditions: SQL[] = [
    eq(tasks.workspaceId, workspaceId),
    eq(tasks.plannedFor, day),
    isNotNull(tasks.rank),
  ];
  if (excludeId !== null) {
    conditions.push(ne(tasks.id, excludeId));
  }
  const rows = await tx
    .select({ rank: tasks.rank })
    .from(tasks)
    .where(and(...conditions))
    .orderBy(asc(tasks.rank));
  return rows.map((row) => row.rank).filter((rank): rank is string => rank !== null);
}

async function resolveRank(
  tx: Unit,
  workspaceId: string,
  day: CalendarDate,
  position: TaskPosition | undefined,
  excludeId: string | null,
): Promise<RankResult> {
  const ranks = await dayRanks(tx, workspaceId, day, excludeId);
  const rows: TaskRow[] = [];
  for (const row of await orderedDayTasks(tx, workspaceId, day, excludeId)) {
    if (row.rank !== null) {
      rows.push(row);
      continue;
    }
    const rank = rankBetween(ranks.at(-1) ?? null, null);
    ranks.push(rank);
    rows.push(tx.amend(tasks, row, { rank }));
  }
  if (position === undefined || position.kind === "end") {
    return { kind: "ok", rank: rankBetween(ranks.at(-1) ?? null, null) };
  }
  if (position.id === excludeId) {
    return { kind: "invalid-position" };
  }
  const target = rows.find((row) => row.id === position.id);
  if (target === undefined) {
    const [found] = await tx
      .select({ id: tasks.id, deletedAt: tasks.deletedAt })
      .from(tasks)
      .where(and(eq(tasks.workspaceId, workspaceId), eq(tasks.id, position.id)))
      .limit(1);
    if (!found || found.deletedAt !== null) {
      return { kind: "missing-reference" };
    }
    return { kind: "invalid-position" };
  }
  if (target.rank === null) {
    return { kind: "invalid-position" };
  }
  const targetRank = target.rank;
  if (position.kind === "before") {
    const previous = ranks.filter((rank) => rank < targetRank).at(-1) ?? null;
    return { kind: "ok", rank: rankBetween(previous, targetRank) };
  }
  const next = ranks.find((rank) => rank > targetRank) ?? null;
  return { kind: "ok", rank: rankBetween(targetRank, next) };
}

async function resolveStepRank(
  tx: Unit,
  workspaceId: string,
  taskId: string,
  position: StepPosition | undefined,
  excludeId: string | null,
): Promise<RankResult> {
  const rows = (await stepsFor(tx, workspaceId, taskId)).filter((row) => row.id !== excludeId);
  const ranks = rows.map((row) => row.rank);
  if (position === undefined || position.kind === "end") {
    return { kind: "ok", rank: rankBetween(ranks.at(-1) ?? null, null) };
  }
  if (position.id === excludeId) {
    return { kind: "invalid-position" };
  }
  const target = rows.find((row) => row.id === position.id);
  if (target === undefined) {
    const [found] = await tx
      .select({ id: steps.id })
      .from(steps)
      .where(and(eq(steps.workspaceId, workspaceId), eq(steps.id, position.id)))
      .limit(1);
    return found ? { kind: "invalid-position" } : { kind: "missing-reference" };
  }
  const targetRank = target.rank;
  if (position.kind === "before") {
    const previous = ranks.filter((rank) => rank < targetRank).at(-1) ?? null;
    return { kind: "ok", rank: rankBetween(previous, targetRank) };
  }
  const next = ranks.find((rank) => rank > targetRank) ?? null;
  return { kind: "ok", rank: rankBetween(targetRank, next) };
}

// Promotion has no activity type of its own: a draft becoming workable is not an event the
// stats read.
function taskActivityType(action: TaskStatusAction) {
  if (action === "complete") return "task_completed" as const;
  if (action === "drop") return "task_dropped" as const;
  if (action === "reopen") return "task_reopened" as const;
  return null;
}

function below(existing: string | null, added: string): string {
  return existing === null || existing.trim() === "" ? added : `${existing.trimEnd()}\n\n${added}`;
}

export function createRepository(db: Database, ids: IdGenerator): Repository {
  // The transition table decides which statuses this revives: only a done task, because work left
  // means it was not finished. The rest keep the status they had.
  function reviveFor(
    tx: Unit,
    workspace: Workspace,
    task: TaskRow,
    action: "add_step" | "untick_step",
    taskSteps: StepRow[],
    at: number,
  ): TaskRow {
    const revived = taskTransition(task.status, action, hasOutstanding(taskSteps));
    if (!revived.allowed) {
      return task;
    }
    tx.insert(activityEvents, {
      id: ids.next(),
      workspaceId: workspace.id,
      type: "task_reopened",
      day: workspaceDay(at, workspace),
      at,
      taskId: task.id,
    });
    return tx.amend(tasks, task, { status: revived.state, completedAt: null, updatedAt: at });
  }

  function endSession(
    tx: Unit,
    workspace: Workspace,
    { session, events }: RunningSession,
    at: number,
    now: number,
  ): RunningSession {
    const end: SessionEventRow = {
      id: ids.next(),
      workspaceId: workspace.id,
      sessionId: session.id,
      type: "end",
      at,
      captureId: null,
      createdAt: now,
    };
    tx.insert(sessionEvents, end);
    const ended = {
      session: tx.amend(sessions, session, { state: "ended", endedAt: at, updatedAt: at }),
      events: withEvent(events, end),
    };
    const durations = sessionDurations(ended.events, at, sessionLimits(workspace));
    tx.insert(activityEvents, {
      id: ids.next(),
      workspaceId: workspace.id,
      type: "session_ended",
      day: workspaceDay(at, workspace),
      at,
      taskId: session.taskId,
      sessionId: session.id,
      focusMs: durations.focusMs,
      breakMs: durations.breakMs,
      interruptedMs: durations.interruptedMs,
      interruptions: durations.interruptions,
    });
    return ended;
  }

  // A break nobody came back from means the sitting was over when the break began, which only a
  // write can record: a read must not be the request that ends a session. Every write that
  // touches a running session passes through here first, and so does the hourly clean-up, so the
  // row catches up with the rule the moment anything happens.
  function endIfAbandoned(
    tx: Unit,
    workspace: Workspace,
    running: RunningSession,
    now: number,
  ): RunningSession {
    const { abandonedAt } = sessionTiming(running.events, now, sessionLimits(workspace));
    return abandonedAt === null ? running : endSession(tx, workspace, running, abandonedAt, now);
  }

  // A session cannot end before the last thing that happened in it, and one that was already over
  // ends where its pause began, whatever the task it was on is doing now.
  function endNow(tx: Unit, workspace: Workspace, running: RunningSession, at: number): number {
    if (endIfAbandoned(tx, workspace, running, at).session.endedAt !== null) {
      return at;
    }
    const endedAt = Math.max(at, lastEventAt(running.events) ?? at);
    endSession(tx, workspace, running, endedAt, endedAt);
    return endedAt;
  }

  return {
    async workspace(id) {
      const [row] = await db.select(workspaceColumns).from(workspaces).where(eq(workspaces.id, id));
      return row ?? null;
    },

    async updateWorkspace(id, changes, at) {
      const [row] = await db
        .update(workspaces)
        .set({ ...changes, updatedAt: at, revision: sql`${workspaces.revision} + 1` })
        .where(eq(workspaces.id, id))
        .returning(workspaceColumns);
      return row ?? null;
    },

    async createCapture(workspace, capture) {
      return atomically(db, workspace.id, async (tx) => {
        const [tombstone] = await tx
          .select({ id: tombstones.id })
          .from(tombstones)
          .where(and(eq(tombstones.workspaceId, workspace.id), eq(tombstones.id, capture.id)))
          .limit(1);
        if (tombstone) {
          return { kind: "tombstone" } as const;
        }
        const [existing] = await tx
          .select()
          .from(captures)
          .where(and(eq(captures.id, capture.id), eq(captures.workspaceId, workspace.id)))
          .limit(1);
        if (existing) {
          return { kind: "ok", capture: existing, created: false } as const;
        }
        const row: CaptureRow = {
          ...NEW_CAPTURE,
          id: capture.id,
          workspaceId: workspace.id,
          title: capture.title,
          text: capture.text,
          source: capture.source,
          payload: capture.payload,
          createdAt: capture.createdAt,
          updatedAt: capture.updatedAt,
        };
        tx.insert(captures, row);
        tx.insert(activityEvents, {
          id: ids.next(),
          workspaceId: workspace.id,
          type: "capture_captured",
          day: workspaceDay(capture.createdAt, workspace),
          at: capture.createdAt,
          captureId: capture.id,
          source: capture.source,
        });
        return { kind: "ok", capture: row, created: true } as const;
      });
    },

    async getCapture(workspaceId, id, includeDeleted) {
      const [row] = await db
        .select()
        .from(captures)
        .where(and(eq(captures.workspaceId, workspaceId), eq(captures.id, id)))
        .limit(1);
      if (!row || (!includeDeleted && row.deletedAt !== null)) {
        return null;
      }
      return row;
    },

    async listCaptures(workspaceId, query) {
      const conditions: SQL[] = [eq(captures.workspaceId, workspaceId)];
      const oldestFirst = query.view === "inbox" || query.view === "older";
      if (query.view === "inbox") {
        conditions.push(isNull(captures.processedAt), gte(captures.createdAt, query.cutoff));
      } else if (query.view === "older") {
        conditions.push(isNull(captures.processedAt), lt(captures.createdAt, query.cutoff));
      } else if (query.view === "processed") {
        conditions.push(isNotNull(captures.processedAt));
      } else {
        conditions.push(isNotNull(captures.deletedAt));
      }
      if (query.view !== "deleted" && !query.includeDeleted) {
        conditions.push(isNull(captures.deletedAt));
      }
      if (query.after) {
        const later = oldestFirst
          ? or(
              gt(captures.createdAt, query.after.createdAt),
              and(eq(captures.createdAt, query.after.createdAt), gt(captures.id, query.after.id)),
            )
          : or(
              lt(captures.createdAt, query.after.createdAt),
              and(eq(captures.createdAt, query.after.createdAt), gt(captures.id, query.after.id)),
            );
        if (later) {
          conditions.push(later);
        }
      }
      return db
        .select()
        .from(captures)
        .where(and(...conditions))
        .orderBy(oldestFirst ? asc(captures.createdAt) : desc(captures.createdAt), asc(captures.id))
        .limit(query.limit);
    },

    async processCapture(workspace, id, processing, at) {
      return atomically(db, workspace.id, async (tx): Promise<CaptureProcessed> => {
        const [row] = await tx
          .select()
          .from(captures)
          .where(and(eq(captures.workspaceId, workspace.id), eq(captures.id, id)))
          .limit(1);
        if (!row || row.deletedAt !== null) {
          return { kind: "missing" };
        }
        if (!captureTransition(captureState(row), "process").allowed) {
          return { kind: "conflict" };
        }
        const drafts = processing.kind === "tasks" ? processing.tasks : [];
        if (drafts.some((draft) => !draft.alreadyDone && draft.firstStep === null)) {
          return { kind: "missing-step" };
        }
        let replaced: ReplacedDescription | null = null;
        if (processing.kind === "task-text") {
          const [target] = await tx
            .select({ description: tasks.description })
            .from(tasks)
            .where(
              and(
                eq(tasks.workspaceId, workspace.id),
                eq(tasks.id, processing.taskId),
                isNull(tasks.deletedAt),
              ),
            )
            .limit(1);
          if (!target) {
            return { kind: "missing-task" };
          }
          tx.update(
            tasks,
            { description: below(target.description, processing.description), updatedAt: at },
            and(eq(tasks.workspaceId, workspace.id), eq(tasks.id, processing.taskId)),
          );
          replaced = { taskId: processing.taskId, previousDescription: target.description };
        }
        const updated = tx.amend(captures, row, {
          processedAt: at,
          payloadExpiresAt: nextPayloadExpiry(row, workspace, at),
          updatedAt: at,
        });
        const day = workspaceDay(at, workspace);
        tx.insert(activityEvents, {
          id: ids.next(),
          workspaceId: workspace.id,
          type: "capture_processed",
          day,
          at,
          captureId: id,
          ...(processing.kind === "task-text" ? { taskId: processing.taskId } : {}),
          source: row.source,
          ageMs: at - row.createdAt,
          count: drafts.length,
        });
        const created: TaskDetails[] = [];
        for (const draft of drafts) {
          const task: TaskRow = {
            ...NEW_TASK,
            id: draft.id,
            workspaceId: workspace.id,
            title: draft.title,
            description: draft.description,
            deadline: draft.deadline,
            status: draft.alreadyDone ? "done" : "open",
            completedAt: draft.alreadyDone ? at : null,
            createdAt: at,
            updatedAt: at,
          };
          tx.insert(tasks, task);
          const draftSteps: StepRow[] = [];
          if (draft.firstStep !== null) {
            const step: StepRow = {
              id: ids.next(),
              workspaceId: workspace.id,
              taskId: task.id,
              content: draft.firstStep,
              rank: rankBetween(null, null),
              completedAt: draft.alreadyDone ? at : null,
              createdAt: at,
              updatedAt: at,
            };
            tx.insert(steps, step);
            draftSteps.push(step);
          }
          created.push({ task, steps: draftSteps });
          tx.insert(activityEvents, {
            id: ids.next(),
            workspaceId: workspace.id,
            type: "task_created",
            day,
            at,
            captureId: id,
            taskId: task.id,
          });
          // Only task_completed feeds a completed count, so a job finished during processing
          // needs the pair or it records nothing at all.
          if (draft.alreadyDone) {
            tx.insert(activityEvents, {
              id: ids.next(),
              workspaceId: workspace.id,
              type: "task_completed",
              day,
              at,
              captureId: id,
              taskId: task.id,
            });
          }
        }
        return { kind: "ok", capture: updated, tasks: created, replaced };
      });
    },

    async reopenCapture(workspace, id, at) {
      return atomically(db, workspace.id, async (tx): Promise<CaptureMutation> => {
        const [row] = await tx
          .select()
          .from(captures)
          .where(and(eq(captures.workspaceId, workspace.id), eq(captures.id, id)))
          .limit(1);
        if (!row || row.deletedAt !== null) {
          return { kind: "missing" };
        }
        if (!captureTransition(captureState(row), "reopen").allowed) {
          return { kind: "conflict" };
        }
        const updated = tx.amend(captures, row, { processedAt: null, updatedAt: at });
        tx.insert(activityEvents, {
          id: ids.next(),
          workspaceId: workspace.id,
          type: "capture_reopened",
          day: workspaceDay(at, workspace),
          at,
          captureId: id,
          source: row.source,
        });
        return { kind: "ok", capture: updated, tasks: [] };
      });
    },

    async createTask(workspace, task, at) {
      return atomically(db, workspace.id, async (tx): Promise<TaskCreate> => {
        const [tombstone] = await tx
          .select({ id: tombstones.id })
          .from(tombstones)
          .where(and(eq(tombstones.workspaceId, workspace.id), eq(tombstones.id, task.id)))
          .limit(1);
        if (tombstone) {
          return { kind: "tombstone" };
        }
        const [existing] = await tx
          .select()
          .from(tasks)
          .where(and(eq(tasks.workspaceId, workspace.id), eq(tasks.id, task.id)))
          .limit(1);
        if (existing) {
          return {
            kind: "ok",
            details: await taskDetailsFor(tx, workspace.id, existing),
            created: false,
          };
        }
        if (task.status === "open" && task.firstStep === null) {
          return { kind: "missing-step" };
        }
        // A draft belongs to no day, so letting one carry a plan would put it in the close's
        // planned count and write a task_planned event for work that is not ready.
        if (task.status === "draft" && task.plannedFor !== null) {
          return { kind: "planned-draft" };
        }
        if (task.plannedFor === null && task.position !== undefined) {
          return { kind: "invalid-position" };
        }
        let rank: string | null = null;
        if (task.plannedFor !== null) {
          const resolved = await resolveRank(
            tx,
            workspace.id,
            task.plannedFor,
            task.position,
            null,
          );
          if (resolved.kind !== "ok") {
            return resolved;
          }
          rank = resolved.rank;
        }
        const row: TaskRow = {
          ...NEW_TASK,
          id: task.id,
          workspaceId: workspace.id,
          title: task.title,
          description: task.description,
          trigger: task.trigger,
          deadline: task.deadline,
          plannedFor: task.plannedFor,
          rank,
          status: task.status,
          completedAt: task.status === "done" ? at : null,
          createdAt: at,
          updatedAt: at,
        };
        tx.insert(tasks, row);
        const created: StepRow[] = [];
        if (task.firstStep !== null) {
          const step: StepRow = {
            id: ids.next(),
            workspaceId: workspace.id,
            taskId: row.id,
            content: task.firstStep,
            rank: rankBetween(null, null),
            completedAt: task.status === "done" ? at : null,
            createdAt: at,
            updatedAt: at,
          };
          tx.insert(steps, step);
          created.push(step);
        }
        const day = workspaceDay(at, workspace);
        tx.insert(activityEvents, {
          id: ids.next(),
          workspaceId: workspace.id,
          type: "task_created",
          day,
          at,
          taskId: row.id,
        });
        if (task.status === "done") {
          tx.insert(activityEvents, {
            id: ids.next(),
            workspaceId: workspace.id,
            type: "task_completed",
            day,
            at,
            taskId: row.id,
          });
        }
        if (task.plannedFor !== null) {
          tx.insert(activityEvents, {
            id: ids.next(),
            workspaceId: workspace.id,
            type: "task_planned",
            day,
            at,
            taskId: row.id,
          });
        }
        return { kind: "ok", details: { task: row, steps: created }, created: true };
      });
    },

    async getTask(workspaceId, id, includeDeleted) {
      const [row] = await db
        .select()
        .from(tasks)
        .where(and(eq(tasks.workspaceId, workspaceId), eq(tasks.id, id)))
        .limit(1);
      if (!row || (!includeDeleted && row.deletedAt !== null)) {
        return null;
      }
      return taskDetailsFor(db, workspaceId, row);
    },

    async listTasks(workspaceId, query) {
      const conditions: SQL[] = [eq(tasks.workspaceId, workspaceId)];
      if (query.view === "deleted") {
        conditions.push(isNotNull(tasks.deletedAt));
      } else if (!query.includeDeleted) {
        conditions.push(isNull(tasks.deletedAt));
      }
      if (query.view === "planned") {
        conditions.push(eq(tasks.status, "open"), eq(tasks.plannedFor, query.date));
        if (query.after?.kind === "rank") {
          const { rank, id } = query.after;
          const later =
            rank === null
              ? and(isNull(tasks.rank), gt(tasks.id, id))
              : or(
                  gt(tasks.rank, rank),
                  and(eq(tasks.rank, rank), gt(tasks.id, id)),
                  isNull(tasks.rank),
                );
          if (later) {
            conditions.push(later);
          }
        }
        const rows = await db
          .select()
          .from(tasks)
          .where(and(...conditions))
          .orderBy(
            sql`case when ${tasks.rank} is null then 1 else 0 end`,
            asc(tasks.rank),
            asc(tasks.id),
          )
          .limit(query.limit);
        return taskDetailsForAll(db, workspaceId, rows);
      }
      if (query.view === "backlog" || query.view === "open" || query.view === "drafts") {
        if (query.view === "drafts") {
          conditions.push(eq(tasks.status, "draft"));
        } else if (query.view === "open") {
          conditions.push(eq(tasks.status, "open"));
        } else {
          conditions.push(eq(tasks.status, "open"));
          // A task planned for a later day has been deferred, not left unplanned, so the backlog
          // ends at the day being asked about rather than excluding that one day alone.
          const notPlanned = or(isNull(tasks.plannedFor), lt(tasks.plannedFor, query.date));
          if (notPlanned) {
            conditions.push(notPlanned);
          }
        }
        if (query.after?.kind === "time") {
          const later = or(
            lt(tasks.createdAt, query.after.at),
            and(eq(tasks.createdAt, query.after.at), gt(tasks.id, query.after.id)),
          );
          if (later) {
            conditions.push(later);
          }
        }
        const rows = await db
          .select()
          .from(tasks)
          .where(and(...conditions))
          .orderBy(desc(tasks.createdAt), asc(tasks.id))
          .limit(query.limit);
        return taskDetailsForAll(db, workspaceId, rows);
      }
      if (query.view === "done") {
        conditions.push(inArray(tasks.status, ["done", "dropped"]));
      }
      if (query.after?.kind === "time") {
        const later = or(
          lt(tasks.updatedAt, query.after.at),
          and(eq(tasks.updatedAt, query.after.at), gt(tasks.id, query.after.id)),
        );
        if (later) {
          conditions.push(later);
        }
      }
      const rows = await db
        .select()
        .from(tasks)
        .where(and(...conditions))
        .orderBy(desc(tasks.updatedAt), asc(tasks.id))
        .limit(query.limit);
      return taskDetailsForAll(db, workspaceId, rows);
    },

    async updateTask(workspace, id, changes, at) {
      return atomically(db, workspace.id, async (tx): Promise<TaskMutation> => {
        const [row] = await tx
          .select()
          .from(tasks)
          .where(and(eq(tasks.workspaceId, workspace.id), eq(tasks.id, id)))
          .limit(1);
        if (!row || row.deletedAt !== null) {
          return { kind: "missing" };
        }
        if (Object.keys(changes).length === 0) {
          return { kind: "ok", details: await taskDetailsFor(tx, workspace.id, row) };
        }
        const plannedChanged =
          changes.plannedFor !== undefined && changes.plannedFor !== row.plannedFor;
        const nextPlannedFor =
          changes.plannedFor !== undefined ? changes.plannedFor : row.plannedFor;
        if (plannedChanged) {
          const action = nextPlannedFor === null ? "unplan" : "plan";
          const outstanding = hasOutstanding(await stepsFor(tx, workspace.id, row.id));
          if (!taskTransition(row.status, action, outstanding).allowed) {
            return { kind: "conflict" };
          }
        }
        if (changes.position !== undefined) {
          if (row.status !== "open") {
            return { kind: "conflict" };
          }
          if (nextPlannedFor === null) {
            return { kind: "invalid-position" };
          }
        }
        let nextRank = row.rank;
        let needsRank = false;
        if (plannedChanged) {
          if (nextPlannedFor === null) {
            nextRank = null;
          } else {
            needsRank = true;
          }
        } else if (changes.position !== undefined) {
          needsRank = true;
        } else if (
          nextPlannedFor !== null &&
          row.rank === null &&
          changes.plannedFor !== undefined
        ) {
          needsRank = true;
        }
        if (needsRank) {
          if (nextPlannedFor === null) {
            return { kind: "invalid-position" };
          }
          const resolved = await resolveRank(
            tx,
            workspace.id,
            nextPlannedFor,
            changes.position,
            row.id,
          );
          if (resolved.kind !== "ok") {
            return resolved;
          }
          nextRank = resolved.rank;
        }
        let nextTrigger = changes.trigger !== undefined ? changes.trigger : row.trigger;
        if (plannedChanged && nextPlannedFor === null && changes.trigger === undefined) {
          nextTrigger = null;
        }
        const updated = tx.amend(tasks, row, {
          title: changes.title !== undefined ? changes.title : row.title,
          description: changes.description !== undefined ? changes.description : row.description,
          trigger: nextTrigger,
          deadline: changes.deadline !== undefined ? changes.deadline : row.deadline,
          plannedFor: nextPlannedFor,
          rank: nextRank,
          updatedAt: at,
        });
        if (plannedChanged) {
          tx.insert(activityEvents, {
            id: ids.next(),
            workspaceId: workspace.id,
            type: nextPlannedFor === null ? "task_unplanned" : "task_planned",
            day: workspaceDay(at, workspace),
            at,
            taskId: id,
          });
        }
        return { kind: "ok", details: await taskDetailsFor(tx, workspace.id, updated) };
      });
    },

    async changeTaskStatus(workspace, id, action, at) {
      return atomically(db, workspace.id, async (tx): Promise<TaskMutation> => {
        const [row] = await tx
          .select()
          .from(tasks)
          .where(and(eq(tasks.workspaceId, workspace.id), eq(tasks.id, id)))
          .limit(1);
        if (!row || row.deletedAt !== null) {
          return { kind: "missing" };
        }
        const taskSteps = await stepsFor(tx, workspace.id, row.id);
        const next = taskTransition(row.status, action, hasOutstanding(taskSteps));
        if (!next.allowed) {
          return { kind: "conflict" };
        }
        let effectiveAt = at;
        if (action === "complete" || action === "drop") {
          const active = await runningSession(
            tx,
            workspace.id,
            and(eq(sessions.taskId, id), isNull(sessions.deletedAt)),
          );
          if (active) {
            effectiveAt = endNow(tx, workspace, active, at);
          }
        }
        const updated = tx.amend(tasks, row, {
          status: next.state,
          completedAt: next.state === "done" ? effectiveAt : null,
          updatedAt: effectiveAt,
        });
        const type = taskActivityType(action);
        if (type !== null) {
          tx.insert(activityEvents, {
            id: ids.next(),
            workspaceId: workspace.id,
            type,
            day: workspaceDay(effectiveAt, workspace),
            at: effectiveAt,
            taskId: id,
          });
        }
        return { kind: "ok", details: { task: updated, steps: taskSteps } };
      });
    },

    async addStep(workspace, taskId, step, at) {
      return atomically(db, workspace.id, async (tx): Promise<StepCreate> => {
        const task = await liveTask(tx, workspace.id, taskId);
        if (task === null) {
          return { kind: "missing-task" };
        }
        const resolved = await resolveStepRank(tx, workspace.id, taskId, step.position, null);
        if (resolved.kind !== "ok") {
          return resolved;
        }
        const row: StepRow = {
          id: step.id,
          workspaceId: workspace.id,
          taskId,
          content: step.content,
          rank: resolved.rank,
          completedAt: null,
          createdAt: at,
          updatedAt: at,
        };
        tx.insert(steps, row);
        const taskSteps = inRankOrder([...(await stepsFor(tx, workspace.id, taskId)), row]);
        return {
          kind: "ok",
          details: {
            task: reviveFor(tx, workspace, task, "add_step", taskSteps, at),
            steps: taskSteps,
          },
          step: row,
        };
      });
    },

    async updateStep(workspace, taskId, id, changes, at) {
      return atomically(db, workspace.id, async (tx): Promise<StepMutation> => {
        const task = await liveTask(tx, workspace.id, taskId);
        if (task === null) {
          return { kind: "missing-task" };
        }
        const [row] = await tx
          .select()
          .from(steps)
          .where(
            and(eq(steps.workspaceId, workspace.id), eq(steps.taskId, taskId), eq(steps.id, id)),
          )
          .limit(1);
        if (!row) {
          return { kind: "missing" };
        }
        if (Object.keys(changes).length === 0) {
          return {
            kind: "ok",
            details: await taskDetailsFor(tx, workspace.id, task),
            step: row,
          };
        }
        let rank = row.rank;
        if (changes.position !== undefined) {
          const resolved = await resolveStepRank(
            tx,
            workspace.id,
            taskId,
            changes.position,
            row.id,
          );
          if (resolved.kind !== "ok") {
            return resolved;
          }
          rank = resolved.rank;
        }
        const updated = tx.amend(steps, row, {
          content: changes.content !== undefined ? changes.content : row.content,
          rank,
          updatedAt: at,
        });
        return {
          kind: "ok",
          details: {
            task,
            steps: inRankOrder(
              (await stepsFor(tx, workspace.id, taskId)).map((step) =>
                step.id === id ? updated : step,
              ),
            ),
          },
          step: updated,
        };
      });
    },

    async setStepCompletion(workspace, taskId, id, complete, at) {
      return atomically(db, workspace.id, async (tx): Promise<StepMutation> => {
        const task = await liveTask(tx, workspace.id, taskId);
        if (task === null) {
          return { kind: "missing-task" };
        }
        const [row] = await tx
          .select()
          .from(steps)
          .where(
            and(eq(steps.workspaceId, workspace.id), eq(steps.taskId, taskId), eq(steps.id, id)),
          )
          .limit(1);
        if (!row) {
          return { kind: "missing" };
        }
        if ((row.completedAt !== null) === complete) {
          return {
            kind: "ok",
            details: await taskDetailsFor(tx, workspace.id, task),
            step: row,
          };
        }
        const updated = tx.amend(steps, row, { completedAt: complete ? at : null, updatedAt: at });
        if (complete) {
          tx.insert(activityEvents, {
            id: ids.next(),
            workspaceId: workspace.id,
            type: "step_completed",
            day: workspaceDay(at, workspace),
            at,
            taskId,
            stepId: id,
          });
        }
        const taskSteps = inRankOrder(
          (await stepsFor(tx, workspace.id, taskId)).map((step) =>
            step.id === id ? updated : step,
          ),
        );
        return {
          kind: "ok",
          details: {
            task: complete ? task : reviveFor(tx, workspace, task, "untick_step", taskSteps, at),
            steps: taskSteps,
          },
          step: updated,
        };
      });
    },

    async deleteStep(workspace, taskId, id) {
      return atomically(db, workspace.id, async (tx): Promise<StepDeletion> => {
        const task = await liveTask(tx, workspace.id, taskId);
        if (task === null) {
          return { kind: "missing-task" };
        }
        const [row] = await tx
          .select({ id: steps.id })
          .from(steps)
          .where(
            and(eq(steps.workspaceId, workspace.id), eq(steps.taskId, taskId), eq(steps.id, id)),
          )
          .limit(1);
        if (!row) {
          return { kind: "missing" };
        }
        tx.delete(steps, eq(steps.id, id));
        return { kind: "ok" };
      });
    },

    async createSession(workspace, session, now) {
      return atomically(db, workspace.id, async (tx): Promise<SessionCreate> => {
        const [tombstone] = await tx
          .select({ id: tombstones.id })
          .from(tombstones)
          .where(and(eq(tombstones.workspaceId, workspace.id), eq(tombstones.id, session.id)))
          .limit(1);
        if (tombstone) {
          return { kind: "tombstone" };
        }
        const [existing] = await tx
          .select()
          .from(sessions)
          .where(and(eq(sessions.workspaceId, workspace.id), eq(sessions.id, session.id)))
          .limit(1);
        if (existing) {
          const events = await sessionEventsFor(tx, workspace.id, existing.id);
          return { kind: "ok", details: { session: existing, events }, created: false };
        }
        const [taken] = await tx
          .select({ id: sessions.id })
          .from(sessions)
          .where(eq(sessions.id, session.id))
          .limit(1);
        if (taken) {
          return { kind: "id-taken" };
        }
        const active = await runningSession(tx, workspace.id, isNull(sessions.deletedAt));
        if (active !== null) {
          const settled = endIfAbandoned(tx, workspace, active, now);
          if (settled.session.endedAt === null) {
            return { kind: "active" };
          }
        }
        const [task] = await tx
          .select()
          .from(tasks)
          .where(and(eq(tasks.workspaceId, workspace.id), eq(tasks.id, session.taskId)))
          .limit(1);
        if (!task || task.deletedAt !== null) {
          return { kind: "missing-task" };
        }
        if (task.status !== "open") {
          return { kind: "task-not-open" };
        }
        const row: SessionRow = {
          ...NEW_SESSION,
          id: session.id,
          workspaceId: workspace.id,
          taskId: session.taskId,
          plannedFocusMinutes: session.plannedFocusMinutes,
          state: "focus",
          startedAt: session.at,
          endedAt: null,
          createdAt: session.at,
          updatedAt: session.at,
        };
        tx.insert(sessions, row);
        const start: SessionEventRow = {
          id: ids.next(),
          workspaceId: workspace.id,
          sessionId: row.id,
          type: "start",
          at: session.at,
          captureId: null,
          createdAt: now,
        };
        tx.insert(sessionEvents, start);
        tx.insert(activityEvents, {
          id: ids.next(),
          workspaceId: workspace.id,
          type: "session_started",
          day: workspaceDay(session.at, workspace),
          at: session.at,
          taskId: session.taskId,
          sessionId: row.id,
        });
        return { kind: "ok", details: { session: row, events: [start] }, created: true };
      });
    },

    // The session and its events are asked for together, so an event landing between two reads
    // cannot show up beside a session that has not heard of it.
    async getSession(workspaceId, id, includeDeleted) {
      const mine = and(eq(sessions.workspaceId, workspaceId), eq(sessions.id, id));
      const [[session], events] = await db.batch([
        db.select().from(sessions).where(mine).limit(1),
        sessionEventsOf(db, workspaceId, eq(sessionEvents.sessionId, id)),
      ]);
      if (!session || (!includeDeleted && session.deletedAt !== null)) {
        return null;
      }
      return { session, events };
    },

    async getActiveSession(workspaceId) {
      const active = and(
        eq(sessions.workspaceId, workspaceId),
        isNull(sessions.endedAt),
        isNull(sessions.deletedAt),
      );
      const [[session], events] = await db.batch([
        db.select().from(sessions).where(active).limit(1),
        sessionEventsOf(
          db,
          workspaceId,
          inArray(
            sessionEvents.sessionId,
            db.select({ id: sessions.id }).from(sessions).where(active),
          ),
        ),
      ]);
      return session ? { session, events } : null;
    },

    async applySessionEvent(workspace, id, event, now) {
      return atomically(db, workspace.id, async (tx): Promise<SessionMutation> => {
        const [row] = await tx
          .select()
          .from(sessions)
          .where(and(eq(sessions.workspaceId, workspace.id), eq(sessions.id, id)))
          .limit(1);
        if (!row || row.deletedAt !== null) {
          return { kind: "missing" };
        }
        const running = { session: row, events: await sessionEventsFor(tx, workspace.id, id) };
        const settled = endIfAbandoned(tx, workspace, running, now);
        const previous = lastEventAt(settled.events);
        if (previous !== null && event.at < previous) {
          return { kind: "earlier-event" };
        }
        const next = sessionTransition(settled.session.state, event.type);
        if (!next.allowed) {
          return { kind: "conflict" };
        }
        if (event.type === "end" && event.completeTask) {
          const [task] = await tx
            .select()
            .from(tasks)
            .where(and(eq(tasks.workspaceId, workspace.id), eq(tasks.id, row.taskId)))
            .limit(1);
          if (!task || task.deletedAt !== null || task.status !== "open") {
            return { kind: "conflict" };
          }
        }
        if (event.type === "end") {
          const details = endSession(tx, workspace, settled, event.at, now);
          if (event.completeTask) {
            tx.update(
              tasks,
              { status: "done", completedAt: event.at, updatedAt: event.at },
              and(eq(tasks.workspaceId, workspace.id), eq(tasks.id, row.taskId)),
            );
            tx.insert(activityEvents, {
              id: ids.next(),
              workspaceId: workspace.id,
              type: "task_completed",
              day: workspaceDay(event.at, workspace),
              at: event.at,
              taskId: row.taskId,
            });
          }
          return { kind: "ok", details };
        }
        let captureId: string | null = null;
        if (event.type === "interrupt" && event.note !== null) {
          const capture: CaptureRow = {
            ...NEW_CAPTURE,
            id: ids.next(),
            workspaceId: workspace.id,
            title: event.noteTitle,
            text: event.note,
            source: "interruption",
            payload: null,
            createdAt: event.at,
            updatedAt: now,
          };
          tx.insert(captures, capture);
          captureId = capture.id;
          tx.insert(activityEvents, {
            id: ids.next(),
            workspaceId: workspace.id,
            type: "capture_captured",
            day: workspaceDay(event.at, workspace),
            at: event.at,
            captureId: capture.id,
            source: "interruption",
          });
        }
        const recorded: SessionEventRow = {
          id: ids.next(),
          workspaceId: workspace.id,
          sessionId: id,
          type: event.type,
          at: event.at,
          captureId,
          createdAt: now,
        };
        tx.insert(sessionEvents, recorded);
        const updated = tx.amend(sessions, row, { state: next.state, updatedAt: event.at });
        const activityType =
          event.type === "interrupt"
            ? "session_interrupted"
            : event.type === "break"
              ? "session_break"
              : "session_resumed";
        tx.insert(activityEvents, {
          id: ids.next(),
          workspaceId: workspace.id,
          type: activityType,
          day: workspaceDay(event.at, workspace),
          at: event.at,
          captureId,
          taskId: row.taskId,
          sessionId: id,
        });
        const details = { session: updated, events: withEvent(settled.events, recorded) };
        return { kind: "ok", details };
      });
    },

    // One grouped read rather than a listing per day: a month grid asking day by day would be
    // forty-two requests for a row of dots.
    async plannedDays(workspaceId, from, to): Promise<PlannedDay[]> {
      const rows = await db
        .select({ day: tasks.plannedFor, total: sql<number>`count(*)` })
        .from(tasks)
        .where(
          and(
            eq(tasks.workspaceId, workspaceId),
            isNull(tasks.deletedAt),
            eq(tasks.status, "open"),
            isNotNull(tasks.plannedFor),
            gte(tasks.plannedFor, from),
            lte(tasks.plannedFor, to),
          ),
        )
        .groupBy(tasks.plannedFor)
        .orderBy(asc(tasks.plannedFor));

      return rows.flatMap((row) =>
        row.day === null ? [] : [{ day: row.day, tasks: Number(row.total) }],
      );
    },

    async previewClose(workspace, at): Promise<ClosePreview> {
      const day = workspaceDay(at, workspace);
      const rows = await db
        .select({ status: tasks.status, total: sql<number>`count(*)` })
        .from(tasks)
        .where(
          and(
            eq(tasks.workspaceId, workspace.id),
            isNull(tasks.deletedAt),
            eq(tasks.plannedFor, day),
          ),
        )
        .groupBy(tasks.status);
      const byStatus = new Map(rows.map((row) => [row.status, Number(row.total)]));
      const total = rows.reduce((sum, row) => sum + Number(row.total), 0);

      return {
        day,
        tasksPlanned: total,
        tasksDone: byStatus.get("done") ?? 0,
        tasksDropped: byStatus.get("dropped") ?? 0,
        tasksOpen: byStatus.get("open") ?? 0,
      };
    },

    async closeDay(workspace, carry, at) {
      return atomically(db, workspace.id, async (tx): Promise<CloseMutation> => {
        const day = workspaceDay(at, workspace);
        const planned = await tx
          .select()
          .from(tasks)
          .where(
            and(
              eq(tasks.workspaceId, workspace.id),
              isNull(tasks.deletedAt),
              eq(tasks.plannedFor, day),
            ),
          )
          .orderBy(
            sql`case when ${tasks.rank} is null then 1 else 0 end`,
            asc(tasks.rank),
            asc(tasks.id),
          );
        const byId = new Map(planned.map((row) => [row.id, row]));
        for (const entry of carry) {
          const row = byId.get(entry.id);
          if (!row) {
            const [existing] = await tx
              .select({ id: tasks.id })
              .from(tasks)
              .where(
                and(
                  eq(tasks.workspaceId, workspace.id),
                  eq(tasks.id, entry.id),
                  isNull(tasks.deletedAt),
                ),
              )
              .limit(1);
            return existing
              ? { kind: "task-not-today", id: entry.id }
              : { kind: "missing-task", id: entry.id };
          }
          if (row.status !== "open") {
            return { kind: "task-not-open", id: entry.id };
          }
          if (entry.plannedFor <= day) {
            return { kind: "invalid-day", id: entry.id };
          }
        }
        const carryTo = new Map(carry.map((entry) => [entry.id, entry.plannedFor]));
        // Several tasks can go to one day, and none of them is there yet to be read back.
        const lastRanks = new Map<CalendarDate, string>();
        let carried = 0;
        let returned = 0;
        for (const row of planned) {
          if (row.status !== "open") {
            continue;
          }
          const target = carryTo.get(row.id);
          if (target !== undefined) {
            const last = lastRanks.get(target);
            const resolved: RankResult =
              last === undefined
                ? await resolveRank(tx, workspace.id, target, undefined, row.id)
                : { kind: "ok", rank: rankBetween(last, null) };
            if (resolved.kind !== "ok") {
              throw new Error("A carried task could not be ranked");
            }
            lastRanks.set(target, resolved.rank);
            const nextTimesCarried = row.timesCarried + 1;
            tx.amend(tasks, row, {
              plannedFor: target,
              rank: resolved.rank,
              timesCarried: nextTimesCarried,
              updatedAt: at,
            });
            tx.insert(activityEvents, {
              id: ids.next(),
              workspaceId: workspace.id,
              type: "task_carried",
              day,
              at,
              taskId: row.id,
              timesCarried: nextTimesCarried,
            });
            carried += 1;
          } else {
            tx.amend(tasks, row, {
              plannedFor: null,
              rank: null,
              trigger: null,
              updatedAt: at,
            });
            tx.insert(activityEvents, {
              id: ids.next(),
              workspaceId: workspace.id,
              type: "task_returned",
              day,
              at,
              taskId: row.id,
            });
            returned += 1;
          }
        }
        const summary = {
          day,
          tasksPlanned: planned.length,
          tasksCarried: carried,
          tasksReturned: returned,
        };
        tx.insert(activityEvents, {
          id: ids.next(),
          workspaceId: workspace.id,
          type: "close",
          day,
          at,
          tasksPlanned: summary.tasksPlanned,
          tasksCarried: summary.tasksCarried,
          tasksReturned: summary.tasksReturned,
        });
        return { kind: "ok", summary };
      });
    },

    async dailyStats(workspaceId, from, to, at) {
      const span = daysBetween(from, to);
      if (span < 0) {
        return [];
      }
      const days = Array.from({ length: span + 1 }, (_, offset) => addDays(from, offset));
      return atomically(db, workspaceId, async (tx): Promise<DailyStats[]> => {
        const byDay = new Map<CalendarDate, DailyStats>(
          days.map((day) => [
            day,
            {
              workspaceId,
              day,
              capturesCaptured: 0,
              capturesProcessed: 0,
              tasksCreated: 0,
              tasksPlanned: null,
              tasksCompleted: 0,
              tasksDropped: 0,
              tasksCarried: null,
              tasksReturned: null,
              sessions: 0,
              focusMs: 0,
              breakMs: 0,
              interruptedMs: 0,
              interruptions: 0,
              swept: false,
              closed: false,
              computedAt: at,
            },
          ]),
        );
        const events = await tx
          .select()
          .from(activityEvents)
          .where(
            and(
              eq(activityEvents.workspaceId, workspaceId),
              gte(activityEvents.day, from),
              lte(activityEvents.day, to),
            ),
          )
          .orderBy(
            asc(activityEvents.day),
            asc(activityEvents.at),
            // Equal timestamps keep their append order, so the latest close wins.
            asc(sql`activity_events.rowid`),
          );
        for (const event of events) {
          const stats = byDay.get(event.day);
          if (!stats) {
            continue;
          }
          switch (event.type) {
            case "capture_captured":
              stats.capturesCaptured += 1;
              break;
            case "capture_processed":
              stats.capturesProcessed += 1;
              stats.swept = true;
              break;
            case "task_created":
              stats.tasksCreated += 1;
              break;
            case "task_completed":
              stats.tasksCompleted += 1;
              break;
            case "task_dropped":
              stats.tasksDropped += 1;
              break;
            case "session_ended":
              stats.sessions += 1;
              stats.focusMs += event.focusMs ?? 0;
              stats.breakMs += event.breakMs ?? 0;
              stats.interruptedMs += event.interruptedMs ?? 0;
              stats.interruptions += event.interruptions ?? 0;
              break;
            case "close":
              stats.closed = true;
              stats.tasksPlanned = event.tasksPlanned;
              stats.tasksCarried = event.tasksCarried;
              stats.tasksReturned = event.tasksReturned;
              break;
          }
        }
        const rows = [...byDay.values()];
        const stored = await tx
          .select()
          .from(dailyStats)
          .where(
            and(
              eq(dailyStats.workspaceId, workspaceId),
              gte(dailyStats.day, from),
              lte(dailyStats.day, to),
            ),
          );
        const before = new Map(stored.map((row) => [row.day, row]));
        for (const row of rows) {
          // D1 meters rows written, and a long range read again has almost nothing new in it.
          if (sameReading(before.get(row.day), row)) {
            continue;
          }
          tx.write(
            db
              .insert(dailyStats)
              .values(row)
              .onConflictDoUpdate({
                target: [dailyStats.workspaceId, dailyStats.day],
                set: {
                  capturesCaptured: row.capturesCaptured,
                  capturesProcessed: row.capturesProcessed,
                  tasksCreated: row.tasksCreated,
                  tasksPlanned: row.tasksPlanned,
                  tasksCompleted: row.tasksCompleted,
                  tasksDropped: row.tasksDropped,
                  tasksCarried: row.tasksCarried,
                  tasksReturned: row.tasksReturned,
                  sessions: row.sessions,
                  focusMs: row.focusMs,
                  breakMs: row.breakMs,
                  interruptedMs: row.interruptedMs,
                  interruptions: row.interruptions,
                  swept: row.swept,
                  closed: row.closed,
                  computedAt: row.computedAt,
                },
              }),
          );
        }
        return rows;
      });
    },

    async eraseActivity(workspaceId) {
      await atomically(db, workspaceId, async (tx) => {
        tx.delete(dailyStats, eq(dailyStats.workspaceId, workspaceId));
        tx.delete(activityEvents, eq(activityEvents.workspaceId, workspaceId));
      });
    },

    async deleteCapture(workspace, id, at) {
      return atomically(db, workspace.id, async (tx): Promise<DeleteMutation> => {
        const [row] = await tx
          .select()
          .from(captures)
          .where(
            and(
              eq(captures.workspaceId, workspace.id),
              eq(captures.id, id),
              isNull(captures.deletedAt),
            ),
          )
          .limit(1);
        if (!row) {
          return { kind: "missing" };
        }
        tx.amend(captures, row, { deletedAt: at, deletionToken: ids.next(), updatedAt: at });
        return { kind: "ok" };
      });
    },

    async deleteCapturePermanently(workspace, id, at) {
      return atomically(db, workspace.id, async (tx): Promise<DeleteMutation> => {
        const [row] = await tx
          .select({ id: captures.id })
          .from(captures)
          .where(and(eq(captures.workspaceId, workspace.id), eq(captures.id, id)))
          .limit(1);
        if (!row) {
          return { kind: "missing" };
        }
        tx.delete(captures, eq(captures.id, id));
        tx.insert(activityEvents, {
          id: ids.next(),
          workspaceId: workspace.id,
          type: "capture_deleted",
          day: workspaceDay(at, workspace),
          at,
          captureId: id,
        });
        tx.insert(tombstones, { id, workspaceId: workspace.id, kind: "capture", deletedAt: at });
        await movePurgeMarker(tx, workspace.id, at);
        return { kind: "ok" };
      });
    },

    async clearProcessedCaptures(workspace, before, at) {
      const conditions: SQL[] = [
        eq(captures.workspaceId, workspace.id),
        isNotNull(captures.processedAt),
        isNull(captures.deletedAt),
      ];
      if (before !== null) {
        conditions.push(lt(captures.processedAt, before));
      }
      // One token for the whole batch, so undoing the clear takes the token it was answered
      // with rather than one per row the client never saw.
      return atomically(db, workspace.id, async (tx) => {
        const rows = await tx
          .select({ id: captures.id })
          .from(captures)
          .where(and(...conditions));
        if (rows.length === 0) {
          return { cleared: 0, deletionToken: null };
        }
        const token = ids.next();
        tx.update(
          captures,
          { deletedAt: at, deletionToken: token, updatedAt: at },
          and(...conditions),
        );
        return { cleared: rows.length, deletionToken: token };
      });
    },

    async restoreCapture(workspace, id, token, at) {
      return atomically(db, workspace.id, async (tx) => {
        const [row] = await tx
          .select()
          .from(captures)
          .where(and(eq(captures.workspaceId, workspace.id), eq(captures.id, id)))
          .limit(1);
        if (!row) {
          return { kind: "missing" };
        }
        if (row.deletedAt === null) {
          return { kind: "not-deleted" };
        }
        if (token !== null && row.deletionToken !== token) {
          return { kind: "token-mismatch" };
        }
        const updated = tx.amend(captures, row, {
          deletedAt: null,
          deletionToken: null,
          updatedAt: at,
        });
        return { kind: "ok", record: updated };
      });
    },

    async deleteTask(workspace, id, at) {
      return atomically(db, workspace.id, async (tx) => {
        const [row] = await tx
          .select()
          .from(tasks)
          .where(and(eq(tasks.workspaceId, workspace.id), eq(tasks.id, id)))
          .limit(1);
        if (!row || row.deletedAt !== null) {
          return { kind: "missing" };
        }
        const active = await runningSession(
          tx,
          workspace.id,
          and(eq(sessions.taskId, id), isNull(sessions.deletedAt)),
        );
        const effectiveAt = active ? endNow(tx, workspace, active, at) : at;
        const token = ids.next();
        tx.amend(tasks, row, {
          deletedAt: effectiveAt,
          deletionToken: token,
          updatedAt: effectiveAt,
        });
        tx.update(
          sessions,
          { deletedAt: effectiveAt, deletionToken: token, updatedAt: effectiveAt },
          and(
            eq(sessions.workspaceId, workspace.id),
            eq(sessions.taskId, id),
            isNull(sessions.deletedAt),
          ),
        );
        return { kind: "ok" };
      });
    },

    async deleteTaskPermanently(workspace, id, at) {
      return atomically(db, workspace.id, async (tx): Promise<DeleteMutation> => {
        const [row] = await tx
          .select({ id: tasks.id })
          .from(tasks)
          .where(and(eq(tasks.workspaceId, workspace.id), eq(tasks.id, id)))
          .limit(1);
        if (!row) {
          return { kind: "missing" };
        }
        // The session row is about to go, so ending it first is the only chance the log gets
        // to record the time it measured. A tombstoned task has already been through this.
        const active = await runningSession(tx, workspace.id, eq(sessions.taskId, id));
        const effectiveAt = active ? endNow(tx, workspace, active, at) : at;
        const removedSessions = await tx
          .select({ id: sessions.id })
          .from(sessions)
          .where(and(eq(sessions.workspaceId, workspace.id), eq(sessions.taskId, id)));
        // Steps, sessions and session events all cascade from the task, so nothing is retained,
        // and the cascade reaches live sessions as well as tombstoned ones.
        tx.delete(tasks, eq(tasks.id, id));
        tx.insert(activityEvents, {
          id: ids.next(),
          workspaceId: workspace.id,
          type: "task_deleted",
          day: workspaceDay(effectiveAt, workspace),
          at: effectiveAt,
          taskId: id,
        });
        for (const session of removedSessions) {
          tx.insert(activityEvents, {
            id: ids.next(),
            workspaceId: workspace.id,
            type: "session_deleted",
            day: workspaceDay(effectiveAt, workspace),
            at: effectiveAt,
            sessionId: session.id,
            taskId: id,
          });
        }
        tx.insert(tombstones, {
          id,
          workspaceId: workspace.id,
          kind: "task",
          deletedAt: effectiveAt,
        });
        for (const session of removedSessions) {
          tx.insert(tombstones, {
            id: session.id,
            workspaceId: workspace.id,
            kind: "session",
            deletedAt: effectiveAt,
          });
        }
        await movePurgeMarker(tx, workspace.id, effectiveAt);
        return { kind: "ok" };
      });
    },

    async restoreTask(workspace, id, token, at) {
      return atomically(db, workspace.id, async (tx) => {
        const [row] = await tx
          .select()
          .from(tasks)
          .where(and(eq(tasks.workspaceId, workspace.id), eq(tasks.id, id)))
          .limit(1);
        if (!row) {
          return { kind: "missing" };
        }
        if (row.deletedAt === null) {
          return { kind: "not-deleted" };
        }
        if (token !== null && row.deletionToken !== token) {
          return { kind: "token-mismatch" };
        }
        // The sessions to bring back are the ones hidden by this task's delete, which is the
        // task's own token rather than whatever the caller sent, since it may have sent none.
        // A row deleted before the token column existed carries none, and an independently
        // deleted session would match that emptiness too, so fall back to the delete's own
        // timestamp, which a cascade writes to both rows.
        const sharedToken = row.deletionToken;
        const cascadedBy = and(
          eq(sessions.workspaceId, workspace.id),
          eq(sessions.taskId, id),
          sharedToken === null
            ? and(isNull(sessions.deletionToken), eq(sessions.deletedAt, row.deletedAt))
            : eq(sessions.deletionToken, sharedToken),
        );
        const cascaded = await tx.select().from(sessions).where(cascadedBy);
        if (cascaded.some((session) => session.endedAt === null)) {
          const [otherActive] = await tx
            .select({ id: sessions.id })
            .from(sessions)
            .where(
              and(
                eq(sessions.workspaceId, workspace.id),
                isNull(sessions.endedAt),
                isNull(sessions.deletedAt),
              ),
            )
            .limit(1);
          if (otherActive) {
            return { kind: "active-session" };
          }
        }
        const updated = tx.amend(tasks, row, {
          deletedAt: null,
          deletionToken: null,
          updatedAt: at,
        });
        tx.update(sessions, { deletedAt: null, deletionToken: null, updatedAt: at }, cascadedBy);
        return { kind: "ok", record: await taskDetailsFor(tx, workspace.id, updated) };
      });
    },

    async deleteSession(workspace, id, at) {
      return atomically(db, workspace.id, async (tx) => {
        const [row] = await tx
          .select()
          .from(sessions)
          .where(and(eq(sessions.workspaceId, workspace.id), eq(sessions.id, id)))
          .limit(1);
        if (!row || row.deletedAt !== null) {
          return { kind: "missing" };
        }
        const effectiveAt =
          row.endedAt === null
            ? endNow(
                tx,
                workspace,
                { session: row, events: await sessionEventsFor(tx, workspace.id, id) },
                at,
              )
            : at;
        tx.amend(sessions, row, {
          deletedAt: effectiveAt,
          deletionToken: ids.next(),
          updatedAt: effectiveAt,
        });
        return { kind: "ok" };
      });
    },

    async deleteSessionPermanently(workspace, id, at) {
      return atomically(db, workspace.id, async (tx): Promise<DeleteMutation> => {
        const [row] = await tx
          .select()
          .from(sessions)
          .where(and(eq(sessions.workspaceId, workspace.id), eq(sessions.id, id)))
          .limit(1);
        if (!row) {
          return { kind: "missing" };
        }
        const effectiveAt =
          row.endedAt === null
            ? endNow(
                tx,
                workspace,
                { session: row, events: await sessionEventsFor(tx, workspace.id, id) },
                at,
              )
            : at;
        // The events cascade from the session, which is the whole record of that time.
        tx.delete(sessions, eq(sessions.id, id));
        tx.insert(activityEvents, {
          id: ids.next(),
          workspaceId: workspace.id,
          type: "session_deleted",
          day: workspaceDay(effectiveAt, workspace),
          at: effectiveAt,
          sessionId: id,
        });
        tx.insert(tombstones, {
          id,
          workspaceId: workspace.id,
          kind: "session",
          deletedAt: effectiveAt,
        });
        await movePurgeMarker(tx, workspace.id, effectiveAt);
        return { kind: "ok" };
      });
    },

    async restoreSession(workspace, id, token, at) {
      return atomically(db, workspace.id, async (tx) => {
        const [row] = await tx
          .select()
          .from(sessions)
          .where(and(eq(sessions.workspaceId, workspace.id), eq(sessions.id, id)))
          .limit(1);
        if (!row) {
          return { kind: "missing" };
        }
        if (row.deletedAt === null) {
          return { kind: "not-deleted" };
        }
        if (token !== null && row.deletionToken !== token) {
          return { kind: "token-mismatch" };
        }
        const [task] = await tx
          .select({ deletedAt: tasks.deletedAt })
          .from(tasks)
          .where(and(eq(tasks.workspaceId, workspace.id), eq(tasks.id, row.taskId)))
          .limit(1);
        if (task?.deletedAt !== null && task?.deletedAt !== undefined) {
          return { kind: "parent-deleted" };
        }
        if (row.endedAt === null) {
          const [otherActive] = await tx
            .select({ id: sessions.id })
            .from(sessions)
            .where(
              and(
                eq(sessions.workspaceId, workspace.id),
                isNull(sessions.endedAt),
                isNull(sessions.deletedAt),
              ),
            )
            .limit(1);
          if (otherActive) {
            return { kind: "active-session" };
          }
        }
        const updated = tx.amend(sessions, row, {
          deletedAt: null,
          deletionToken: null,
          updatedAt: at,
        });
        return { kind: "ok", record: updated };
      });
    },

    // Emptying is the whole trash in one transaction, and the log must not be able to tell that
    // from the same rows going one at a time: an event and a tombstone per record, as the
    // per-row permanent deletes write, and the resync marker moved once for the batch.
    async emptyTrash(workspace, at) {
      return atomically(db, workspace.id, async (tx) => {
        const day = workspaceDay(at, workspace);
        const doomedCaptures = await tx
          .select({ id: captures.id })
          .from(captures)
          .where(and(eq(captures.workspaceId, workspace.id), isNotNull(captures.deletedAt)));
        const doomedTasks = await tx
          .select({ id: tasks.id })
          .from(tasks)
          .where(and(eq(tasks.workspaceId, workspace.id), isNotNull(tasks.deletedAt)));
        // Deleting a task soft-deletes its sessions too, so every session that goes with one is
        // already here; the rest are sessions deleted on their own, under a task still live.
        const doomedSessions = await tx
          .select({ id: sessions.id, taskId: sessions.taskId })
          .from(sessions)
          .where(and(eq(sessions.workspaceId, workspace.id), isNotNull(sessions.deletedAt)));

        if (
          doomedCaptures.length === 0 &&
          doomedTasks.length === 0 &&
          doomedSessions.length === 0
        ) {
          return { captures: 0, tasks: 0, sessions: 0 };
        }

        if (doomedCaptures.length > 0) {
          tx.delete(
            captures,
            idIn(
              captures.id,
              doomedCaptures.map((row) => row.id),
            ),
          );
        }
        // Steps, sessions and session events cascade from the task, which is why the sessions
        // are read before this and not after.
        if (doomedTasks.length > 0) {
          tx.delete(
            tasks,
            idIn(
              tasks.id,
              doomedTasks.map((row) => row.id),
            ),
          );
        }
        if (doomedSessions.length > 0) {
          tx.delete(
            sessions,
            idIn(
              sessions.id,
              doomedSessions.map((row) => row.id),
            ),
          );
        }

        for (const row of doomedCaptures) {
          tx.insert(activityEvents, {
            id: ids.next(),
            workspaceId: workspace.id,
            type: "capture_deleted",
            day,
            at,
            captureId: row.id,
          });
        }
        for (const row of doomedTasks) {
          tx.insert(activityEvents, {
            id: ids.next(),
            workspaceId: workspace.id,
            type: "task_deleted",
            day,
            at,
            taskId: row.id,
          });
        }
        for (const row of doomedSessions) {
          tx.insert(activityEvents, {
            id: ids.next(),
            workspaceId: workspace.id,
            type: "session_deleted",
            day,
            at,
            sessionId: row.id,
            taskId: row.taskId,
          });
        }

        const graves = [
          ...doomedCaptures.map((row) => ({ id: row.id, kind: "capture" as const })),
          ...doomedTasks.map((row) => ({ id: row.id, kind: "task" as const })),
          ...doomedSessions.map((row) => ({ id: row.id, kind: "session" as const })),
        ];
        for (const grave of graves) {
          tx.insert(tombstones, {
            id: grave.id,
            workspaceId: workspace.id,
            kind: grave.kind,
            deletedAt: at,
          });
        }
        await movePurgeMarker(tx, workspace.id, at);

        return {
          captures: doomedCaptures.length,
          tasks: doomedTasks.length,
          sessions: doomedSessions.length,
        };
      });
    },

    async cleanup(workspaceId, at) {
      return atomically(db, workspaceId, async (tx) => {
        const [workspace] = await tx
          .select(workspaceColumns)
          .from(workspaces)
          .where(eq(workspaces.id, workspaceId))
          .limit(1);
        if (!workspace) {
          return { purged: false, payloadsCleared: 0, sessionsEnded: 0 };
        }
        // A session left on a break outlives the tab it was started in, so the clean-up is what
        // closes it: nothing else runs when the user is not there.
        const running = await tx
          .select()
          .from(sessions)
          .where(
            and(
              eq(sessions.workspaceId, workspaceId),
              isNull(sessions.endedAt),
              isNull(sessions.deletedAt),
            ),
          );
        let sessionsEnded = 0;
        for (const session of running) {
          const events = await sessionEventsFor(tx, workspaceId, session.id);
          const settled = endIfAbandoned(tx, workspace, { session, events }, at);
          if (settled.session.endedAt !== null) {
            sessionsEnded += 1;
          }
        }
        let purged = false;
        const cutoff =
          workspace.purgeAfterDays === null ? null : at - workspace.purgeAfterDays * DAY_MS;
        if (cutoff !== null) {
          for (const table of [captures, tasks, sessions]) {
            const expired = and(
              eq(table.workspaceId, workspaceId),
              isNotNull(table.deletedAt),
              lte(table.deletedAt, cutoff),
            );
            const [found] = await tx.select({ id: table.id }).from(table).where(expired).limit(1);
            if (found) {
              tx.delete(table, expired);
              purged = true;
            }
          }
        }
        if (purged) {
          await movePurgeMarker(tx, workspaceId, at);
        }
        const payloadRows = await tx
          .select()
          .from(captures)
          .where(
            and(
              eq(captures.workspaceId, workspaceId),
              or(isNotNull(captures.payload), isNotNull(captures.payloadExpiresAt)),
            ),
          );
        let payloadsCleared = 0;
        for (const capture of payloadRows) {
          if (cutoff !== null && capture.deletedAt !== null && capture.deletedAt <= cutoff) {
            continue;
          }
          if (capture.payload === null) {
            if (capture.payloadExpiresAt !== null) {
              tx.update(captures, { payloadExpiresAt: null }, eq(captures.id, capture.id));
            }
            continue;
          }
          const next = nextPayloadExpiry(capture, workspace, null);
          if (next <= at) {
            tx.update(
              captures,
              { payload: null, payloadExpiresAt: null, updatedAt: at },
              eq(captures.id, capture.id),
            );
            payloadsCleared += 1;
          } else if (next !== capture.payloadExpiresAt) {
            tx.update(captures, { payloadExpiresAt: next }, eq(captures.id, capture.id));
          }
        }
        return { purged, payloadsCleared, sessionsEnded };
      });
    },
  };
}
