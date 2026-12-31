import { useQueryClient } from "@tanstack/react-query";
import { renderHook, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { delay, HttpResponse, http } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import { rememberToken } from "@/lib/token";
import { matchViewport, Providers, renderApp } from "@/test/render";
import { server, stepFixture, taskFixture, taskList } from "@/test/server";
import { unsavedDescription, useTaskEdits } from "./use-edit-task";
import type { Step } from "./use-steps";
import type { Task } from "./use-tasks";

afterEach(() => vi.unstubAllGlobals());

function taskWith(overrides: Partial<Task>, steps: Step[]) {
  return [
    http.get("*/v1/tasks", ({ request }) => {
      const view = new URL(request.url).searchParams.get("view") ?? "planned";
      return HttpResponse.json(taskList(view === "planned" ? [overrides] : []));
    }),
    http.get("*/v1/tasks/:id", ({ params }) =>
      HttpResponse.json(taskFixture({ ...overrides, id: String(params.id) })),
    ),
    http.get("*/v1/tasks/:id/steps", () => HttpResponse.json({ steps })),
  ];
}

async function openTask(name: RegExp) {
  const user = userEvent.setup();
  const list = await screen.findByRole("list", { name: "Planned" });
  await user.click(within(list).getByRole("link", { name }));
  return user;
}

describe("a task's description and steps", () => {
  it("renders the description as markdown without letting html through", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(
      ...taskWith(
        {
          id: "t1",
          title: "Fix the tap",
          description: "It **drips**, worse when cold\n\n<img src=x onerror=alert(1)>",
        },
        [],
      ),
    );
    renderApp(["/tasks"]);

    await openTask(/Fix the tap/);

    const pane = await screen.findByRole("region", { name: "Details" });
    expect(within(pane).getByText("drips").tagName).toBe("STRONG");
    expect(pane.querySelector("[onerror]")).toBeNull();
    expect(within(pane).queryByText(/img src=x/)).not.toBeInTheDocument();
    expect(within(pane).queryByText(/onerror/)).not.toBeInTheDocument();
  });

  it("renders a checklist, ticked where the markdown ticked it", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(
      ...taskWith(
        { id: "t1", title: "Fix the tap", description: "- [ ] Buy milk\n- [x] Done thing" },
        [],
      ),
    );
    renderApp(["/tasks"]);

    await openTask(/Fix the tap/);

    const pane = await screen.findByRole("region", { name: "Details" });
    // The description is written here rather than only read, so the boxes are the editor's own
    // and live: the app paints them through `index.css` rather than swapping the component.
    const checkboxes = pane.querySelectorAll<HTMLInputElement>('input[type="checkbox"]');
    expect(checkboxes).toHaveLength(2);
    expect(Array.from(checkboxes).some((input) => input.disabled)).toBe(false);
    expect(Array.from(checkboxes).map((input) => input.checked)).toEqual([false, true]);
  });

  it("marks the first incomplete step as the next action and follows the list", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(
      ...taskWith({ id: "t1", title: "Fix the tap", next_action: "Find the stopcock" }, [
        stepFixture({ id: "s1", content: "Ring the plumber", completed_at: 1 }),
        stepFixture({ id: "s2", content: "Find the stopcock" }),
        stepFixture({ id: "s3", content: "Turn the water off" }),
      ]),
    );
    renderApp(["/tasks"]);

    await openTask(/Fix the tap/);

    const steps = within(await screen.findByRole("list", { name: "Steps" })).getAllByRole(
      "listitem",
    );
    expect(steps).toHaveLength(3);
    expect(steps[0]).toHaveTextContent("Ring the plumber");
    const pane = screen.getByRole("region", { name: "Details" });
    expect(within(pane).getByText("Find the stopcock", { selector: "button" })).toHaveClass(
      "font-medium",
    );
    expect(within(pane).getByText("Turn the water off", { selector: "button" })).not.toHaveClass(
      "font-medium",
    );
  });

  it("adds a step one at a time, never asking for a list", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const added: unknown[] = [];
    server.use(
      ...taskWith({ id: "t1", title: "Fix the tap" }, []),
      http.post("*/v1/tasks/:id/steps", async ({ request }) => {
        added.push(await request.json());
        return HttpResponse.json({ step: stepFixture({ content: "x" }), task: taskFixture({}) });
      }),
    );
    renderApp(["/tasks"]);

    const user = await openTask(/Fix the tap/);
    const field = await screen.findByLabelText("Add a step");
    await user.type(field, "Find the stopcock{Enter}");

    await waitFor(() => expect(added).toEqual([{ content: "Find the stopcock" }]));
    // The field empties for the next one rather than growing a second row to fill in.
    await waitFor(() => expect(field).toHaveValue(""));
  });

  it("keeps the typed step when the server refuses it", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(
      ...taskWith({ id: "t1", title: "Fix the tap" }, []),
      http.post("*/v1/tasks/:id/steps", () =>
        HttpResponse.json(
          { title: "Conflict", status: 409, detail: "The task cannot take a step." },
          { status: 409 },
        ),
      ),
    );
    renderApp(["/tasks"]);

    const user = await openTask(/Fix the tap/);
    const field = await screen.findByLabelText("Add a step");
    await user.type(field, "Find the stopcock{Enter}");

    expect(await screen.findByText("The task cannot take a step.")).toBeInTheDocument();
    // Retyping a line the server never took is the one thing this must not ask for.
    expect(field).toHaveValue("Find the stopcock");
  });

  it("reports a refused step write even when the error body is empty", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(
      ...taskWith({ id: "t1", title: "Fix the tap" }, []),
      http.post("*/v1/tasks/:id/steps", () => new HttpResponse(null, { status: 500 })),
    );
    renderApp(["/tasks"]);

    const user = await openTask(/Fix the tap/);
    const field = await screen.findByLabelText("Add a step");
    await user.type(field, "Find the stopcock{Enter}");

    // An empty refusal answers with no error object, so the status has to decide the outcome
    // rather than the body.
    expect(await screen.findByText("The step was not added.")).toBeInTheDocument();
    expect(field).toHaveValue("Find the stopcock");
  });

  it("keeps an ordered list starting where the description says", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(
      ...taskWith(
        { id: "t1", title: "Fix the tap", description: "3. Check the valve\n4. Bleed it" },
        [],
      ),
    );
    renderApp(["/tasks"]);

    await openTask(/Fix the tap/);

    const pane = await screen.findByRole("region", { name: "Details" });
    expect(pane.querySelectorAll('[data-content-type="numberedListItem"]')).toHaveLength(2);
    expect(pane.querySelector('[data-content-type="numberedListItem"]')).toHaveAttribute(
      "data-start",
      "3",
    );
  });

  it("completes a step, uncompletes it, and deletes one", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const calls: string[] = [];
    server.use(
      ...taskWith({ id: "t1", title: "Fix the tap" }, [
        stepFixture({ id: "s1", content: "Find the stopcock" }),
      ]),
      http.post("*/v1/tasks/:id/steps/:stepId/:action", ({ params }) => {
        calls.push(`${params.action} ${params.stepId}`);
        return HttpResponse.json({ step: stepFixture({}), task: taskFixture({}) });
      }),
      http.delete("*/v1/tasks/:id/steps/:stepId", ({ params }) => {
        calls.push(`delete ${params.stepId}`);
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderApp(["/tasks"]);

    const user = await openTask(/Fix the tap/);

    await user.click(await screen.findByRole("button", { name: "Complete Find the stopcock" }));
    await waitFor(() => expect(calls).toEqual(["complete s1"]));

    await user.click(screen.getByRole("button", { name: "Delete Find the stopcock" }));
    await waitFor(() => expect(calls).toEqual(["complete s1", "delete s1"]));
  });

  it("orders a step from its handle rather than a pair of arrows", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const moves: unknown[] = [];
    server.use(
      ...taskWith({ id: "t1", title: "Fix the tap" }, [
        stepFixture({ id: "s1", content: "Find the stopcock" }),
        stepFixture({ id: "s2", content: "Ring the plumber" }),
      ]),
      http.patch("*/v1/tasks/:id/steps/:stepId", async ({ request, params }) => {
        moves.push({ step: params.stepId, ...((await request.json()) as object) });
        return HttpResponse.json({ step: stepFixture({}), task: taskFixture({}) });
      }),
    );
    renderApp(["/tasks"]);

    const user = await openTask(/Fix the tap/);

    await user.click(await screen.findByRole("button", { name: "Move Find the stopcock" }));
    await user.click(await screen.findByRole("menuitem", { name: "Move down" }));
    await waitFor(() => expect(moves).toEqual([{ step: "s1", position: { after: "s2" } }]));
  });

  it("edits a step in place and sends only a changed one", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const edits: unknown[] = [];
    server.use(
      ...taskWith({ id: "t1", title: "Fix the tap" }, [
        stepFixture({ id: "s1", content: "Find the stopcock" }),
      ]),
      http.patch("*/v1/tasks/:id/steps/:stepId", async ({ request }) => {
        edits.push(await request.json());
        return HttpResponse.json({ step: stepFixture({}), task: taskFixture({}) });
      }),
    );
    renderApp(["/tasks"]);

    const user = await openTask(/Fix the tap/);

    await user.click(await screen.findByText("Find the stopcock", { selector: "button" }));
    const field = await screen.findByLabelText("Step");
    await user.clear(field);
    await user.type(field, "Find the stopcock under the sink{Enter}");

    await waitFor(() => expect(edits).toEqual([{ content: "Find the stopcock under the sink" }]));
  });
});

