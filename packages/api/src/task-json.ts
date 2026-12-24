import { z } from "@hono/zod-openapi";
import { nextAction, TASK_STATUSES, type TaskDetails } from "@oriel/core";

export const TaskJson = z
  .object({
    id: z.string(),
    title: z.string(),
    description: z.string().nullable(),
    next_action: z
      .string()
      .nullable()
      .openapi({ description: "The first incomplete step, or null when none is outstanding" }),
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

// A step with a title and a body is a task, so a step is one line wherever one is written.
export const StepText = TaskText.refine(
  (value) => !/[\n\r]/.test(value),
  "must be one line",
).openapi({ description: "One line: a step has no body of its own" });

export const FreeText = z.string().refine((value) => !value.includes("\0"), "must not contain NUL");

export function toTask({ task, steps }: TaskDetails): z.infer<typeof TaskJson> {
  return {
    id: task.id,
    title: task.title,
    description: task.description,
    next_action: nextAction(steps)?.content ?? null,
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
