import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import { rememberToken } from "@/lib/token";
import { matchViewport, renderApp } from "@/test/render";
import { server, taskList } from "@/test/server";
import type { Task } from "./use-tasks";

afterEach(() => vi.unstubAllGlobals());

function withViews(byView: Record<string, Partial<Task>[]>, patches: unknown[]) {
  return [
    http.get("*/v1/tasks", ({ request }) => {
      const view = new URL(request.url).searchParams.get("view") ?? "today";
      return HttpResponse.json(taskList(byView[view] ?? []));
    }),
    http.patch("*/v1/tasks/:id", async ({ request, params }) => {
      patches.push({ id: params.id, ...((await request.json()) as object) });
      return HttpResponse.json(taskList([{}]).tasks[0]);
    }),
  ];
}

async function openPlan() {
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "Plan the day" }));
  await screen.findByRole("dialog");
  return user;
}

describe("plan mode", () => {
  it("shows the day and its candidates together", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(
      ...withViews(
        {
          today: [{ id: "t1", title: "Ring the dentist" }],
          backlog: [
            { id: "b1", title: "File the tax return", deadline: "2027-01-31" },
            { id: "b2", title: "Sort the loft" },
          ],
        },
        [],
      ),
    );
    renderApp(["/tasks"]);

    await openPlan();

    const day = within(await screen.findByRole("list", { name: "Planned" })).getAllByRole(
      "listitem",
    );
    expect(day).toHaveLength(1);
    expect(day[0]).toHaveTextContent("Ring the dentist");

    const pool = within(screen.getByRole("list", { name: "Candidates" })).getAllByRole("listitem");
    expect(pool).toHaveLength(2);
    // A deadline is shown because it is information, and the order is the server's, not its.
    expect(pool[0]).toHaveTextContent("File the tax return");
    expect(pool[0]).toHaveTextContent("Due 2027-01-31");
  });

  it("plans a candidate for the day and takes one back out", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const patches: unknown[] = [];
    server.use(
      ...withViews(
        {
          today: [{ id: "t1", title: "Ring the dentist" }],
          backlog: [{ id: "b1", title: "Sort the loft" }],
        },
        patches,
      ),
    );
    renderApp(["/tasks"]);

    const user = await openPlan();
    const date = await screen.findByLabelText("Planning for");
    const day = (date as HTMLInputElement).value;

    await user.click(screen.getByRole("button", { name: `Plan Sort the loft for ${day}` }));
    await waitFor(() => expect(patches).toEqual([{ id: "b1", planned_for: day, position: "end" }]));

    await user.click(screen.getByRole("button", { name: `Take Ring the dentist off ${day}` }));
    await waitFor(() => expect(patches).toHaveLength(2));
    expect(patches[1]).toEqual({ id: "t1", planned_for: null });
  });

  it("arranges the day by position intent, never by typing a rank", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const patches: unknown[] = [];
    server.use(
      ...withViews(
        {
          today: [
            { id: "t1", title: "First", rank: "a0" },
            { id: "t2", title: "Second", rank: "a1" },
          ],
        },
        patches,
      ),
    );
    renderApp(["/tasks"]);

    const user = await openPlan();

    await user.click(await screen.findByRole("button", { name: "Move Second up" }));

    // The client says where, and the server generates the index: no rank is ever sent.
    await waitFor(() => expect(patches).toEqual([{ id: "t2", position: { before: "t1" } }]));
    expect(screen.queryByLabelText(/rank/i)).not.toBeInTheDocument();
  });

  it("will not move the first task up or the last one down", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(
      ...withViews(
        {
          today: [
            { id: "t1", title: "First" },
            { id: "t2", title: "Second" },
          ],
        },
        [],
      ),
    );
    renderApp(["/tasks"]);

    await openPlan();

    expect(await screen.findByRole("button", { name: "Move First up" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Move Second down" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Move First down" })).toBeEnabled();
  });

  it("writes the cue as the sentence it reads as", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const patches: unknown[] = [];
    server.use(...withViews({ today: [{ id: "t1", title: "call the dentist" }] }, patches));
    renderApp(["/tasks"]);

    const user = await openPlan();

    const cue = await screen.findByLabelText("Cue for call the dentist");
    // The sentence is the layout, so the task's own words finish it on screen.
    expect(screen.getByText(/, I'll call the dentist/)).toBeInTheDocument();

    await user.type(cue, "after lunch{Enter}");

    await waitFor(() => expect(patches).toEqual([{ id: "t1", trigger: "after lunch" }]));
  });
});
