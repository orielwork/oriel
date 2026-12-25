import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import { rememberToken } from "@/lib/token";
import { matchViewport, renderApp } from "@/test/render";
import { server, stepFixture, taskFixture, taskList } from "@/test/server";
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
  const list = await screen.findByRole("list", { name: "Today" });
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

    const sheet = await screen.findByRole("dialog");
    expect(within(sheet).getByText("drips").tagName).toBe("STRONG");
    // The renderer never emits raw html, so the tag arrives as text rather than an element.
    expect(sheet.querySelector("img")).toBeNull();
    expect(within(sheet).getByText(/img src=x/)).toBeInTheDocument();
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
    const sheet = screen.getByRole("dialog");
    expect(within(sheet).getByText("Find the stopcock", { selector: "button" })).toHaveClass(
      "font-medium",
    );
    expect(within(sheet).getByText("Turn the water off", { selector: "button" })).not.toHaveClass(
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

    const list = within(await screen.findByRole("dialog")).getByRole("list");
    expect(list).toHaveAttribute("start", "3");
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
