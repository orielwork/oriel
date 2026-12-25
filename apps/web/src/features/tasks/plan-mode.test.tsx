import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import { rememberToken } from "@/lib/token";
import { matchViewport, renderApp } from "@/test/render";
import { server, taskList } from "@/test/server";
import type { Task } from "./use-tasks";

afterEach(() => vi.unstubAllGlobals());

const TODAY = "2026-12-19";
const TOMORROW = "2026-12-20";

// Keyed by view and date, so a test can assert the planner asked about the day it is showing.
function withDays(
  byKey: Record<string, Partial<Task>[]>,
  seen: string[] = [],
  patches: unknown[] = [],
) {
  return [
    http.get("*/v1/tasks", ({ request }) => {
      const url = new URL(request.url);
      const view = url.searchParams.get("view") ?? "planned";
      const date = url.searchParams.get("date");
      seen.push(`${view}@${date ?? "default"}`);
      return HttpResponse.json(taskList(byKey[`${view}@${date ?? "default"}`] ?? []));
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
  it("re-reads the day before opening, so a tab left open past midnight plans today", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const seen: string[] = [];
    let day = TODAY;
    server.use(
      http.get("*/v1/workspace", () =>
        HttpResponse.json({
          id: "workspace-1",
          name: "My Workspace",
          time_zone: "UTC",
          day_start_hour: 0,
          older_after_days: 30,
          purge_after_days: null,
          payload_retention_days: 30,
          last_purged_at: null,
          current_day: day,
          created_at: 0,
          updated_at: 0,
        }),
      ),
      ...withDays(
        {
          [`planned@${TOMORROW}`]: [{ id: "t1", title: "Ring the dentist" }],
        },
        seen,
      ),
    );
    renderApp(["/tasks"]);

    // The tab has been sitting here since yesterday: nothing refetches the workspace on its own.
    await waitFor(() => expect(screen.getByRole("button", { name: "Plan the day" })).toBeEnabled());
    day = TOMORROW;

    await openPlan();

    await waitFor(() => expect(seen).toContain(`planned@${TOMORROW}`));
    expect(seen).not.toContain(`planned@${TODAY}`);
    expect(await screen.findByDisplayValue(TOMORROW)).toBeInTheDocument();
  });

  it("says which column failed and offers that column a retry", async () => {
    matchViewport(true);
    rememberToken("test-token");
    let failing = true;
    server.use(
      http.get("*/v1/tasks", ({ request }) => {
        const view = new URL(request.url).searchParams.get("view") ?? "planned";
        if (view === "planned" && failing) {
          return HttpResponse.json(
            { title: "Server error", status: 500, detail: "The database is busy." },
            { status: 500 },
          );
        }
        return HttpResponse.json(
          taskList(
            view === "planned"
              ? [{ id: "t1", title: "Ring the dentist" }]
              : [{ id: "b1", title: "Sort the loft" }],
          ),
        );
      }),
    );
    renderApp(["/tasks"]);

    const user = await openPlan();
    const planner = within(screen.getByRole("dialog"));

    // The day failed, so it must not read as a day with nothing in it.
    expect(await planner.findByText("The database is busy.")).toBeInTheDocument();
    expect(planner.queryByText("Nothing planned yet.")).not.toBeInTheDocument();
    // The other column loaded, and says so.
    const pool = within(await planner.findByRole("list", { name: "Candidates" })).getAllByRole(
      "listitem",
    );
    expect(pool[0]).toHaveTextContent("Sort the loft");

    failing = false;
    await user.click(await planner.findByRole("button", { name: "Try again" }));

    const planned = within(await planner.findByRole("list", { name: "Planned" })).getAllByRole(
      "listitem",
    );
    expect(planned[0]).toHaveTextContent("Ring the dentist");
  });

  it("follows a cue changed elsewhere, and never writes the old text back over it", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const patches: unknown[] = [];
    let trigger = "after lunch";
    server.use(
      http.get("*/v1/tasks", ({ request }) => {
        const view = new URL(request.url).searchParams.get("view") ?? "planned";
        return HttpResponse.json(
          taskList(
            view === "planned"
              ? [
                  { id: "t1", title: "Ring the dentist", trigger },
                  { id: "t2", title: "Sort the loft", trigger: null },
                ]
              : [],
          ),
        );
      }),
      http.patch("*/v1/tasks/:id", async ({ request, params }) => {
        patches.push({ id: params.id, ...((await request.json()) as object) });
        return HttpResponse.json(taskList([{}]).tasks[0]);
      }),
    );
    renderApp(["/tasks"]);

    const user = await openPlan();
    const field = await screen.findByLabelText("Cue for Ring the dentist");
    expect(field).toHaveValue("after lunch");

    // Anything that writes refetches both columns, which is when the stale field would surface.
    trigger = "after coffee";
    await user.click(screen.getByRole("button", { name: "Take Sort the loft off 2026-12-19" }));

    await waitFor(() => expect(field).toHaveValue("after coffee"));

    await user.click(field);
    await user.tab();

    expect(patches).toHaveLength(1);
    expect(patches[0]).toMatchObject({ id: "t2" });
  });

  it("keeps an edit that has not been saved when the list refetches under it", async () => {
    matchViewport(true);
    rememberToken("test-token");
    let trigger: string | null = null;
    server.use(
      http.get("*/v1/tasks", ({ request }) => {
        const view = new URL(request.url).searchParams.get("view") ?? "planned";
        return HttpResponse.json(
          taskList(
            view === "planned"
              ? [
                  { id: "t1", title: "Ring the dentist", trigger: null },
                  { id: "t2", title: "Sort the loft", trigger },
                ]
              : [],
          ),
        );
      }),
      http.patch("*/v1/tasks/:id", () => HttpResponse.json(taskList([{}]).tasks[0])),
    );
    renderApp(["/tasks"]);

    const user = await openPlan();
    const field = await screen.findByLabelText("Cue for Ring the dentist");
    await user.type(field, "after the school run");

    trigger = "whenever";
    await user.click(screen.getByRole("button", { name: "Take Sort the loft off 2026-12-19" }));

    await waitFor(() =>
      expect(screen.getByLabelText("Cue for Sort the loft")).toHaveValue("whenever"),
    );
    expect(field).toHaveValue("after the school run");
  });

  it("asks about the day being planned, not the day it happens to be", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const seen: string[] = [];
    server.use(
      ...withDays(
        {
          [`planned@${TODAY}`]: [{ id: "t1", title: "Ring the dentist" }],
          [`backlog@${TODAY}`]: [{ id: "b1", title: "Sort the loft" }],
        },
        seen,
      ),
    );
    renderApp(["/tasks"]);

    await openPlan();

    // The day comes from the workspace, so both columns are read for that date explicitly.
    await waitFor(() => expect(seen).toContain(`planned@${TODAY}`));
    expect(seen).toContain(`backlog@${TODAY}`);

    const day = within(await screen.findByRole("list", { name: "Planned" })).getAllByRole(
      "listitem",
    );
    expect(day[0]).toHaveTextContent("Ring the dentist");
    const pool = within(screen.getByRole("list", { name: "Candidates" })).getAllByRole("listitem");
    expect(pool[0]).toHaveTextContent("Sort the loft");
  });

  it("follows the date field to another day in both columns", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const seen: string[] = [];
    server.use(
      ...withDays(
        {
          [`planned@${TODAY}`]: [{ id: "t1", title: "Today's work" }],
          [`planned@${TOMORROW}`]: [{ id: "t2", title: "Tomorrow's work" }],
          // A task on today is behind the day being planned, so it is a candidate for tomorrow.
          [`backlog@${TOMORROW}`]: [{ id: "t1", title: "Today's work" }],
        },
        seen,
      ),
    );
    renderApp(["/tasks"]);

    const user = await openPlan();
    await waitFor(() => expect(seen).toContain(`planned@${TODAY}`));

    const field = await screen.findByLabelText("Planning for");
    await user.clear(field);
    await user.type(field, TOMORROW);

    await waitFor(() => expect(seen).toContain(`planned@${TOMORROW}`));
    expect(seen).toContain(`backlog@${TOMORROW}`);

    const day = within(await screen.findByRole("list", { name: "Planned" })).getAllByRole(
      "listitem",
    );
    expect(day[0]).toHaveTextContent("Tomorrow's work");
  });

  it("plans a candidate for the day shown and takes one back out", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const patches: unknown[] = [];
    server.use(
      ...withDays(
        {
          [`planned@${TODAY}`]: [{ id: "t1", title: "Ring the dentist" }],
          [`backlog@${TODAY}`]: [{ id: "b1", title: "Sort the loft" }],
        },
        [],
        patches,
      ),
    );
    renderApp(["/tasks"]);

    const user = await openPlan();

    await user.click(
      await screen.findByRole("button", { name: `Plan Sort the loft for ${TODAY}` }),
    );
    await waitFor(() =>
      expect(patches).toEqual([{ id: "b1", planned_for: TODAY, position: "end" }]),
    );

    await user.click(screen.getByRole("button", { name: `Take Ring the dentist off ${TODAY}` }));
    await waitFor(() => expect(patches).toHaveLength(2));
    expect(patches[1]).toEqual({ id: "t1", planned_for: null });
  });

  it("arranges the day by position intent, never by typing a rank", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const patches: unknown[] = [];
    server.use(
      ...withDays(
        {
          [`planned@${TODAY}`]: [
            { id: "t1", title: "First", rank: "a0" },
            { id: "t2", title: "Second", rank: "a1" },
          ],
        },
        [],
        patches,
      ),
    );
    renderApp(["/tasks"]);

    const user = await openPlan();

    await user.click(await screen.findByRole("button", { name: "Move Second up" }));

    await waitFor(() => expect(patches).toEqual([{ id: "t2", position: { before: "t1" } }]));
    expect(screen.queryByLabelText(/rank/i)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Move First up" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Move Second down" })).toBeDisabled();
  });

  it("writes the cue as the sentence it reads as", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const patches: unknown[] = [];
    server.use(
      ...withDays({ [`planned@${TODAY}`]: [{ id: "t1", title: "call the dentist" }] }, [], patches),
    );
    renderApp(["/tasks"]);

    const user = await openPlan();

    const cue = await screen.findByLabelText("Cue for call the dentist");
    expect(screen.getByText(/, I'll call the dentist/)).toBeInTheDocument();

    await user.type(cue, "after lunch{Enter}");

    await waitFor(() => expect(patches).toEqual([{ id: "t1", trigger: "after lunch" }]));
  });

  it("offers more of each column rather than stopping at one page", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(
      http.get("*/v1/tasks", ({ request }) => {
        const url = new URL(request.url);
        const view = url.searchParams.get("view");
        const cursor = url.searchParams.get("cursor");
        if (cursor !== null) {
          return HttpResponse.json(taskList([{ id: `${view}-2`, title: `${view} page two` }]));
        }
        return HttpResponse.json({
          tasks: taskList([{ id: `${view}-1`, title: `${view} page one` }]).tasks,
          next_cursor: "more",
        });
      }),
    );
    renderApp(["/tasks"]);

    const user = await openPlan();

    await user.click(await screen.findByRole("button", { name: "More candidates" }));
    expect(await screen.findByText("backlog page two")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "More planned" }));
    expect(await screen.findByText("planned page two")).toBeInTheDocument();
  });

  it("never opens for a day that is not a date", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(...withDays({}));

    // A deep link is not a promise that the value is a day.
    renderApp(["/tasks?plan=yesterday"]);
    await screen.findByRole("button", { name: "Plan the day" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    renderApp(["/tasks?plan=2026-02-31"]);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("closes without leaving the planner behind the back button", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(...withDays({}));
    const { router } = renderApp(["/tasks"]);

    const user = await openPlan();
    await waitFor(() => expect(router.state.location.search).toBe(`?plan=${TODAY}`));

    await user.click(screen.getByRole("button", { name: "Done" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(router.state.location.search).toBe("");
    // Opening and closing both replaced, so there is no planner entry to go back to.
    expect(router.state.historyAction).toBe("REPLACE");
  });
});
