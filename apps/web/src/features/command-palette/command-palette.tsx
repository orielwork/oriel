import { useQueryClient } from "@tanstack/react-query";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "cmdk";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import type { Capture, CapturePages, CaptureView } from "@/features/captures/use-captures";
import type { Task, TaskPages } from "@/features/tasks/use-tasks";
import { paletteTargets } from "@/routes/screens";

interface CaptureResult {
  id: string;
  label: string;
  path: string;
}

interface TaskResult {
  id: string;
  label: string;
  path: string;
}

function capturePath(view: CaptureView, id: string): string {
  const params = new URLSearchParams();
  if (view !== "inbox") {
    params.set("view", view);
  }
  params.set("capture", id);
  return `/inbox?${params.toString()}`;
}

function captureView(capture: Capture): CaptureView {
  if (capture.deleted_at) {
    return "deleted";
  }
  if (capture.processed_at) {
    return "processed";
  }
  return "inbox";
}

function loadedCaptures(client: ReturnType<typeof useQueryClient>): CaptureResult[] {
  const seen = new Set<string>();
  const results: CaptureResult[] = [];

  const add = (capture: Capture, view: CaptureView) => {
    if (seen.has(capture.id)) {
      return;
    }
    seen.add(capture.id);
    const label = capture.title?.trim() || capture.text.trim();
    if (label.length === 0) {
      return;
    }
    results.push({ id: capture.id, label, path: capturePath(view, capture.id) });
  };

  for (const [key, data] of client.getQueriesData<CapturePages>({ queryKey: ["captures"] })) {
    const view = (key[1] as { view?: CaptureView } | undefined)?.view ?? "inbox";
    for (const page of data?.pages ?? []) {
      for (const capture of page.captures) {
        add(capture, view);
      }
    }
  }

  for (const [, data] of client.getQueriesData<Capture>({ queryKey: ["capture"] })) {
    if (data) {
      add(data, captureView(data));
    }
  }

  return results;
}

function loadedTasks(client: ReturnType<typeof useQueryClient>): TaskResult[] {
  const seen = new Set<string>();
  const results: TaskResult[] = [];

  const add = (task: Task) => {
    if (seen.has(task.id)) {
      return;
    }
    seen.add(task.id);
    const label = task.title.trim();
    if (label.length === 0) {
      return;
    }
    results.push({ id: task.id, label, path: `/tasks?task=${encodeURIComponent(task.id)}` });
  };

  for (const [, data] of client.getQueriesData<TaskPages | Task[]>({ queryKey: ["tasks"] })) {
    const entries = Array.isArray(data) ? data : (data?.pages ?? []).flatMap((page) => page.tasks);
    for (const task of entries) {
      add(task);
    }
  }

  for (const [, data] of client.getQueriesData<Task>({ queryKey: ["task"] })) {
    if (data) {
      add(data);
    }
  }

  return results;
}

export function CommandPalette({
  open,
  onOpenChange,
  onNavigate,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onNavigate?: ((path: string) => void) | undefined;
}) {
  const navigate = useNavigate();
  const client = useQueryClient();
  const [, refresh] = useState(0);

  useEffect(() => {
    if (!open) {
      return;
    }
    return client.getQueryCache().subscribe(() => {
      refresh((value) => value + 1);
    });
  }, [open, client]);

  const captures = open ? loadedCaptures(client) : [];
  const tasks = open ? loadedTasks(client) : [];
  const go = (path: string) => {
    (onNavigate ?? navigate)(path);
    onOpenChange(false);
  };

  return (
    <CommandDialog
      open={open}
      onOpenChange={onOpenChange}
      label="Command palette"
      overlayClassName="fixed inset-0 z-50 bg-black/40"
      contentClassName="fixed left-1/2 top-[15vh] z-50 w-[min(560px,calc(100vw-2rem))] -translate-x-1/2 overflow-hidden rounded-xl border bg-popover text-popover-foreground shadow-lg"
    >
      <CommandInput
        placeholder="Search..."
        className="w-full border-b bg-transparent px-3 py-3 text-sm outline-none placeholder:text-muted-foreground"
      />
      <CommandList className="max-h-72 overflow-y-auto p-1">
        <CommandEmpty className="px-3 py-6 text-center text-sm text-muted-foreground">
          No results found.
        </CommandEmpty>
        <CommandGroup heading="Screens">
          {paletteTargets().map((target) => (
            <CommandItem
              key={target.key}
              value={target.label}
              onSelect={() => go(target.path)}
              className="flex cursor-default items-center gap-2 rounded-md px-2 py-2 text-sm outline-none data-[selected=true]:bg-accent data-[selected=true]:text-accent-foreground"
            >
              {target.label}
            </CommandItem>
          ))}
        </CommandGroup>
        {captures.length > 0 ? (
          <CommandGroup heading="Captures">
            {captures.map((capture) => (
              <CommandItem
                key={`capture:${capture.id}`}
                value={`${capture.label} ${capture.id}`}
                onSelect={() => go(capture.path)}
                className="flex cursor-default items-center gap-2 rounded-md px-2 py-2 text-sm outline-none data-[selected=true]:bg-accent data-[selected=true]:text-accent-foreground"
              >
                <span className="truncate">{capture.label}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        ) : null}
        {tasks.length > 0 ? (
          <CommandGroup heading="Tasks">
            {tasks.map((task) => (
              <CommandItem
                key={`task:${task.id}`}
                value={`${task.label} ${task.id}`}
                onSelect={() => go(task.path)}
                className="flex cursor-default items-center gap-2 rounded-md px-2 py-2 text-sm outline-none data-[selected=true]:bg-accent data-[selected=true]:text-accent-foreground"
              >
                <span className="truncate">{task.label}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        ) : null}
      </CommandList>
      <p className="border-t px-3 py-2 text-xs text-muted-foreground">
        Searches screens, views, and captures and tasks already loaded in this session.
      </p>
    </CommandDialog>
  );
}
