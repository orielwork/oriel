import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Step } from "@/features/tasks/use-steps";
import { rememberToken } from "@/lib/token";
import { matchViewport, renderApp, widenViewport } from "@/test/render";
import { server, sessionFixture, stepFixture, taskFixture, taskList } from "@/test/server";

afterEach(() => vi.unstubAllGlobals());

function running(steps: Step[], task: Parameters<typeof taskFixture>[0] = {}) {
  return [
    http.get("*/v1/sessions/active", () => HttpResponse.json(sessionFixture())),
    http.get("*/v1/tasks/:id", ({ params }) =>
      HttpResponse.json(taskFixture({ ...task, id: String(params.id) })),
    ),
    http.get("*/v1/tasks/:id/steps", () => HttpResponse.json({ steps })),
  ];
}

const three = [
  stepFixture({ id: "s1", content: "Find the address", completed_at: 1 }),
  stepFixture({ id: "s2", content: "Draft it" }),
  stepFixture({ id: "s3", content: "Post it" }),
];

describe("the focus screen", () => {
  it("stands the steps in a pane of their own, written the way the task's own panel is", async () => {
    matchViewport(true);
    widenViewport();
    rememberToken("test-token");
    server.use(...running(three, { title: "Reply to the landlord" }));
    renderApp(["/focus"]);

    // The pane arrives with the session, and the split replaces the single-pane tree when it
    // does, so nothing is held on to from before it.
    const pane = await screen.findByRole("region", { name: "Steps" });
    // A heading, because the session bar in the sidebar names the task as plain text.
    expect(
      await screen.findByRole("heading", { name: "Reply to the landlord" }),
    ).toBeInTheDocument();

    const steps = within(pane);
    const list = within(await steps.findByRole("list", { name: "Steps" }));
    // Every step, finished ones included, at the size and in the shape they are read in on the
    // task: nothing here is a count that opens onto nothing.
    expect(list.getByText("Draft it")).toBeInTheDocument();
    expect(list.getByText("Post it")).toBeInTheDocument();
    expect(list.getByText("Find the address")).toBeInTheDocument();
    expect(steps.getByText("1 of 3 done")).toBeInTheDocument();
    expect(steps.getByRole("textbox", { name: "Add a step" })).toBeInTheDocument();
  });

  it("deletes and reorders a step from the session, the same as from the task", async () => {
    matchViewport(true);
    widenViewport();
    rememberToken("test-token");
    const deleted: string[] = [];
    const moved: unknown[] = [];
    server.use(
      ...running(three),
      http.delete("*/v1/tasks/:id/steps/:step", ({ params }) => {
        deleted.push(String(params.step));
        return new HttpResponse(null, { status: 204 });
      }),
      http.patch("*/v1/tasks/:id/steps/:step", async ({ request }) => {
        moved.push(await request.json());
        return HttpResponse.json(stepFixture({ id: "s3" }));
      }),
    );
    const user = userEvent.setup();
    renderApp(["/focus"]);

    const steps = within(await screen.findByRole("region", { name: "Steps" }));
    await user.click(await steps.findByRole("button", { name: "Delete Post it" }));
    await waitFor(() => expect(deleted).toEqual(["s3"]));

    // The same grip the task's panel uses: pressed without moving, it opens the two moves.
    await user.click(steps.getByRole("button", { name: "Move Post it" }));
    await user.click(await screen.findByRole("menuitem", { name: "Move up" }));
    await waitFor(() => expect(moved).toEqual([{ position: { before: "s2" } }]));
  });

  it("opens the steps as their own page, with a way back, where the panes cannot split", async () => {
    matchViewport(false);
    rememberToken("test-token");
    server.use(...running(three, { title: "Reply to the landlord" }));
    const user = userEvent.setup();
    renderApp(["/focus"]);

    // The step being worked on stays on the timer itself: it is the session, not a detail of it.
    expect(await screen.findByRole("button", { name: "Complete Draft it" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Steps" })).not.toBeInTheDocument();
    expect(screen.queryByText("Post it")).not.toBeInTheDocument();

    await user.click(screen.getByRole("link", { name: /Steps/ }));

    const page = within(await screen.findByRole("region", { name: "Steps" }));
    expect(within(page.getByRole("list", { name: "Steps" })).getByText("Post it"));
    // A page you went to, so the session is a step back up rather than a window to dismiss.
    expect(page.getByRole("link", { name: "Focus" })).toBeInTheDocument();
  });

  it("advances the next action when a step is completed, without leaving the session", async () => {
    matchViewport(true);
    widenViewport();
    rememberToken("test-token");
    let completed = false;
    server.use(
      http.get("*/v1/sessions/active", () => HttpResponse.json(sessionFixture())),
      http.get("*/v1/tasks/:id", ({ params }) =>
        HttpResponse.json(taskFixture({ id: String(params.id), title: "Reply to the landlord" })),
      ),
      http.get("*/v1/tasks/:id/steps", () =>
        HttpResponse.json({
          steps: [
            stepFixture({ id: "s2", content: "Draft it", completed_at: completed ? 2 : null }),
            stepFixture({ id: "s3", content: "Post it" }),
          ],
        }),
      ),
      http.post("*/v1/tasks/:id/steps/:step/complete", () => {
        completed = true;
        return HttpResponse.json(stepFixture({ id: "s2", completed_at: 2 }));
      }),
    );
    const user = userEvent.setup();
    renderApp(["/focus"]);

    await user.click(await screen.findByRole("button", { name: "Complete Draft it" }));

    // The step that was next reads as finished and the one after it takes its place, which is the
    // feedback the session is supposed to give while the work is happening.
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Uncomplete Draft it" })).toBeInTheDocument(),
    );
    expect(screen.getByRole("timer", { name: "Focus" })).toBeInTheDocument();
  });

  it("says the step is spent rather than treating a finished list as a problem", async () => {
    matchViewport(false);
    rememberToken("test-token");
    server.use(...running([stepFixture({ id: "s2", content: "Draft it", completed_at: 2 })]));
    renderApp(["/focus"]);

    expect(await screen.findByText("No step left.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "End" })).toBeInTheDocument();
  });

  it("drains towards the break it suggests, and never takes one", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(...running([stepFixture({ id: "s2", content: "Draft it" })]));
    renderApp(["/focus"]);

    const main = within(screen.getByRole("main"));
    expect(await screen.findByRole("timer", { name: "Focus" })).toHaveTextContent(/^2[45]:\d\d$/);
    // The ring's caption is what names the phase now, so it carries the state in words.
    expect(main.getByText("left")).toBeInTheDocument();
    // The ring suggesting a break does not mean the session has one to resume from.
    expect(screen.getByRole("button", { name: "Break" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Resume" })).not.toBeInTheDocument();
  });

  it("counts up past the ring instead of ending anything", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const since = Date.now() - 27 * 60_000;
    server.use(
      http.get("*/v1/sessions/active", () =>
        HttpResponse.json(sessionFixture({ started_at: since, focus_since: since })),
      ),
      http.get("*/v1/tasks/:id", ({ params }) =>
        HttpResponse.json(taskFixture({ id: String(params.id) })),
      ),
      http.get("*/v1/tasks/:id/steps", () =>
        HttpResponse.json({ steps: [stepFixture({ id: "s2", content: "Draft it" })] }),
      ),
    );
    renderApp(["/focus"]);

    expect(await screen.findByRole("timer", { name: "Focus" })).toHaveTextContent("+2:0");
    expect(within(screen.getByRole("main")).getByText("over")).toBeInTheDocument();
    // Still a session: the work carries on until something is pressed.
    expect(screen.getByRole("button", { name: "Break" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "End" })).toBeInTheDocument();
  });

  it("offers a break while running and a resume once paused", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const sent: string[] = [];
    let state: "focus" | "break" = "focus";
    server.use(
      http.get("*/v1/sessions/active", () => HttpResponse.json(sessionFixture({ state }))),
      http.get("*/v1/tasks/:id", ({ params }) =>
        HttpResponse.json(taskFixture({ id: String(params.id) })),
      ),
      http.get("*/v1/tasks/:id/steps", () =>
        HttpResponse.json({ steps: [stepFixture({ id: "s2", content: "Draft it" })] }),
      ),
      http.post("*/v1/sessions/:id/events", async ({ request }) => {
        const body = (await request.json()) as { type: string };
        sent.push(body.type);
        state = "break";
        return HttpResponse.json(sessionFixture({ state }));
      }),
    );
    const user = userEvent.setup();
    renderApp(["/focus"]);

    await user.click(await screen.findByRole("button", { name: "Break" }));

    await waitFor(() => expect(screen.getByRole("button", { name: "Resume" })).toBeInTheDocument());
    expect(sent).toEqual(["break"]);
    // Breaking is not interrupting, so the one control the paused screen does not offer is break.
    expect(screen.queryByRole("button", { name: "Break" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Interrupt" })).not.toBeInTheDocument();
  });

  it("says a break is up and waits there rather than resuming by itself", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const sent: string[] = [];
    server.use(
      http.get("*/v1/sessions/active", () =>
        HttpResponse.json(
          sessionFixture({ state: "break", break_due_at: Date.now() - 90_000, focus_since: null }),
        ),
      ),
      http.get("*/v1/tasks/:id", ({ params }) =>
        HttpResponse.json(taskFixture({ id: String(params.id) })),
      ),
      http.get("*/v1/tasks/:id/steps", () =>
        HttpResponse.json({ steps: [stepFixture({ id: "s2", content: "Draft it" })] }),
      ),
      http.post("*/v1/sessions/:id/events", async ({ request }) => {
        sent.push(((await request.json()) as { type: string }).type);
        return HttpResponse.json(sessionFixture());
      }),
    );
    const user = userEvent.setup();
    renderApp(["/focus"]);

    const main = within(screen.getByRole("main"));
    expect(await main.findByText("past the break")).toBeInTheDocument();
    expect(sent).toEqual([]);

    await user.click(screen.getByRole("button", { name: "Resume" }));
    await waitFor(() => expect(sent).toEqual(["resume"]));
  });

  it("interrupts at once, and offers a note without asking for one", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const sent: unknown[] = [];
    let state: "focus" | "interrupted" = "focus";
    server.use(
      http.get("*/v1/sessions/active", () => HttpResponse.json(sessionFixture({ state }))),
      http.post("*/v1/sessions/:id/events", async ({ request }) => {
        sent.push(await request.json());
        state = "interrupted";
        return HttpResponse.json(sessionFixture({ state }));
      }),
      ...running([stepFixture({ id: "s2", content: "Draft it" })]),
    );
    const user = userEvent.setup();
    renderApp(["/focus"]);

    await user.click(await screen.findByRole("button", { name: "Interrupt" }));

    expect(await screen.findByRole("button", { name: "Write it down" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Resume" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(sent).toEqual([{ type: "interrupt" }]);
  });

  it("writes an interruption down as a capture that says where it came from", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const events: unknown[] = [];
    const captures: Record<string, unknown>[] = [];
    server.use(
      http.get("*/v1/sessions/active", () =>
        HttpResponse.json(sessionFixture({ state: "interrupted", focus_since: null })),
      ),
      http.post("*/v1/sessions/:id/events", async ({ request }) => {
        events.push(await request.json());
        return HttpResponse.json(sessionFixture());
      }),
      http.post("*/v1/captures", async ({ request }) => {
        captures.push((await request.json()) as Record<string, unknown>);
        return HttpResponse.json({}, { status: 201 });
      }),
      ...running([stepFixture({ id: "s2", content: "Draft it" })]),
    );
    const user = userEvent.setup();
    renderApp(["/focus"]);

    await user.click(await screen.findByRole("button", { name: "Write it down" }));
    const dialog = within(screen.getByRole("dialog"));
    await user.type(dialog.getByLabelText("Title"), "The landlord");
    const note = await screen.findByLabelText("What is on your mind?");
    await user.type(note, "He wants the form");
    const written = note.textContent ?? "";
    await user.click(dialog.getByRole("button", { name: "Create capture" }));

    await waitFor(() =>
      expect(captures).toEqual([
        {
          id: expect.any(String),
          title: "The landlord",
          text: written,
          source: "interruption",
        },
      ]),
    );
    // Writing it down is not coming back: the session waits for Resume.
    expect(events).toEqual([]);
  });

  it("keeps what was written and refreshes the inbox when the server fails without a word", async () => {
    matchViewport(true);
    rememberToken("test-token");
    let reads = 0;
    server.use(
      http.get("*/v1/sessions/active", () =>
        HttpResponse.json(sessionFixture({ state: "interrupted", focus_since: null })),
      ),
      http.get("*/v1/captures", () => {
        reads += 1;
        return HttpResponse.json({ captures: [], next_cursor: null });
      }),
      http.post("*/v1/captures", () => new HttpResponse(null, { status: 500 })),
      ...running([stepFixture({ id: "s2", content: "Draft it" })]),
    );
    const user = userEvent.setup();
    renderApp(["/focus"]);

    await user.click(await screen.findByRole("button", { name: "Write it down" }));
    const note = await screen.findByLabelText("What is on your mind?");
    await user.type(note, "The phone rang");
    const written = note.textContent ?? "";
    await waitFor(() => expect(reads).toBeGreaterThan(0));
    const before = reads;
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Create capture" }),
    );

    expect(await screen.findByText("The capture did not save.")).toBeInTheDocument();
    expect(screen.getByLabelText("What is on your mind?")).toHaveTextContent(written);
    await waitFor(() => expect(reads).toBeGreaterThan(before));
  });

  it("sends the same words again under the same id, and edited words under a new one", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const ids: string[] = [];
    server.use(
      http.get("*/v1/sessions/active", () =>
        HttpResponse.json(sessionFixture({ state: "interrupted", focus_since: null })),
      ),
      http.post("*/v1/captures", async ({ request }) => {
        ids.push(((await request.json()) as { id: string }).id);
        return HttpResponse.error();
      }),
      ...running([stepFixture({ id: "s2", content: "Draft it" })]),
    );
    const user = userEvent.setup();
    renderApp(["/focus"]);

    await user.click(await screen.findByRole("button", { name: "Write it down" }));
    await user.type(await screen.findByLabelText("What is on your mind?"), "The phone rang");
    const dialog = within(screen.getByRole("dialog"));
    const save = dialog.getByRole("button", { name: "Create capture" });

    await user.click(save);
    await waitFor(() => expect(ids).toHaveLength(1));
    await waitFor(() => expect(save).toBeEnabled());
    await user.click(save);
    await waitFor(() => expect(ids).toHaveLength(2));
    expect(ids[0]).toMatch(/^[0-9a-f-]{36}$/);
    expect(ids[1]).toBe(ids[0]);

    await waitFor(() => expect(save).toBeEnabled());
    await user.type(dialog.getByLabelText("Title"), "Call back");
    await user.click(save);
    await waitFor(() => expect(ids).toHaveLength(3));
    expect(ids[2]).not.toBe(ids[0]);
  });

  it("says nothing about the interruption once focus is back", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(
      http.get("*/v1/sessions/active", () =>
        HttpResponse.json(
          sessionFixture({
            durations: {
              focus_ms: 600_000,
              interrupted_ms: 252_000,
              break_ms: 0,
              interruptions: 2,
            },
          }),
        ),
      ),
      ...running([stepFixture({ id: "s2", content: "Draft it" })]),
    );
    renderApp(["/focus"]);

    expect(await screen.findByRole("timer", { name: "Focus" })).toBeInTheDocument();
    expect(screen.queryByText(/interrupted/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/4:12/)).not.toBeInTheDocument();
    expect(document.querySelector('[class*="status-interrupted"]')).toBeNull();
  });

  it("asks whether the task is done once, when the session ends", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const sent: { type: string; complete_task?: boolean }[] = [];
    server.use(
      ...running([stepFixture({ id: "s2", content: "Draft it" })]),
      http.post("*/v1/sessions/:id/events", async ({ request }) => {
        sent.push((await request.json()) as { type: string; complete_task?: boolean });
        return HttpResponse.json(sessionFixture({ state: "ended", ended_at: 5 }));
      }),
    );
    const user = userEvent.setup();
    renderApp(["/focus"]);

    // One End, and the second judgement is asked for after it rather than beside it.
    expect(screen.queryByRole("button", { name: "End and complete" })).not.toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: "End" }));

    expect(await screen.findByText("Task done?")).toBeInTheDocument();
    // Cancelling is the corner control, not a third button beside the two answers.
    const dialog = within(screen.getByRole("alertdialog"));
    expect(dialog.getByRole("button", { name: "Close" })).toBeInTheDocument();
    expect(dialog.queryByRole("button", { name: "Cancel" })).not.toBeInTheDocument();

    await user.click(dialog.getByRole("button", { name: "Yes, it is done" }));

    await waitFor(() => expect(sent).toEqual([{ type: "end", complete_task: true }]));
  });

  it("ends without completing the task when the answer is not yet", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const sent: { type: string; complete_task?: boolean }[] = [];
    server.use(
      ...running([stepFixture({ id: "s2", content: "Draft it" })]),
      http.post("*/v1/sessions/:id/events", async ({ request }) => {
        sent.push((await request.json()) as { type: string; complete_task?: boolean });
        return HttpResponse.json(sessionFixture({ state: "ended", ended_at: 5 }));
      }),
    );
    const user = userEvent.setup();
    renderApp(["/focus"]);

    await user.click(await screen.findByRole("button", { name: "End" }));
    await user.click(await screen.findByRole("button", { name: "Not yet" }));

    await waitFor(() => expect(sent).toEqual([{ type: "end" }]));
  });

  it("asks whether you are still focusing, and credits the gap to a fresh answer", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const sent: { type: string; at?: number }[] = [];
    const since = Date.now() - 62 * 60_000;
    server.use(
      http.get("*/v1/sessions/active", () =>
        HttpResponse.json(
          sessionFixture({
            started_at: since,
            focus_since: since,
            check_in_due_at: since + 60 * 60_000,
          }),
        ),
      ),
      http.get("*/v1/tasks/:id", ({ params }) =>
        HttpResponse.json(taskFixture({ id: String(params.id) })),
      ),
      http.get("*/v1/tasks/:id/steps", () =>
        HttpResponse.json({ steps: [stepFixture({ id: "s2", content: "Draft it" })] }),
      ),
      http.post("*/v1/sessions/:id/events", async ({ request }) => {
        sent.push((await request.json()) as { type: string; at?: number });
        return HttpResponse.json(sessionFixture());
      }),
    );
    const user = userEvent.setup();
    renderApp(["/focus"]);

    expect(await screen.findByText("Still focusing?")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Still going" }));

    // Answered inside the grace period, so the server is left to take the whole gap as work.
    await waitFor(() => expect(sent).toEqual([{ type: "checkin" }]));
  });

  it("adds nothing to a late answer unless it is asked to", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const sent: { type: string; at?: number }[] = [];
    const since = Date.now() - 8 * 60 * 60_000;
    const dueAt = since + 60 * 60_000;
    server.use(
      http.get("*/v1/sessions/active", () =>
        HttpResponse.json(
          sessionFixture({ started_at: since, focus_since: since, check_in_due_at: dueAt }),
        ),
      ),
      http.get("*/v1/tasks/:id", ({ params }) =>
        HttpResponse.json(taskFixture({ id: String(params.id) })),
      ),
      http.get("*/v1/tasks/:id/steps", () =>
        HttpResponse.json({ steps: [stepFixture({ id: "s2", content: "Draft it" })] }),
      ),
      http.post("*/v1/sessions/:id/events", async ({ request }) => {
        sent.push((await request.json()) as { type: string; at?: number });
        return HttpResponse.json(sessionFixture());
      }),
    );
    const user = userEvent.setup();
    renderApp(["/focus"]);

    expect(await screen.findByText("Still focusing?")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Still going" })).not.toBeInTheDocument();
    // The slider is behind a disclosure and starts at nothing, so the main answer cannot add time.
    expect(screen.queryByRole("slider")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Resume" }));

    await waitFor(() => expect(sent).toEqual([{ type: "checkin", at: dueAt }]));
  });

  it("says no session is running rather than showing an empty one", async () => {
    matchViewport(true);
    rememberToken("test-token");
    renderApp(["/focus"]);

    expect(await screen.findByText("No session is running")).toBeInTheDocument();
    expect(screen.queryByRole("timer", { name: "Focus" })).not.toBeInTheDocument();
    // Nothing to put in a second pane until a session names a task for it.
    expect(screen.queryByRole("region", { name: "Steps" })).not.toBeInTheDocument();
  });
});

