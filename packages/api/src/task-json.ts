import { z } from "@hono/zod-openapi";
import { TASK_STATUSES, type Task } from "@oriel/core";

export const TaskJson = z
  .object({
    id: z.string(),
    item_id: z.string().nullable(),
    title: z.string(),
    next_action: z.string(),
    trigger: z.string().nullable(),
    deadline: z.iso.date().nullable(),
    planned_for: z.iso.date().nullable(),
    rank: z.string().nullable(),
    status: z.enum(TASK_STATUSES),
    times_carried: z.int(),
    completed_at: z.int().nullable(),
    deleted_at: z.int().nullable(),
    deletion_token: z.string().nullable(),
    created_at: z.int(),
    updated_at: z.int(),
  })
  .openapi("Task");

export const TaskText = z
  .string()
  .refine((value) => value.trim().length > 0, "must not be blank")
  .refine((value) => !value.includes("\0"), "must not contain NUL");

export const FreeText = z.string().refine((value) => !value.includes("\0"), "must not contain NUL");

export function toTask(task: Task): z.infer<typeof TaskJson> {
  return {
    id: task.id,
    item_id: task.itemId,
    title: task.title,
    next_action: task.nextAction,
    trigger: task.trigger,
    deadline: task.deadline,
    planned_for: task.plannedFor,
    rank: task.rank,
    status: task.status,
    times_carried: task.timesCarried,
    completed_at: task.completedAt,
    deleted_at: task.deletedAt,
    deletion_token: task.deletionToken,
    created_at: task.createdAt,
    updated_at: task.updatedAt,
  };
}
