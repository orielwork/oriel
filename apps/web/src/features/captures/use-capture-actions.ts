import { type QueryClient, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/api/client";
import type { components } from "@/api/schema";
import { type Capture, type CapturePages, type CaptureView, capturesKey } from "./use-captures";

export type Processing = components["schemas"]["CaptureProcessing"];

const UNREACHABLE = "Could not reach the server. The list will refresh in a moment.";

function processedMessage(processing: Processing): string {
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

// A rejected request answers nothing, so it cannot claim the server refused the change.
async function send(
  call: Promise<{ error?: { detail?: string } | undefined }>,
  refused: string,
): Promise<void> {
  let answer: { error?: { detail?: string } | undefined };
  try {
    answer = await call;
  } catch {
    throw new Error(UNREACHABLE);
  }
  if (answer.error) {
    throw new Error(answer.error.detail ?? refused);
  }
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

export function useProcessCapture(view: CaptureView) {
  const client = useQueryClient();

  return useMutation({
    mutationFn: ({ id, processing }: { id: string; processing: Processing }) =>
      send(
        api.POST("/v1/captures/{id}/process", { params: { path: { id } }, body: processing }),
        "The capture was not processed.",
      ),
    onMutate: ({ id }) => dropCapture(client, view, id),
    onSuccess: (_result, { processing }) => toast(processedMessage(processing)),
    onError: (reason: Error, _variables, dropped) => {
      putBack(client, view, dropped);
      toast.error(reason.message);
    },
    onSettled: () => client.invalidateQueries({ queryKey: ["captures"] }),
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
