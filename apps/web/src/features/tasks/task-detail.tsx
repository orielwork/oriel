import {
  Bell,
  CalendarDays,
  CalendarOff,
  CalendarPlus,
  CalendarRange,
  Check,
  CircleFadingArrowUp,
  CircleSlash,
  Ellipsis,
  Flame,
  Play,
  Trash2,
  Undo2,
} from "lucide-react";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { useScreenIsCurrent } from "@/components/layout/screen-location";
import { ViewTransition } from "@/components/layout/view-transition";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DateToken } from "@/components/ui/date-token";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Markdown } from "@/components/ui/markdown";
import { MarkdownEditor, useMarkdownEditor } from "@/components/ui/markdown-editor";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { focusHref } from "@/features/sessions/focus-href";
import { useActiveSession } from "@/features/sessions/use-active-session";
import { useStartSession } from "@/features/sessions/use-session-actions";
import { useWorkspace } from "@/features/workspace/use-workspace";
import { useSyncedDraft } from "@/hooks/use-synced-draft";
import { addDays, formatDayRelative } from "@/lib/time";
import { CUE_PREFIX, CueField } from "./cue-field";
import { PlanForDialog } from "./plan-for-dialog";
import { StepList } from "./step-list";
import { TaskActionsSkeleton, TaskDetailSkeleton } from "./task-skeleton";
import { unsavedDescription, useTaskEdits } from "./use-edit-task";
import { useTask } from "./use-task";
import {
  useDeleteTask,
  useDeleteTaskPermanently,
  usePlanTaskForDay,
  useRestoreTask,
  useTaskStatus,
  useUnplanTask,
} from "./use-task-actions";
import type { Task, TaskView } from "./use-tasks";

const SAVE_AFTER_MS = 800;

const statusWords: Record<Task["status"], string> = {
  draft: "Unfinished draft",
  open: "Open",
  done: "Done",
  dropped: "Cancelled",
};

function missing(error: Error): boolean {
  const message = error.message.toLowerCase();
  return message.includes("does not exist") || message.includes("not found");
}

