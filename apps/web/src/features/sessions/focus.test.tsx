import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Step } from "@/features/tasks/use-steps";
import { rememberToken } from "@/lib/token";
import { matchViewport, renderApp } from "@/test/render";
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
  it("opens on the current step, and keeps the finished ones off the screen", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(...running(three, { title: "Reply to the landlord" }));
    renderApp(["/focus"]);

    // Scoped to the screen, because the session bar in the sidebar now names the task too.
    expect(
      await within(screen.getByRole("main")).findByText("Reply to the landlord"),
    ).toBeInTheDocument();

    // The first incomplete step is the next action, so it is the one under Now.
    const now = await screen.findByText("Draft it");
    expect(now).toBeInTheDocument();
    expect(within(await screen.findByRole("list", { name: "Later steps" })).getByText("Post it"));

    expect(screen.queryByText("Find the address")).not.toBeInTheDocument();
    expect(screen.getByText("1 step done")).toBeInTheDocument();
  });

  it("shows the description as markdown without letting html through", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(
      ...running(three, {
        title: "Reply to the landlord",
        description: "They want it **in writing**\n\n<img src=x onerror=alert(1)>",
      }),
    );
    renderApp(["/focus"]);

    const strong = await screen.findByText("in writing");
    expect(strong.tagName).toBe("STRONG");
    expect(document.querySelector("img")).toBeNull();
  });

  it("advances the next action when a step is completed, without leaving the session", async () => {
    matchViewport(true);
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

    // The step that was next becomes the one done, and the one after it takes its place, which is
    // the feedback the session is supposed to give while the work is happening.
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Complete Post it" })).toBeInTheDocument(),
    );
    expect(screen.queryByRole("button", { name: "Complete Draft it" })).not.toBeInTheDocument();
    expect(await screen.findByLabelText("Elapsed")).toBeInTheDocument();
  });

  it("asks for a step only once there is one, and adds it without leaving the session", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const added: string[] = [];
    server.use(
      ...running([stepFixture({ id: "s2", content: "Draft it" })]),
      http.post("*/v1/tasks/:id/steps", async ({ request }) => {
        const body = (await request.json()) as { content: string };
        added.push(body.content);
        return HttpResponse.json(stepFixture({ id: "s4", content: body.content }), { status: 201 });
      }),
    );
    const user = userEvent.setup();
    renderApp(["/focus"]);

    // A field standing open is a list asking to be filled in, which is the planning the session
    // deliberately does not open with.
    expect(await screen.findByRole("button", { name: "Add a step" })).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Add a step" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Add a step" }));
    await user.type(screen.getByRole("textbox", { name: "Add a step" }), "Find a stamp{Enter}");

    await waitFor(() => expect(added).toEqual(["Find a stamp"]));
    expect(screen.getByLabelText("Elapsed")).toBeInTheDocument();
  });

  it("says the step is spent rather than treating a finished list as a problem", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(...running([stepFixture({ id: "s2", content: "Draft it", completed_at: 2 })]));
    renderApp(["/focus"]);

    expect(await screen.findByText("No step left.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add a step" })).toBeInTheDocument();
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
    // Scoped to the screen, because the session bar in the sidebar reads the same state.
    expect(within(screen.getByRole("main")).getByText("On a break")).toBeInTheDocument();
    // Breaking is not interrupting, so the one control the paused screen does not offer is break.
    expect(screen.queryByRole("button", { name: "Break" })).not.toBeInTheDocument();
  });

  it("sends an interruption note so it lands in the inbox rather than stopping the work", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const sent: { type: string; note?: string }[] = [];
    server.use(
      ...running([stepFixture({ id: "s2", content: "Draft it" })]),
      http.post("*/v1/sessions/:id/events", async ({ request }) => {
        sent.push((await request.json()) as { type: string; note?: string });
        return HttpResponse.json(sessionFixture({ state: "interrupted" }));
      }),
    );
    const user = userEvent.setup();
    renderApp(["/focus"]);

    await user.click(await screen.findByRole("button", { name: "Interrupt" }));
    await user.type(await screen.findByRole("textbox", { name: "Note" }), "The phone rang");
    await user.click(screen.getByRole("button", { name: "Interrupt" }));

    await waitFor(() => expect(sent).toEqual([{ type: "interrupt", note: "The phone rang" }]));
  });

  it("keeps the note when the interruption is refused, so it can be sent again", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(
      ...running([stepFixture({ id: "s2", content: "Draft it" })]),
      http.post("*/v1/sessions/:id/events", () =>
        HttpResponse.json(
          { title: "Server error", status: 500, detail: "The database is busy." },
          { status: 500 },
        ),
      ),
    );
    const user = userEvent.setup();
    renderApp(["/focus"]);

    await user.click(await screen.findByRole("button", { name: "Interrupt" }));
    const note = await screen.findByRole("textbox", { name: "Note" });
    await user.type(note, "The phone rang");
    await user.click(screen.getByRole("button", { name: "Interrupt" }));

    // What was typed is the whole point of the dialog, so a refusal leaves it on screen.
    expect(await screen.findByText("The database is busy.")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Note" })).toHaveValue("The phone rang");
  });

  it("refreshes the captures when a note becomes one", async () => {
    matchViewport(true);
    rememberToken("test-token");
    let reads = 0;
    server.use(
      ...running([stepFixture({ id: "s2", content: "Draft it" })]),
      http.get("*/v1/captures", () => {
        reads += 1;
        return HttpResponse.json({ captures: [], next_cursor: null });
      }),
      http.post("*/v1/sessions/:id/events", () =>
        HttpResponse.json(sessionFixture({ state: "interrupted" })),
      ),
    );
    const user = userEvent.setup();
    renderApp(["/focus"]);

    await waitFor(() => expect(reads).toBeGreaterThan(0));
    const before = reads;

    await user.click(await screen.findByRole("button", { name: "Interrupt" }));
    await user.type(await screen.findByRole("textbox", { name: "Note" }), "The phone rang");
    await user.click(screen.getByRole("button", { name: "Interrupt" }));

    // The note is written as a capture, so the inbox and its count are affected by this write.
    await waitFor(() => expect(reads).toBeGreaterThan(before));
  });

  it("ends the session and can complete the task with it", async () => {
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

    await user.click(await screen.findByRole("button", { name: "End and complete" }));

    await waitFor(() => expect(sent).toEqual([{ type: "end", complete_task: true }]));
  });

  it("says no session is running rather than showing an empty one", async () => {
    matchViewport(true);
    rememberToken("test-token");
    renderApp(["/focus"]);

    expect(await screen.findByText("No session is running")).toBeInTheDocument();
    expect(screen.queryByLabelText("Elapsed")).not.toBeInTheDocument();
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

    const list = await screen.findByRole("list", { name: "Today" });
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
    expect(await screen.findByLabelText("Elapsed")).toBeInTheDocument();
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
    const list = await screen.findByRole("list", { name: "Today" });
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

    const list = await screen.findByRole("list", { name: "Today" });
    const button = within(list).getByRole("button", {
      name: "Start a session on Ring the dentist",
    });
    await waitFor(() => expect(button).toBeEnabled());
    await user.click(button);

    expect(await screen.findByText("The session did not start.")).toBeInTheDocument();
    expect(screen.queryByLabelText("Elapsed")).not.toBeInTheDocument();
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

    const list = await screen.findByRole("list", { name: "Today" });
    await waitFor(() =>
      expect(
        within(list).getByRole("button", { name: "Start a session on Ring the dentist" }),
      ).toBeDisabled(),
    );
  });
});
