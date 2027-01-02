import { type QueryClient, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/api/client";
import type { components } from "@/api/schema";
import { receive, send } from "@/api/send";
import { offerAgain } from "@/features/recovery/refused-work";
import { invalidateTasks } from "@/features/tasks/invalidate";
import { trashLandedCopy } from "@/features/tasks/save-task";
import { saveWaitingDescription } from "@/features/tasks/use-edit-task";
import type { ParkedTask } from "@/features/tasks/use-save-drafts";
import type { Task } from "@/features/tasks/use-tasks";
import { type Capture, type CapturePages, type CaptureView, capturesKey } from "./use-captures";

export type Processing = components["schemas"]["CaptureProcessing"];

function processedMessage(processing: ProcessCapture["processing"]): string {
  if ("task_id" in processing) {
    return "Added to the task.";
  }
  const tasks = processing.tasks ?? [];
  if (tasks.length === 0) {
    return "Marked not relevant.";
  }
  const done = tasks.filter((task) => task.already_done === true).length;
  const open = tasks.length - done;
  if (open === 0) {
    return done === 1 ? "Recorded as done." : `${done} tasks recorded as done.`;
  }
  if (done === 0) {
    return open === 1 ? "Task created, in the backlog." : `${open} tasks created, in the backlog.`;
  }
  return `${open} in the backlog, ${done} recorded as done.`;
}

interface DroppedCapture {
  capture: Capture;
  page: number;
  index: number;
}

async function dropCapture(
  client: QueryClient,
  view: CaptureView,
  id: string,
): Promise<DroppedCapture | undefined> {
  const key = capturesKey(view);
  await client.cancelQueries({ queryKey: key });

  let dropped: DroppedCapture | undefined;
  client.setQueryData<CapturePages>(key, (current) => {
    if (current === undefined) {
      return current;
    }
    return {
      ...current,
      pages: current.pages.map((page, pageIndex) => {
        const index = page.captures.findIndex((candidate) => candidate.id === id);
        const capture = page.captures[index];
        if (capture !== undefined) {
          dropped = { capture, page: pageIndex, index };
        }
        return { ...page, captures: page.captures.filter((candidate) => candidate.id !== id) };
      }),
    };
  });

  return dropped;
}

// Only the one capture goes back, so a change that landed while the request was in flight stays.
function putBack(
  client: QueryClient,
  view: CaptureView,
  dropped: DroppedCapture | undefined,
): void {
  if (dropped === undefined) {
    return;
  }

  client.setQueryData<CapturePages>(capturesKey(view), (current) => {
    const page = current?.pages[dropped.page];
    if (current === undefined || page === undefined) {
      return current;
    }
    if (page.captures.some((candidate) => candidate.id === dropped.capture.id)) {
      return current;
    }

    const captures = [...page.captures];
    captures.splice(Math.min(dropped.index, captures.length), 0, dropped.capture);
    return {
      ...current,
      pages: current.pages.map((candidate, index) =>
        index === dropped.page ? { ...candidate, captures } : candidate,
      ),
    };
  });
}

interface ProcessCapture {
  capture: Capture;
  processing: Processing | { tasks: ParkedTask[] };
  task?: Task;
}

async function trashLandedCopies(processing: ProcessCapture["processing"]): Promise<void> {
  const tasks: ParkedTask[] = "tasks" in processing ? processing.tasks : [];
  const results = await Promise.allSettled(
    tasks.flatMap(({ id, already_done }) =>
      id === undefined ? [] : [trashLandedCopy(id, already_done === true)],
    ),
  );
  if (results.some((result) => result.status === "rejected")) {
    toast.error("An earlier copy of this may still be in Drafts or Done.");
  }
}

// The route names its own tasks, and refuses a body that carries an id.
function withoutIds(processing: ProcessCapture["processing"]): Processing {
  return "tasks" in processing
    ? { tasks: processing.tasks.map(({ id: _id, ...task }: ParkedTask) => task) }
    : processing;
}

function sayRefused(reason: Error, view: CaptureView, sent: ProcessCapture): void {
  const { capture, processing, task } = sent;
  if ("task_id" in processing && task !== undefined) {
    const { description } = processing;
    offerAgain(reason.message, { kind: "add", capture, view, task, description });
  } else if ("tasks" in processing && processing.tasks.length > 0) {
    offerAgain(reason.message, { kind: "process", capture, view, tasks: processing.tasks });
  } else {
    toast.error(reason.message);
  }
}

export function useProcessCapture(view: CaptureView) {
  const client = useQueryClient();

  return useMutation({
    mutationFn: async ({ capture, processing }: ProcessCapture) => {
      if ("task_id" in processing) {
        await saveWaitingDescription(client, processing.task_id);
      }
      await send(
        api.POST("/v1/captures/{id}/process", {
          params: { path: { id: capture.id } },
          body: withoutIds(processing),
        }),
        "The capture was not processed.",
      );
    },
    // The host can move on to a capture from another list before this one is answered.
    onMutate: async ({ capture }) => ({
      from: view,
      dropped: await dropCapture(client, view, capture.id),
    }),
    onSuccess: async (_result, { processing }) => {
      if ("task_id" in processing) {
        // The editor takes the description once, when it opens. Given the cached one, its next save
        // would drop what was just added.
        void client.resetQueries({ queryKey: ["task", processing.task_id] });
      }
      toast(processedMessage(processing));
      await trashLandedCopies(processing);
    },
    onError: (reason: Error, sent, context) => {
      const from = context?.from ?? view;
      putBack(client, from, context?.dropped);
      sayRefused(reason, from, sent);
    },
    onSettled: (_result, _reason, { task }) => {
      void invalidateTasks(client, task?.id);
      return client.invalidateQueries({ queryKey: ["captures"] });
    },
  });
}

// A reopened capture lands back in the inbox only if it is younger than the older cutoff, so
// which list it belongs to is the server's answer to give: no optimistic move here.
export function useReopenCapture() {
  const client = useQueryClient();

  return useMutation({
    mutationFn: (id: string) =>
      send(
        api.POST("/v1/captures/{id}/reopen", { params: { path: { id } } }),
        "The capture was not reopened.",
      ),
    onSuccess: () => toast("Reopened, and waiting to be processed."),
    onError: (reason: Error) => toast.error(reason.message),
    onSettled: () => client.invalidateQueries({ queryKey: ["captures"] }),
  });
}

async function restoreCapture(client: QueryClient, id: string): Promise<void> {
  try {
    await send(
      api.POST("/v1/captures/{id}/restore", { params: { path: { id } } }),
      "The capture was not restored.",
    );
  } catch (reason) {
    toast.error((reason as Error).message, {
      action: { label: "Try again", onClick: () => void restoreCapture(client, id) },
    });
  } finally {
    await client.invalidateQueries({ queryKey: ["captures"] });
  }
}

// The trash restores by picking a row, so it sends no token: the id it already holds is what
// identifies the record, and the row leaves the list as it goes back.
export function useRestoreCapture(view: CaptureView) {
  const client = useQueryClient();

  return useMutation({
    mutationFn: (id: string) =>
      send(
        api.POST("/v1/captures/{id}/restore", { params: { path: { id } } }),
        "The capture was not restored.",
      ),
    onMutate: (id) => dropCapture(client, view, id),
    onSuccess: () => toast("Capture restored."),
    onError: (reason: Error, _id, dropped) => {
      putBack(client, view, dropped);
      toast.error(reason.message);
    },
    onSettled: () => client.invalidateQueries({ queryKey: ["captures"] }),
  });
}

// Nothing is retained, so there is no undo to offer and the row must not come back on failure.
export function useDeleteCapturePermanently(view: CaptureView) {
  const client = useQueryClient();

  return useMutation({
    mutationFn: (id: string) =>
      send(
        api.DELETE("/v1/captures/{id}/permanent", { params: { path: { id } } }),
        "The capture was not deleted.",
      ),
    onMutate: (id) => dropCapture(client, view, id),
    onSuccess: () => toast("Capture deleted permanently."),
    onError: (reason: Error, _id, dropped) => {
      putBack(client, view, dropped);
      toast.error(reason.message);
    },
    onSettled: () => client.invalidateQueries({ queryKey: ["captures"] }),
  });
}

export function useDeleteCapture(view: CaptureView) {
  const client = useQueryClient();

  return useMutation({
    mutationFn: (id: string) =>
      send(
        api.DELETE("/v1/captures/{id}", { params: { path: { id } } }),
        "The capture was not deleted.",
      ),
    onMutate: (id) => dropCapture(client, view, id),
    // Restoring needs no token, so undo is the id the caller already holds.
    onSuccess: (_result, id) =>
      toast("Capture deleted.", {
        action: { label: "Undo", onClick: () => void restoreCapture(client, id) },
      }),
    onError: (reason: Error, _id, dropped) => {
      putBack(client, view, dropped);
      toast.error(reason.message);
    },
    onSettled: () => client.invalidateQueries({ queryKey: ["captures"] }),
  });
}

// One bounded request the server owns, not a loop over rows: the count it answers with is the
// only record of what moved, and restoring it all would need the token against every id.
export function useClearProcessedCaptures() {
  const client = useQueryClient();

  return useMutation({
    mutationFn: () =>
      receive<components["schemas"]["CapturesCleared"]>(
        api.POST("/v1/captures/clear-processed", {}),
        "The processed captures were not cleared.",
      ),
    onSuccess: ({ cleared }) =>
      toast(
        cleared === 0
          ? "There was nothing processed to clear."
          : `${cleared} processed capture${cleared === 1 ? "" : "s"} moved to the trash.`,
      ),
    onError: (reason: Error) => toast.error(reason.message),
    onSettled: () => client.invalidateQueries({ queryKey: ["captures"] }),
  });
}