export function TaskDetailActions({
  id,
  view,
  onGone,
}: {
  id: string;
  view: TaskView;
  onGone: () => void;
}) {
  const inTrash = view === "deleted";
  const query = useTask(id, inTrash);
  const status = useTaskStatus();
  const plan = usePlanTaskForDay();
  const unplan = useUnplanTask();
  const start = useStartSession();
  const session = useActiveSession();
  const remove = useDeleteTask(view);
  const restore = useRestoreTask(view);
  const removeForever = useDeleteTaskPermanently(view);
  const navigate = useNavigate();
  const today = useWorkspace().data?.current_day;
  const [confirming, setConfirming] = useState(false);
  const [planning, setPlanning] = useState(false);
  const canStart = session.isSuccess && session.data === null && !start.isPending;

  // An open task carries two buttons and the menu, which is every row in the day and the only
  // case worth holding room for.
  if (query.isPending) return <TaskActionsSkeleton buttons={3} />;
  if (!query.data) return null;
  const task = query.data;
  const open = task.status === "open" && !inTrash;

  return (
    <>
      <div className="flex items-center gap-1">
        {open ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Start a session"
                disabled={!canStart}
                onClick={() =>
                  start.mutate(task.id, { onSuccess: () => void navigate(focusHref(view)) })
                }
              >
                <Play className="text-muted-foreground" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Start a session</TooltipContent>
          </Tooltip>
        ) : null}
        {open ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Complete"
                onClick={() => status.mutate({ id: task.id, action: "complete" })}
              >
                <Check className="text-muted-foreground" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Complete</TooltipContent>
          </Tooltip>
        ) : null}
        {!inTrash && task.status === "draft" ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Promote"
                onClick={() => status.mutate({ id: task.id, action: "promote" })}
              >
                <CircleFadingArrowUp className="text-muted-foreground" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Promote</TooltipContent>
          </Tooltip>
        ) : null}
        {!inTrash && (task.status === "done" || task.status === "dropped") ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Reopen"
                onClick={() => status.mutate({ id: task.id, action: "reopen" })}
              >
                <Undo2 className="text-muted-foreground" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Reopen</TooltipContent>
          </Tooltip>
        ) : null}
        {inTrash ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Restore"
                onClick={() => {
                  restore.mutate(task.id);
                  onGone();
                }}
              >
                <Undo2 className="text-muted-foreground" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Restore</TooltipContent>
          </Tooltip>
        ) : null}

        <DropdownMenu>
          <Tooltip>
            <TooltipTrigger asChild>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon-sm" aria-label="More actions">
                  <Ellipsis className="text-muted-foreground" />
                </Button>
              </DropdownMenuTrigger>
            </TooltipTrigger>
            <TooltipContent>More actions</TooltipContent>
          </Tooltip>
          <DropdownMenuContent align="end">
            {inTrash ? (
              <>
                <DropdownMenuItem
                  onSelect={() => {
                    restore.mutate(task.id);
                    onGone();
                  }}
                >
                  <Undo2 />
                  Restore
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onSelect={() => setConfirming(true)}>
                  <Flame />
                  Delete permanently
                </DropdownMenuItem>
              </>
            ) : (
              <>
                {/* The label says which act this is, as the row's own menu does: a task with no
                    day is given one, and a task that has one is moved off it. */}
                {open && today !== undefined && task.planned_for !== today ? (
                  <DropdownMenuItem
                    onSelect={() =>
                      plan.mutate({ id: task.id, day: today, moved: task.planned_for !== null })
                    }
                  >
                    <CalendarPlus />
                    {task.planned_for === null ? "Plan for today" : "Move to today"}
                  </DropdownMenuItem>
                ) : null}
                {open ? (
                  <DropdownMenuItem onSelect={() => setPlanning(true)}>
                    <CalendarDays />
                    {task.planned_for === null ? "Plan for a day..." : "Move to another day..."}
                  </DropdownMenuItem>
                ) : null}
                {open && task.planned_for !== null ? (
                  <DropdownMenuItem onSelect={() => unplan.mutate(task.id)}>
                    <CalendarOff />
                    Take off the day
                  </DropdownMenuItem>
                ) : null}
                {open ? (
                  <DropdownMenuItem onSelect={() => status.mutate({ id: task.id, action: "drop" })}>
                    <CircleSlash />
                    Cancel task
                  </DropdownMenuItem>
                ) : null}
                {/* Everything above the rule belongs to an open task, so a draft or a finished
                    one would otherwise open on a rule with nothing over it. */}
                {open ? <DropdownMenuSeparator /> : null}
                <DropdownMenuItem
                  variant="destructive"
                  onSelect={() => {
                    remove.mutate(task.id);
                    onGone();
                  }}
                >
                  <Trash2 />
                  Delete to trash
                </DropdownMenuItem>
                <DropdownMenuItem variant="destructive" onSelect={() => setConfirming(true)}>
                  <Flame />
                  Delete permanently
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <PlanForDialog
        open={planning}
        title={task.planned_for === null ? "Plan for a day" : "Move to another day"}
        subject={task.title}
        value={task.planned_for}
        today={today}
        onOpenChange={setPlanning}
        onPick={(day) => {
          plan.mutate({ id: task.id, day, moved: task.planned_for !== null });
          setPlanning(false);
        }}
      />

      <ConfirmDialog
        open={confirming}
        title="Delete permanently?"
        confirmLabel="Delete permanently"
        onOpenChange={setConfirming}
        onConfirm={() => {
          removeForever.mutate(task.id);
          setConfirming(false);
          onGone();
        }}
      >
        <p>
          This task goes for good, with its steps and any sessions it recorded. There is no undo and
          no trash.
        </p>
      </ConfirmDialog>
    </>
  );
}

function TitleField({ task, onSave }: { task: Task; onSave: (title: string) => void }) {
  const [title, setTitle] = useSyncedDraft(task.title);
  const area = useRef<HTMLTextAreaElement>(null);

  // A title is a line of prose, not a field value: an input clips a long one mid-word against the
  // pane's edge, so this wraps and grows the way the heading it stands in for would.
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-measure whenever the text changes
  useEffect(() => {
    const element = area.current;
    if (element !== null) {
      element.style.height = "auto";
      element.style.height = `${element.scrollHeight}px`;
    }
  }, [title]);

  function save() {
    const next = title.trim();
    if (next === "" || next === task.title) {
      setTitle(task.title);
      return;
    }
    onSave(next);
  }

  return (
    <>
      <label htmlFor="task-detail-title" className="sr-only">
        Title
      </label>
      <textarea
        id="task-detail-title"
        ref={area}
        rows={1}
        value={title}
        placeholder="Untitled task"
        className="w-full resize-none overflow-hidden bg-transparent text-2xl font-bold break-words outline-none placeholder:text-muted-foreground"
        onChange={(event) => setTitle(event.target.value)}
        onBlur={save}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            event.currentTarget.blur();
          }
        }}
      />
    </>
  );
}

