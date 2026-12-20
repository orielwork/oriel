import type { Database } from "@db/client";
import {
  activityEvents,
  items,
  type SessionEventRow,
  type SessionRow,
  sessionEvents,
  sessions,
  type TaskRow,
  tasks,
  workspaces,
} from "@db/schema";
import {
  type CalendarDate,
  type IdGenerator,
  type ItemMutation,
  itemState,
  itemTransition,
  type Repository,
  rankBetween,
  type SessionCreate,
  type SessionDetails,
  type SessionMutation,
  sessionDurations,
  sessionTransition,
  type TaskCreate,
  type TaskMutation,
  type TaskPosition,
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
  ne,
  or,
  type SQL,
  sql,
} from "drizzle-orm";

type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

type Reader = Database | Transaction;

async function sessionEventsFor(
  reader: Reader,
  workspaceId: string,
  sessionId: string,
): Promise<SessionEventRow[]> {
  return reader
    .select()
    .from(sessionEvents)
    .where(and(eq(sessionEvents.workspaceId, workspaceId), eq(sessionEvents.sessionId, sessionId)))
    .orderBy(
      asc(sessionEvents.at),
      // SQLite rowid preserves append order when events share an event time.
      asc(sql`session_events.rowid`),
    );
}

async function lastSessionEventAt(
  reader: Reader,
  workspaceId: string,
  sessionId: string,
): Promise<number | null> {
  const [last] = await reader
    .select({ at: sessionEvents.at })
    .from(sessionEvents)
    .where(and(eq(sessionEvents.workspaceId, workspaceId), eq(sessionEvents.sessionId, sessionId)))
    .orderBy(desc(sessionEvents.at), desc(sql`session_events.rowid`))
    .limit(1);
  return last?.at ?? null;
}

async function sessionDetailsFor(
  reader: Reader,
  workspaceId: string,
  id: string,
  includeDeleted: boolean,
): Promise<SessionDetails | null> {
  const [row] = await reader
    .select()
    .from(sessions)
    .where(and(eq(sessions.workspaceId, workspaceId), eq(sessions.id, id)))
    .limit(1);
  if (!row || (!includeDeleted && row.deletedAt !== null)) {
    return null;
  }
  return { session: row, events: await sessionEventsFor(reader, workspaceId, id) };
}

async function activeSessionFor(
  reader: Reader,
  workspaceId: string,
): Promise<SessionDetails | null> {
  const [row] = await reader
    .select()
    .from(sessions)
    .where(
      and(
        eq(sessions.workspaceId, workspaceId),
        isNull(sessions.endedAt),
        isNull(sessions.deletedAt),
      ),
    )
    .limit(1);
  if (!row) {
    return null;
  }
  return {
    session: row,
    events: await sessionEventsFor(reader, workspaceId, row.id),
  };
}

type RankResult =
  { kind: "ok"; rank: string } | { kind: "missing-reference" } | { kind: "invalid-position" };