describe("starting a session from a task", () => {
  it("starts on the task and opens the session", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const started: string[] = [];
    let active = false;
    server.use(
      http.get("*/v1/tasks", ({ request }) => {
        const view = new URL(request.url).searchParams.get("view") ?? "planned";
        return HttpResponse.json(
          taskList(view === "planned" ? [{ id: "t1", title: "Ring the dentist" }] : []),
        );
      }),
      http.get("*/v1/tasks/:id", ({ params }) =>
        HttpResponse.json(taskFixture({ id: String(params.id), title: "Ring the dentist" })),
      ),
      http.get("*/v1/tasks/:id/steps", () =>
        HttpResponse.json({ steps: [stepFixture({ id: "s2", content: "Look up the number" })] }),
      ),
      http.get("*/v1/sessions/active", () =>
        active
          ? HttpResponse.json(sessionFixture({ task_id: "t1" }))
          : HttpResponse.json(
              { title: "Not found", status: 404, detail: "No active session" },
              { status: 404 },
            ),
      ),
      http.post("*/v1/sessions", async ({ request }) => {
        const body = (await request.json()) as { task_id: string };
        started.push(body.task_id);
        active = true;
        return HttpResponse.json(sessionFixture({ task_id: body.task_id }), { status: 201 });
      }),
    );
    const user = userEvent.setup();
    renderApp(["/tasks"]);

    const list = await screen.findByRole("list", { name: "Planned" });
    const button = within(list).getByRole("button", {
      name: "Start a session on Ring the dentist",
    });
    // It stays disabled until the session read has actually answered, so the click waits for that
    // rather than racing it.
    await waitFor(() => expect(button).toBeEnabled());
    await user.click(button);

    await waitFor(() => expect(started).toEqual(["t1"]));
    // The session is the screen, so starting one goes there rather than leaving the work behind.
    expect(await screen.findByText("Look up the number")).toBeInTheDocument();
    expect(await screen.findByRole("timer", { name: "Focus" })).toBeInTheDocument();
  });

  it("keeps the control shut while the session read has not answered or has failed", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(
      http.get("*/v1/tasks", ({ request }) => {
        const view = new URL(request.url).searchParams.get("view") ?? "planned";
        return HttpResponse.json(
          taskList(view === "planned" ? [{ id: "t1", title: "Ring the dentist" }] : []),
        );
      }),
      http.get("*/v1/sessions/active", () =>
        HttpResponse.json(
          { title: "Server error", status: 500, detail: "The database is busy." },
          { status: 500 },
        ),
      ),
    );
    const { queryClient } = renderApp(["/tasks"]);

    // Not knowing is not the same as knowing there is none: a start sent in that gap is the
    // refusal the control exists to prevent.
    await waitFor(
      () => expect(queryClient.getQueryState(["sessions", "active"])?.status).toBe("error"),
      { timeout: 5_000 },
    );
    const list = await screen.findByRole("list", { name: "Planned" });
    expect(
      within(list).getByRole("button", { name: "Start a session on Ring the dentist" }),
    ).toBeDisabled();
  });

  it("offers no session at all on a task in the trash", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(
      http.get("*/v1/tasks", ({ request }) => {
        const view = new URL(request.url).searchParams.get("view");
        // Deleting keeps the status the task was deleted with, so this row is open and in the bin.
        return HttpResponse.json(
          taskList(
            view === "deleted"
              ? [{ id: "t1", title: "Ring the dentist", status: "open", deleted_at: 5 }]
              : [],
          ),
        );
      }),
    );
    renderApp(["/tasks?view=deleted"]);

    const list = await screen.findByRole("list", { name: "Deleted" });
    expect(within(list).getByText("Ring the dentist")).toBeInTheDocument();
    expect(
      within(list).queryByRole("button", { name: "Start a session on Ring the dentist" }),
    ).not.toBeInTheDocument();
  });

  it("does not report a refused start as a start", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(
      http.get("*/v1/tasks", ({ request }) => {
        const view = new URL(request.url).searchParams.get("view") ?? "planned";
        return HttpResponse.json(
          taskList(view === "planned" ? [{ id: "t1", title: "Ring the dentist" }] : []),
        );
      }),
      // An empty body answers with no error object, so only the status says it was refused.
      http.post("*/v1/sessions", () => new HttpResponse(null, { status: 500 })),
    );
    const user = userEvent.setup();
    renderApp(["/tasks"]);

    const list = await screen.findByRole("list", { name: "Planned" });
    const button = within(list).getByRole("button", {
      name: "Start a session on Ring the dentist",
    });
    await waitFor(() => expect(button).toBeEnabled());
    await user.click(button);

    expect(await screen.findByText("The session did not start.")).toBeInTheDocument();
    expect(screen.queryByRole("timer", { name: "Focus" })).not.toBeInTheDocument();
  });

  it("does not offer a second session while one is running", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(
      http.get("*/v1/tasks", ({ request }) => {
        const view = new URL(request.url).searchParams.get("view") ?? "planned";
        return HttpResponse.json(
          taskList(view === "planned" ? [{ id: "t1", title: "Ring the dentist" }] : []),
        );
      }),
      http.get("*/v1/sessions/active", () => HttpResponse.json(sessionFixture({ task_id: "t9" }))),
    );
    renderApp(["/tasks"]);

    const list = await screen.findByRole("list", { name: "Planned" });
    await waitFor(() =>
      expect(
        within(list).getByRole("button", { name: "Start a session on Ring the dentist" }),
      ).toBeDisabled(),
    );
  });
});