// The editor is seeded once and never re-seeded: the description comes back from the server
// re-serialised, so adopting it mid-sentence would move the caret for a change that is only the
// markdown round trip. What is typed here is written after a pause, and on the way out, because
// a pane can be closed on the sentence that was just finished.
function DescriptionField({
  initial,
  onSave,
}: {
  initial: string;
  onSave: (description: string | null) => void;
}) {
  const [portalTarget, setPortalTarget] = useState<HTMLDivElement | null>(null);
  const editor = useMarkdownEditor({
    label: "Description",
    placeholder: "Context worth keeping, or type '/' for commands",
  });
  const seed = useRef(initial);
  const saved = useRef(initial);
  const waiting = useRef<string | null>(null);
  const timer = useRef<number | null>(null);

  const flush = useCallback(() => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
    const next = waiting.current;
    waiting.current = null;
    if (next !== null && next !== saved.current) {
      saved.current = next;
      onSave(next === "" ? null : next);
    }
  }, [onSave]);

  const flushNow = useRef(flush);
  flushNow.current = flush;

  useEffect(() => {
    const text = seed.current;
    if (text !== "") {
      editor.replaceBlocks(editor.document, editor.tryParseMarkdownToBlocks(text));
    }
    // The round trip is lossy, so what counts as unchanged is what the editor makes of the
    // description rather than the description itself: compared against the stored text, opening
    // a task would write the re-serialised form straight back over it.
    saved.current = editor.blocksToMarkdownLossy(editor.document);
    waiting.current = null;
  }, [editor]);

  useEffect(() => () => flushNow.current(), []);

  return (
    <div className="detail-editor">
      <MarkdownEditor
        editor={editor}
        portalTarget={portalTarget}
        onChange={(markdown) => {
          waiting.current = markdown;
          if (timer.current !== null) {
            window.clearTimeout(timer.current);
          }
          timer.current = window.setTimeout(() => flushNow.current(), SAVE_AFTER_MS);
        }}
      />
      <div ref={setPortalTarget} className="fixed top-0 left-0 z-50 size-0" />
    </div>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline gap-2">
      <dt className="shrink-0 text-xs text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-xs break-words text-foreground">{children}</dd>
    </div>
  );
}