async function orderedDayTasks(
  tx: Transaction,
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
  tx: Transaction,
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
  tx: Transaction,
  workspaceId: string,
  day: CalendarDate,
  position: TaskPosition | undefined,
  excludeId: string | null,
): Promise<RankResult> {
  let rows = await orderedDayTasks(tx, workspaceId, day, excludeId);
  const unranked = rows.filter((row) => row.rank === null);
  if (unranked.length > 0) {
    let last = (await dayRanks(tx, workspaceId, day, excludeId)).at(-1) ?? null;
    for (const row of unranked) {
      const rank = rankBetween(last, null);
      last = rank;
      await tx
        .update(tasks)
        .set({ rank })
        .where(and(eq(tasks.workspaceId, workspaceId), eq(tasks.id, row.id)));
    }
    rows = await orderedDayTasks(tx, workspaceId, day, excludeId);
  }
  const ranks = await dayRanks(tx, workspaceId, day, excludeId);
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

function taskActivityType(action: "complete" | "drop" | "reopen") {
  if (action === "complete") return "task_completed" as const;
  if (action === "drop") return "task_dropped" as const;
  return "task_reopened" as const;
}

export function createRepository(db: Database, ids: IdGenerator): Repository {
  async function endSession(
    tx: Transaction,
    workspace: Workspace,
    session: SessionRow,
    at: number,
    now: number,
  ): Promise<SessionRow> {
    await tx.insert(sessionEvents).values({
      id: ids.next(),
      workspaceId: workspace.id,
      sessionId: session.id,
      type: "end",
      at,
      createdAt: now,
    });
    const [updated] = await tx
      .update(sessions)
      .set({ state: "ended", endedAt: at, updatedAt: at })
      .where(and(eq(sessions.workspaceId, workspace.id), eq(sessions.id, session.id)))
      .returning();
    if (!updated) {
      throw new Error("The session update returned no row");
    }
    const events = await sessionEventsFor(tx, workspace.id, session.id);
    const durations = sessionDurations(events, at);
    await tx.insert(activityEvents).values({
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
    return updated;
  }

  return {
    async workspace(id) {
      const [row] = await db.select().from(workspaces).where(eq(workspaces.id, id));
      return row ?? null;
    },

    async updateWorkspace(id, changes, at) {
      const [row] = await db
        .update(workspaces)
        .set({ ...changes, updatedAt: at })
        .where(eq(workspaces.id, id))
        .returning();
      return row ?? null;
    },

    async createItem(workspace, item) {
      return db.transaction(async (tx) => {
        const [existing] = await tx
          .select()
          .from(items)
          .where(and(eq(items.id, item.id), eq(items.workspaceId, workspace.id)))
          .limit(1);
        if (existing) {
          return { item: existing, created: false };
        }
        const [row] = await tx
          .insert(items)
          .values({
            id: item.id,
            workspaceId: workspace.id,
            text: item.text,
            source: item.source,
            payload: item.payload,
            createdAt: item.createdAt,
            updatedAt: item.updatedAt,
          })
          .returning();
        if (!row) {
          throw new Error("The item insert returned no row");
        }
        await tx.insert(activityEvents).values({
          id: ids.next(),
          workspaceId: workspace.id,
          type: "item_captured",
          day: workspaceDay(item.createdAt, workspace),
          at: item.createdAt,
          itemId: item.id,
          source: item.source,
        });
        return { item: row, created: true };
      });
    },

    async getItem(workspaceId, id, includeDeleted) {
      const [row] = await db
        .select()
        .from(items)
        .where(and(eq(items.workspaceId, workspaceId), eq(items.id, id)))
        .limit(1);
      if (!row || (!includeDeleted && row.deletedAt !== null)) {
        return null;
      }
      const taskRows = await db
        .select()
        .from(tasks)
        .where(
          and(eq(tasks.workspaceId, workspaceId), eq(tasks.itemId, id), isNull(tasks.deletedAt)),
        )
        .orderBy(asc(tasks.createdAt), asc(tasks.id));
      return { item: row, tasks: taskRows };
    },

    async listItems(workspaceId, query) {
      const conditions: SQL[] = [eq(items.workspaceId, workspaceId)];
      if (query.view === "inbox") {
        conditions.push(isNull(items.outcome), gte(items.createdAt, query.cutoff));
      } else {
        const archived = or(
          eq(items.outcome, "reference"),
          and(isNull(items.outcome), lt(items.createdAt, query.cutoff)),
        );
        if (archived) {
          conditions.push(archived);
        }
      }
      if (!query.includeDeleted) {
        conditions.push(isNull(items.deletedAt));
      }
      if (query.after) {
        const later = or(
          gt(items.createdAt, query.after.createdAt),
          and(eq(items.createdAt, query.after.createdAt), gt(items.id, query.after.id)),
        );
        if (later) {
          conditions.push(later);
        }
      }
      return db
        .select()
        .from(items)
        .where(and(...conditions))
        .orderBy(asc(items.createdAt), asc(items.id))
        .limit(query.limit);
    },

    async processItem(workspace, id, outcome, drafts, at) {
      return db.transaction(async (tx): Promise<ItemMutation> => {
        const [row] = await tx
          .select()
          .from(items)
          .where(and(eq(items.workspaceId, workspace.id), eq(items.id, id)))
          .limit(1);
        if (!row || row.deletedAt !== null) {
          return { kind: "missing" };
        }
        if (!itemTransition(itemState(row), outcome).allowed) {
          return { kind: "conflict" };
        }
        const [updated] = await tx
          .update(items)
          .set({ outcome, processedAt: at, updatedAt: at })
          .where(and(eq(items.workspaceId, workspace.id), eq(items.id, id)))
          .returning();
        if (!updated) {
          throw new Error("The item update returned no row");
        }
        const day = workspaceDay(at, workspace);
        await tx.insert(activityEvents).values({
          id: ids.next(),
          workspaceId: workspace.id,
          type: "item_processed",
          day,
          at,
          itemId: id,
          source: row.source,
          outcome,
          ageMs: at - row.createdAt,
        });
        if (outcome !== "task") {
          return { kind: "ok", item: updated, tasks: [] };
        }
        const created: TaskRow[] = [];
        for (const draft of drafts) {
          let rank: string | null = null;
          if (draft.plannedFor !== null) {
            const resolved = await resolveRank(tx, workspace.id, draft.plannedFor, undefined, null);
            if (resolved.kind !== "ok") {
              throw new Error("Assigning a rank to a task failed");
            }
            rank = resolved.rank;
          }
          const [task] = await tx
            .insert(tasks)
            .values({
              id: draft.id,
              workspaceId: workspace.id,
              itemId: id,
              title: draft.title,
              nextAction: draft.nextAction,
              trigger: draft.trigger,
              deadline: draft.deadline,
              plannedFor: draft.plannedFor,
              rank,
              createdAt: at,
              updatedAt: at,
            })
            .returning();
          if (!task) {
            throw new Error("The task insert returned no row");
          }
          created.push(task);
          await tx.insert(activityEvents).values({
            id: ids.next(),
            workspaceId: workspace.id,
            type: "task_created",
            day,
            at,
            itemId: id,
            taskId: task.id,
          });
          if (draft.plannedFor !== null) {
            await tx.insert(activityEvents).values({
              id: ids.next(),
              workspaceId: workspace.id,
              type: "task_planned",
              day,
              at,
              itemId: id,
              taskId: task.id,
            });
          }
        }
        return { kind: "ok", item: updated, tasks: created };
      });
    },

    async reopenItem(workspace, id, at) {
      return db.transaction(async (tx): Promise<ItemMutation> => {
        const [row] = await tx
          .select()
          .from(items)
          .where(and(eq(items.workspaceId, workspace.id), eq(items.id, id)))
          .limit(1);
        if (!row || row.deletedAt !== null) {
          return { kind: "missing" };
        }
        if (!itemTransition(itemState(row), "reopen").allowed) {
          return { kind: "conflict" };
        }
        const [updated] = await tx
          .update(items)
          .set({ outcome: null, processedAt: null, updatedAt: at })
          .where(and(eq(items.workspaceId, workspace.id), eq(items.id, id)))
          .returning();
        if (!updated) {
          throw new Error("The item update returned no row");
        }
        await tx.insert(activityEvents).values({
          id: ids.next(),
          workspaceId: workspace.id,
          type: "item_reopened",
          day: workspaceDay(at, workspace),
          at,
          itemId: id,
          source: row.source,
          outcome: row.outcome,
        });
        return { kind: "ok", item: updated, tasks: [] };
      });
    },

    async createTask(workspace, task, at) {
      return db.transaction(async (tx): Promise<TaskCreate> => {
        const [existing] = await tx
          .select()
          .from(tasks)
          .where(and(eq(tasks.workspaceId, workspace.id), eq(tasks.id, task.id)))
          .limit(1);
        if (existing) {
          return { kind: "ok", task: existing, created: false };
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
        const [row] = await tx
          .insert(tasks)
          .values({
            id: task.id,
            workspaceId: workspace.id,
            title: task.title,
            nextAction: task.nextAction,
            trigger: task.trigger,
            deadline: task.deadline,
            plannedFor: task.plannedFor,
            rank,
            createdAt: at,
            updatedAt: at,
          })
          .returning();
        if (!row) {
          throw new Error("The task insert returned no row");
        }
        const day = workspaceDay(at, workspace);
        await tx.insert(activityEvents).values({
          id: ids.next(),
          workspaceId: workspace.id,
          type: "task_created",
          day,
          at,
          taskId: row.id,
        });
        if (task.plannedFor !== null) {
          await tx.insert(activityEvents).values({
            id: ids.next(),
            workspaceId: workspace.id,
            type: "task_planned",
            day,
            at,
            taskId: row.id,
          });
        }
        return { kind: "ok", task: row, created: true };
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
      return row;
    },

    async listTasks(workspaceId, query) {
      const conditions: SQL[] = [eq(tasks.workspaceId, workspaceId)];
      if (!query.includeDeleted) {
        conditions.push(isNull(tasks.deletedAt));
      }
      if (query.view === "today") {
        conditions.push(eq(tasks.status, "open"), eq(tasks.plannedFor, query.today));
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
        return db
          .select()
          .from(tasks)
          .where(and(...conditions))
          .orderBy(
            sql`case when ${tasks.rank} is null then 1 else 0 end`,
            asc(tasks.rank),
            asc(tasks.id),
          )
          .limit(query.limit);
      }
      if (query.view === "backlog") {
        conditions.push(eq(tasks.status, "open"));
        const notToday = or(isNull(tasks.plannedFor), ne(tasks.plannedFor, query.today));
        if (notToday) {
          conditions.push(notToday);
        }
        if (query.after?.kind === "time") {
          const later = or(
            gt(tasks.createdAt, query.after.at),
            and(eq(tasks.createdAt, query.after.at), gt(tasks.id, query.after.id)),
          );
          if (later) {
            conditions.push(later);
          }
        }
        return db
          .select()
          .from(tasks)
          .where(and(...conditions))
          .orderBy(asc(tasks.createdAt), asc(tasks.id))
          .limit(query.limit);
      }
      conditions.push(inArray(tasks.status, ["done", "dropped"]));
      if (query.after?.kind === "time") {
        const later = or(
          lt(tasks.updatedAt, query.after.at),
          and(eq(tasks.updatedAt, query.after.at), gt(tasks.id, query.after.id)),
        );
        if (later) {
          conditions.push(later);
        }
      }
      return db
        .select()
        .from(tasks)
        .where(and(...conditions))
        .orderBy(desc(tasks.updatedAt), asc(tasks.id))
        .limit(query.limit);
    },

    async updateTask(workspace, id, changes, at) {
      return db.transaction(async (tx): Promise<TaskMutation> => {
        const [row] = await tx
          .select()
          .from(tasks)
          .where(and(eq(tasks.workspaceId, workspace.id), eq(tasks.id, id)))
          .limit(1);
        if (!row || row.deletedAt !== null) {
          return { kind: "missing" };
        }
        if (Object.keys(changes).length === 0) {
          return { kind: "ok", task: row };
        }
        const plannedChanged =
          changes.plannedFor !== undefined && changes.plannedFor !== row.plannedFor;
        const nextPlannedFor =
          changes.plannedFor !== undefined ? changes.plannedFor : row.plannedFor;
        if (plannedChanged) {
          const action = nextPlannedFor === null ? "unplan" : "plan";
          if (!taskTransition(row.status, action).allowed) {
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
        const [updated] = await tx
          .update(tasks)
          .set({
            title: changes.title !== undefined ? changes.title : row.title,
            nextAction: changes.nextAction !== undefined ? changes.nextAction : row.nextAction,
            trigger: nextTrigger,
            deadline: changes.deadline !== undefined ? changes.deadline : row.deadline,
            plannedFor: nextPlannedFor,
            rank: nextRank,
            updatedAt: at,
          })
          .where(and(eq(tasks.workspaceId, workspace.id), eq(tasks.id, id)))
          .returning();
        if (!updated) {
          throw new Error("The task update returned no row");
        }
        if (plannedChanged) {
          await tx.insert(activityEvents).values({
            id: ids.next(),
            workspaceId: workspace.id,
            type: nextPlannedFor === null ? "task_unplanned" : "task_planned",
            day: workspaceDay(at, workspace),
            at,
            taskId: id,
          });
        }
        return { kind: "ok", task: updated };
      });
    },

    async changeTaskStatus(workspace, id, action, at) {
      return db.transaction(async (tx): Promise<TaskMutation> => {
        const [row] = await tx
          .select()
          .from(tasks)
          .where(and(eq(tasks.workspaceId, workspace.id), eq(tasks.id, id)))
          .limit(1);
        if (!row || row.deletedAt !== null) {
          return { kind: "missing" };
        }
        const next = taskTransition(row.status, action);
        if (!next.allowed) {
          return { kind: "conflict" };
        }
        let effectiveAt = at;
        if (action === "complete" || action === "drop") {
          const [active] = await tx
            .select()
            .from(sessions)
            .where(
              and(
                eq(sessions.workspaceId, workspace.id),
                eq(sessions.taskId, id),
                isNull(sessions.endedAt),
                isNull(sessions.deletedAt),
              ),
            )
            .limit(1);
          if (active) {
            const lastAt = await lastSessionEventAt(tx, workspace.id, active.id);
            if (lastAt !== null && effectiveAt < lastAt) {
              effectiveAt = lastAt;
            }
            await endSession(tx, workspace, active, effectiveAt, effectiveAt);
          }
        }
        const [updated] = await tx
          .update(tasks)
          .set({
            status: next.state,
            completedAt: next.state === "done" ? effectiveAt : null,
            updatedAt: effectiveAt,
          })
          .where(and(eq(tasks.workspaceId, workspace.id), eq(tasks.id, id)))
          .returning();
        if (!updated) {
          throw new Error("The task update returned no row");
        }
        await tx.insert(activityEvents).values({
          id: ids.next(),
          workspaceId: workspace.id,
          type: taskActivityType(action),
          day: workspaceDay(effectiveAt, workspace),
          at: effectiveAt,
          taskId: id,
        });
        return { kind: "ok", task: updated };
      });
    },

    async createSession(workspace, session, now) {
      return db.transaction(async (tx): Promise<SessionCreate> => {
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
        const active = await activeSessionFor(tx, workspace.id);
        if (active !== null) {
          return { kind: "active" };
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
        const [row] = await tx
          .insert(sessions)
          .values({
            id: session.id,
            workspaceId: workspace.id,
            taskId: session.taskId,
            plannedFocusMinutes: session.plannedFocusMinutes,
            state: "focus",
            startedAt: session.at,
            endedAt: null,
            createdAt: session.at,
            updatedAt: session.at,
          })
          .returning();
        if (!row) {
          throw new Error("The session insert returned no row");
        }
        await tx.insert(sessionEvents).values({
          id: ids.next(),
          workspaceId: workspace.id,
          sessionId: row.id,
          type: "start",
          at: session.at,
          createdAt: now,
        });
        await tx.insert(activityEvents).values({
          id: ids.next(),
          workspaceId: workspace.id,
          type: "session_started",
          day: workspaceDay(session.at, workspace),
          at: session.at,
          taskId: session.taskId,
          sessionId: row.id,
        });
        const events = await sessionEventsFor(tx, workspace.id, row.id);
        return { kind: "ok", details: { session: row, events }, created: true };
      });
    },

    async getSession(workspaceId, id, includeDeleted) {
      return db.transaction(async (tx) => sessionDetailsFor(tx, workspaceId, id, includeDeleted));
    },

    async getActiveSession(workspaceId) {
      return db.transaction(async (tx) => activeSessionFor(tx, workspaceId));
    },

    async applySessionEvent(workspace, id, event, now) {
      return db.transaction(async (tx): Promise<SessionMutation> => {
        const [row] = await tx
          .select()
          .from(sessions)
          .where(and(eq(sessions.workspaceId, workspace.id), eq(sessions.id, id)))
          .limit(1);
        if (!row || row.deletedAt !== null) {
          return { kind: "missing" };
        }
        const previous = await lastSessionEventAt(tx, workspace.id, id);
        if (previous !== null && event.at < previous) {
          return { kind: "earlier-event" };
        }
        const next = sessionTransition(row.state, event.type);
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
          await endSession(tx, workspace, row, event.at, now);
          if (event.completeTask) {
            const [task] = await tx
              .update(tasks)
              .set({ status: "done", completedAt: event.at, updatedAt: event.at })
              .where(and(eq(tasks.workspaceId, workspace.id), eq(tasks.id, row.taskId)))
              .returning();
            if (!task) {
              throw new Error("The task update returned no row");
            }
            await tx.insert(activityEvents).values({
              id: ids.next(),
              workspaceId: workspace.id,
              type: "task_completed",
              day: workspaceDay(event.at, workspace),
              at: event.at,
              taskId: row.taskId,
            });
          }
          const details = await sessionDetailsFor(tx, workspace.id, id, false);
          if (!details) {
            throw new Error("The session disappeared after its update");
          }
          return { kind: "ok", details };
        }
        let itemId: string | null = null;
        if (event.type === "interrupt" && event.note !== null) {
          const [item] = await tx
            .insert(items)
            .values({
              id: ids.next(),
              workspaceId: workspace.id,
              text: event.note,
              source: "interruption",
              payload: null,
              createdAt: event.at,
              updatedAt: now,
            })
            .returning();
          if (!item) {
            throw new Error("The item insert returned no row");
          }
          itemId = item.id;
          await tx.insert(activityEvents).values({
            id: ids.next(),
            workspaceId: workspace.id,
            type: "item_captured",
            day: workspaceDay(event.at, workspace),
            at: event.at,
            itemId: item.id,
            source: "interruption",
          });
        }
        await tx.insert(sessionEvents).values({
          id: ids.next(),
          workspaceId: workspace.id,
          sessionId: id,
          type: event.type,
          at: event.at,
          itemId,
          createdAt: now,
        });
        const [updated] = await tx
          .update(sessions)
          .set({ state: next.state, updatedAt: event.at })
          .where(and(eq(sessions.workspaceId, workspace.id), eq(sessions.id, id)))
          .returning();
        if (!updated) {
          throw new Error("The session update returned no row");
        }
        const activityType =
          event.type === "interrupt"
            ? "session_interrupted"
            : event.type === "break"
              ? "session_break"
              : "session_resumed";
        await tx.insert(activityEvents).values({
          id: ids.next(),
          workspaceId: workspace.id,
          type: activityType,
          day: workspaceDay(event.at, workspace),
          at: event.at,
          itemId,
          taskId: row.taskId,
          sessionId: id,
        });
        const details = await sessionDetailsFor(tx, workspace.id, id, false);
        if (!details) {
          throw new Error("The session disappeared after its update");
        }
        return { kind: "ok", details };
      });
    },
  };
}