describe("the way back from a session", () => {
  function startedFrom(view: string) {
    return [
      http.get("*/v1/tasks", ({ request }) => {
        const asked = new URL(request.url).searchParams.get("view") ?? "planned";
        return HttpResponse.json(
          taskList(asked === view ? [{ id: "t1", title: "Ring the dentist" }] : []),
        );
      }),
      http.get("*/v1/tasks/:id", ({ params }) =>
        HttpResponse.json(taskFixture({ id: String(params.id), title: "Ring the dentist" })),
      ),
      http.get("*/v1/tasks/:id/steps", () =>
        HttpResponse.json({ steps: [stepFixture({ id: "s2", content: "Look up the number" })] }),
      ),
    ];
  }

  it("names the list the session was started from, not the one Tasks opens on", async () => {
    matchViewport(true);
    rememberToken("test-token");
    let active = false;
    server.use(
      ...startedFrom("backlog"),
      http.get("*/v1/sessions/active", () =>
        active
          ? HttpResponse.json(sessionFixture({ task_id: "t1" }))
          : HttpResponse.json({ title: "Not found", status: 404 }, { status: 404 }),
      ),
      http.post("*/v1/sessions", async ({ request }) => {
        const body = (await request.json()) as { task_id: string };
        active = true;
        return HttpResponse.json(sessionFixture({ task_id: body.task_id }), { status: 201 });
      }),
    );
    const user = userEvent.setup();
    renderApp(["/tasks?view=backlog"]);

    const list = await screen.findByRole("list", { name: "Backlog" });
    const start = within(list).getByRole("button", { name: "Start a session on Ring the dentist" });
    await waitFor(() => expect(start).toBeEnabled());
    await user.click(start);

    // Focus hangs off Tasks, and a bare /tasks means Planned, so the crumb has to carry the view.
    const crumbs = within(await screen.findByRole("navigation", { name: "Breadcrumb" }));
    expect(crumbs.getByRole("link", { name: "Backlog" })).toHaveAttribute(
      "href",
      "/tasks?view=backlog",
    );
    expect(crumbs.queryByRole("link", { name: "Planned" })).not.toBeInTheDocument();
  });

  it("reads the whole way back on the steps page", async () => {
    matchViewport(false);
    rememberToken("test-token");
    server.use(
      ...startedFrom("backlog"),
      http.get("*/v1/sessions/active", () => HttpResponse.json(sessionFixture({ task_id: "t1" }))),
    );
    const user = userEvent.setup();
    renderApp(["/focus?from=backlog"]);

    await user.click(await screen.findByRole("link", { name: /Steps/ }));

    await screen.findByRole("region", { name: "Steps" });
    const crumbs = within(screen.getByRole("navigation", { name: "Breadcrumb" }));
    // Backlog, then the session, then where you are: each step is where you actually came from.
    expect(crumbs.getByRole("link", { name: "Backlog" })).toHaveAttribute(
      "href",
      "/tasks?view=backlog",
    );
    expect(crumbs.getByRole("link", { name: "Focus" })).toHaveAttribute(
      "href",
      "/focus?from=backlog",
    );
    expect(crumbs.getByText("Steps")).toBeInTheDocument();
  });

  it("falls back to the view a bare Tasks opens on when nothing says otherwise", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(
      ...startedFrom("planned"),
      http.get("*/v1/sessions/active", () => HttpResponse.json(sessionFixture({ task_id: "t1" }))),
    );
    renderApp(["/focus"]);

    const crumbs = within(await screen.findByRole("navigation", { name: "Breadcrumb" }));
    expect(crumbs.getByRole("link", { name: "Planned" })).toHaveAttribute("href", "/tasks");
  });
});