export function TaskBody({
  id,
  view,
  onGone,
}: {
  id: string;
  view: TaskView;
  onGone?: (() => void) | undefined;
}) {
  const inTrash = view === "deleted";
  const query = useTask(id, inTrash);
  const edits = useTaskEdits(id);
  const today = useWorkspace().data?.current_day;
  const [planning, setPlanning] = useState(false);

  const gone = query.isError && missing(query.error);
  const current = useScreenIsCurrent();
  useEffect(() => {
    if (gone && current) {
      onGone?.();
    }
  }, [gone, onGone, current]);

  // The record and what the pane currently is are one identity, so opening another task and
  // resolving from the skeleton are the same movement in the same pane.
  if (query.isPending) {
    return (
      <ViewTransition id={id} state="loading">
        <TaskDetailSkeleton />
      </ViewTransition>
    );
  }

  if (query.isError) {
    if (onGone && gone) {
      return null;
    }
    return (
      <ViewTransition id={id} state="error" className="items-start gap-3">
        <p className="text-sm text-muted-foreground">{query.error.message}</p>
        <Button variant="outline" size="sm" onClick={() => void query.refetch()}>
          Try again
        </Button>
      </ViewTransition>
    );
  }

  const task = query.data;
  // A deleted task keeps the status it was deleted with, so the trash decides that nothing here
  // is writable rather than the status doing it.
  const editable = !inTrash;
  const state = inTrash ? "Deleted" : statusWords[task.status];

  return (
    <ViewTransition id={id} state="ready" className="gap-4">
      <div className="flex flex-col gap-3">
        {editable ? (
          <TitleField task={task} onSave={(title) => edits.save({ title })} />
        ) : (
          <h2 className="text-2xl font-bold">{task.title}</h2>
        )}

        {/* What the task has comes first and what it is missing comes last, so the line reads as
            facts followed by the controls that would add one. Every token on it is 32px tall, so
            the one that is only a word has to be held to it rather than shrinking to its text. */}
        <div className="flex flex-wrap items-center gap-2">
          {task.status === "open" && !inTrash ? null : (
            <span className="inline-flex h-8 items-center rounded-lg border bg-muted/40 px-2.5 text-xs text-muted-foreground">
              {state}
            </span>
          )}
          {[
            {
              set: task.deadline !== null,
              node: (
                <DateToken
                  key="deadline"
                  label="Deadline"
                  value={task.deadline}
                  today={today}
                  urgent={
                    task.deadline !== null &&
                    today !== undefined &&
                    task.deadline <= addDays(today, 1)
                  }
                  disabled={!editable}
                  onChange={(deadline) => edits.save({ deadline })}
                />
              ),
            },
            {
              set: task.planned_for !== null,
              // Pressing the day reschedules it. It used to open that day's list, which closed
              // the task you pressed it from: the one thing you are certainly not asking for when
              // you reach for the date on a task you have open.
              node:
                editable && task.status === "open" ? (
                  <Tooltip key="planned">
                    <TooltipTrigger asChild>
                      <Button
                        type="button"
                        variant={task.planned_for === null ? "ghost" : "outline"}
                        size={task.planned_for === null ? "icon-sm" : "xs"}
                        aria-label={
                          task.planned_for === null ? "Plan for a day" : "Move to another day"
                        }
                        className={task.planned_for === null ? undefined : "h-8"}
                        onClick={() => setPlanning(true)}
                      >
                        <CalendarRange className="size-4 text-muted-foreground" />
                        {task.planned_for === null
                          ? null
                          : formatDayRelative(task.planned_for, today)}
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>
                      {task.planned_for === null ? "Plan for a day" : "Move to another day"}
                    </TooltipContent>
                  </Tooltip>
                ) : task.planned_for === null ? null : (
                  <span
                    key="planned"
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border bg-muted/40 px-2.5 text-xs text-muted-foreground"
                  >
                    <CalendarRange className="size-4" aria-hidden />
                    {formatDayRelative(task.planned_for, today)}
                  </span>
                ),
            },
          ]
            // A stable sort, so two set tokens keep the order they are written in.
            .sort((left, right) => Number(right.set) - Number(left.set))
            .map((token) => token.node)}
        </div>

        {editable ? (
          <CueField task={task} onSave={(trigger) => edits.save({ trigger })} />
        ) : task.trigger === null ? null : (
          <span className="inline-flex h-8 w-fit items-center gap-2 rounded-lg border bg-muted/40 px-2.5 text-xs text-muted-foreground">
            <Bell className="size-3.5 shrink-0" aria-hidden />
            {CUE_PREFIX}
            <span aria-hidden className="h-4 w-px shrink-0 bg-border" />
            <span className="text-foreground">{task.trigger}</span>
          </span>
        )}
      </div>

      {editable ? (
        <DescriptionField
          key={task.id}
          initial={unsavedDescription(task.id) ?? task.description ?? ""}
          onSave={(description) => edits.save({ description })}
        />
      ) : task.description === null || task.description.trim() === "" ? (
        <p className="text-sm text-muted-foreground">No description.</p>
      ) : (
        <Markdown>{task.description}</Markdown>
      )}

      <PlanForDialog
        open={planning}
        title={task.planned_for === null ? "Plan for a day" : "Move to another day"}
        subject={task.title}
        value={task.planned_for}
        today={today}
        onOpenChange={setPlanning}
        onPick={(day) => {
          edits.save({ planned_for: day });
          setPlanning(false);
        }}
      />

      <div aria-hidden className="border-t" />

      <StepList taskId={task.id} editable={editable} deleted={inTrash} />

      {task.times_carried === 0 ? null : (
        <dl className="flex flex-col gap-1 border-t pt-3">
          <Fact label="Carried">
            {task.times_carried} {task.times_carried === 1 ? "day" : "days"}
          </Fact>
        </dl>
      )}
    </ViewTransition>
  );
}
