import type { Database } from "@db/client";
import { activityEvents, items, tasks, workspaces } from "@db/schema";
import {
  type IdGenerator,
  type ItemMutation,
  itemState,
  itemTransition,
  type Repository,
  workspaceDay,
} from "@oriel/core";
import { and, asc, desc, eq, gte, isNull, lt, or, type SQL } from "drizzle-orm";

export function createRepository(db: Database, ids: IdGenerator): Repository {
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
      if (query.before) {
        const older = or(
          lt(items.createdAt, query.before.createdAt),
          and(eq(items.createdAt, query.before.createdAt), lt(items.id, query.before.id)),
        );
        if (older) {
          conditions.push(older);
        }
      }
      return db
        .select()
        .from(items)
        .where(and(...conditions))
        .orderBy(desc(items.createdAt), desc(items.id))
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
        const created = await tx
          .insert(tasks)
          .values(
            drafts.map((draft) => ({
              id: draft.id,
              workspaceId: workspace.id,
              itemId: id,
              title: draft.title,
              nextAction: draft.nextAction,
              trigger: draft.trigger,
              deadline: draft.deadline,
              plannedFor: draft.plannedFor,
              createdAt: at,
              updatedAt: at,
            })),
          )
          .returning();
        if (created.length > 0) {
          await tx.insert(activityEvents).values(
            created.map((task) => ({
              id: ids.next(),
              workspaceId: workspace.id,
              type: "task_created" as const,
              day,
              at,
              itemId: id,
              taskId: task.id,
            })),
          );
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
  };
}