describe("editing a task in the detail panel", () => {
  it("opens a task without writing its description back over itself", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const patches: unknown[] = [];
    server.use(
      ...taskWith({ id: "t1", title: "Fix the tap", description: "- Buy a washer\n- Fit it" }, []),
      http.patch("*/v1/tasks/:id", async ({ request }) => {
        patches.push(await request.json());
        return HttpResponse.json(taskFixture({ id: "t1" }));
      }),
    );
    renderApp(["/tasks"]);

    await openTask(/Fix the tap/);
    await screen.findByRole("region", { name: "Details" });
    // The markdown comes back from the editor re-serialised, so an opened task would otherwise
    // save a description nobody typed. Waited out past the pause that commits an edit.
    await new Promise((resolve) => setTimeout(resolve, 1200));

    expect(patches).toEqual([]);
  });

  it("shows a refused description again when the task is reopened, until it is saved", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const patches: unknown[] = [];
    let refuse = true;
    server.use(
      ...taskWith({ id: "t1", title: "Fix the tap", description: "The old text" }, []),
      http.patch("*/v1/tasks/:id", async ({ request }) => {
        patches.push(await request.json());
        return refuse
          ? HttpResponse.json(
              { title: "Server error", status: 500, detail: "The database is busy." },
              { status: 500 },
            )
          : HttpResponse.json(taskFixture({ id: "t1" }));
      }),
    );
    // jsdom cannot type into the editor, so the refused write is made through the panel's hook.
    const panel = renderHook(() => useTaskEdits("t1"), { wrapper: Providers });
    panel.result.current.save({ description: "What I just wrote" });
    await screen.findByText("The database is busy.");
    panel.unmount();

    renderApp(["/tasks"]);
    const user = await openTask(/Fix the tap/);
    expect(await screen.findByLabelText("Description")).toHaveTextContent("What I just wrote");

    refuse = false;
    await user.click(await screen.findByRole("button", { name: "Try again" }));
    await waitFor(() => expect(patches).toHaveLength(2));
    expect(patches[1]).toEqual({ description: "What I just wrote" });
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument(),
    );
  });

  it("shows a description that is still being saved when the task is reopened", async () => {
    matchViewport(true);
    rememberToken("test-token");
    let answer = () => {};
    const answered = new Promise<void>((resolve) => {
      answer = resolve;
    });
    server.use(
      ...taskWith({ id: "slow", title: "Fix the tap", description: "The old text" }, []),
      http.patch("*/v1/tasks/:id", async () => {
        await answered;
        return HttpResponse.json(taskFixture({ id: "slow" }));
      }),
    );
    const panel = renderHook(() => useTaskEdits("slow"), { wrapper: Providers });
    panel.result.current.save({ description: "What I just wrote" });
    panel.unmount();

    renderApp(["/tasks"]);
    await openTask(/Fix the tap/);
    expect(await screen.findByLabelText("Description")).toHaveTextContent("What I just wrote");
    answer();
    await waitFor(() => expect(unsavedDescription("slow")).toBeUndefined());
  });

  it("shows a saved description when the task is reopened from what is cached", async () => {
    rememberToken("test-token");
    server.use(
      http.patch("*/v1/tasks/:id", () =>
        HttpResponse.json(taskFixture({ id: "cached", description: "What I just wrote" })),
      ),
    );
    const panel = renderHook(() => ({ edits: useTaskEdits("cached"), client: useQueryClient() }), {
      wrapper: Providers,
    });
    const { client, edits } = panel.result.current;
    const old = taskFixture({ id: "cached", description: "Old" });
    client.setQueryData(["task", "cached"], old);
    let readOld = () => {};
    client
      .fetchQuery({
        queryKey: ["task", "cached"],
        staleTime: 0,
        queryFn: () => new Promise((resolve) => (readOld = () => resolve(old))),
      })
      .catch(() => {});
    edits.save({ description: "What I just wrote" });

    await waitFor(() => expect(unsavedDescription("cached")).toBeUndefined());
    readOld();
    await delay(20);
    expect(client.getQueryData(["task", "cached"])).toMatchObject({
      description: "What I just wrote",
    });
  });

  it("does not let an older pane's save clear what a newer pane could not save", async () => {
    rememberToken("test-token");
    const written: unknown[] = [];
    server.use(
      http.patch("*/v1/tasks/:id", async ({ request }) => {
        const { description } = (await request.json()) as { description: string };
        written.push(description);
        if (description === "First") {
          await delay(150);
          return HttpResponse.json(taskFixture({ id: "two-panes" }));
        }
        return HttpResponse.json({ title: "Server error", status: 500 }, { status: 500 });
      }),
    );
    const older = renderHook(() => useTaskEdits("two-panes"), { wrapper: Providers });
    older.result.current.save({ description: "First" });
    older.unmount();
    const newer = renderHook(() => useTaskEdits("two-panes"), { wrapper: Providers });
    newer.result.current.save({ description: "Second" });

    // Long enough for the slow older save to answer last, if nothing puts the two in order.
    await delay(400);
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
    expect(written).toEqual(["First", "Second"]);
    expect(unsavedDescription("two-panes")).toBe("Second");
  });

  it("does not retry an edit that a newer one has replaced", async () => {
    rememberToken("test-token");
    const written: unknown[] = [];
    let answer = () => {};
    const answered = new Promise<void>((resolve) => {
      answer = resolve;
    });
    server.use(
      http.patch("*/v1/tasks/:id", async ({ request }) => {
        const { description } = (await request.json()) as { description: string };
        written.push(description);
        if (description === "First") {
          return HttpResponse.json({ title: "Server error", status: 500 }, { status: 500 });
        }
        await answered;
        return HttpResponse.json(taskFixture({ id: "replaced" }));
      }),
    );
    const user = userEvent.setup();
    const panel = renderHook(() => useTaskEdits("replaced"), { wrapper: Providers });
    panel.result.current.save({ description: "First" });
    const retry = await screen.findByRole("button", { name: "Try again" });
    panel.result.current.save({ description: "Second" });
    await user.click(retry);
    answer();

    await waitFor(() => expect(unsavedDescription("replaced")).toBeUndefined());
    panel.result.current.save({ description: "Third" });
    await waitFor(() => expect(written).toEqual(["First", "Second", "Third"]));
  });

  it("renames a task when the title is left, and sends nothing when it is unchanged", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const patches: unknown[] = [];
    server.use(
      ...taskWith({ id: "t1", title: "Fix the tap" }, []),
      http.patch("*/v1/tasks/:id", async ({ request }) => {
        patches.push(await request.json());
        return HttpResponse.json(taskFixture({ id: "t1" }));
      }),
    );
    renderApp(["/tasks"]);

    const user = await openTask(/Fix the tap/);
    const title = await screen.findByLabelText("Title");

    await user.click(title);
    await user.tab();
    expect(patches).toEqual([]);

    await user.clear(title);
    await user.type(title, "Fix the kitchen tap");
    await user.tab();

    await waitFor(() => expect(patches).toEqual([{ title: "Fix the kitchen tap" }]));
  });

  it("reopens a finished task from the header, leaving the menu its own actions", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const calls: string[] = [];
    server.use(
      ...taskWith({ id: "t1", title: "Fix the tap", status: "done", completed_at: 1 }, []),
      http.post("*/v1/tasks/:id/:action", ({ params }) => {
        calls.push(`${params.action} ${params.id}`);
        return HttpResponse.json(taskFixture({ id: String(params.id) }));
      }),
    );
    renderApp(["/tasks"]);

    const user = await openTask(/Fix the tap/);

    const pane = await screen.findByRole("region", { name: "Details" });
    await user.click(within(pane).getByRole("button", { name: "Reopen" }));
    await waitFor(() => expect(calls).toEqual(["reopen t1"]));

    // Reopening is the header's job now, so what is left in the menu is destructive and needs
    // no rule standing over nothing.
    await user.click(within(pane).getByRole("button", { name: "More actions" }));
    const menu = await screen.findByRole("menu");
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((item) => item.textContent),
    ).toEqual(["Delete to trash", "Delete permanently"]);
    expect(menu.querySelectorAll('[data-slot="dropdown-menu-separator"]')).toHaveLength(0);
  });

  it("refuses to save an emptied title, and puts the name back", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const patches: unknown[] = [];
    server.use(
      ...taskWith({ id: "t1", title: "Fix the tap" }, []),
      http.patch("*/v1/tasks/:id", async ({ request }) => {
        patches.push(await request.json());
        return HttpResponse.json(taskFixture({ id: "t1" }));
      }),
    );
    renderApp(["/tasks"]);

    const user = await openTask(/Fix the tap/);
    const title = await screen.findByLabelText("Title");
    await user.clear(title);
    await user.tab();

    // A task cannot be nameless, so the field is the wrong place to learn that: it just refuses.
    expect(patches).toEqual([]);
    expect(title).toHaveValue("Fix the tap");
  });
});
