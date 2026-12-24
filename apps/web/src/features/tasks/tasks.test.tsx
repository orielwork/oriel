import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import { rememberToken } from "@/lib/token";
import { matchViewport, renderApp } from "@/test/render";
import { server, taskFixture, taskList } from "@/test/server";

afterEach(() => vi.unstubAllGlobals());

function listOf(byView: Record<string, Parameters<typeof taskList>[0]>) {
  return http.get("*/v1/tasks", ({ request }) => {
    const view = new URL(request.url).searchParams.get("view") ?? "planned";
    return HttpResponse.json(taskList(byView[view] ?? []));
  });
}

describe("the Tasks screen", () => {
  it("lists today in the order the server returns, with the next action", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(
      listOf({
        planned: [
          { id: "t1", title: "First by rank", rank: "a0", next_action: "Open the letter" },
          { id: "t2", title: "Second by rank", rank: "a1", next_action: "Ring the office" },
        ],
      }),
    );
    renderApp(["/tasks"]);

    const rows = within(await screen.findByRole("list", { name: "Today" })).getAllByRole(
      "listitem",
    );
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent("First by rank");
    expect(rows[0]).toHaveTextContent("Open the letter");
    expect(rows[1]).toHaveTextContent("Second by rank");

    // Only Inbox may carry a count, so Tasks must not grow one.
    const nav = screen.getByRole("navigation", { name: "Screens" });
    expect(within(nav).getByRole("link", { name: "Tasks" })).toBeInTheDocument();
  });

  it("reads each view from its own query, drafts included", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    const views: string[] = [];
    server.use(
      http.get("*/v1/tasks", ({ request }) => {
        const view = new URL(request.url).searchParams.get("view") ?? "planned";
        views.push(view);
        return HttpResponse.json(
          taskList(view === "drafts" ? [{ id: "d1", title: "Half an idea", status: "draft" }] : []),
        );
      }),
    );
    renderApp(["/tasks"]);

    await waitFor(() => expect(views).toContain("planned"));
    const nav = await screen.findByRole("navigation", { name: "Screens" });
    await user.click(within(nav).getByRole("link", { name: /Drafts/ }));

    const rows = within(await screen.findByRole("list", { name: "Drafts" })).getAllByRole(
      "listitem",
    );
    expect(rows[0]).toHaveTextContent("Half an idea");
    // A draft is not ready, and says so without being made prominent.
    expect(rows[0]).toHaveTextContent("Unfinished");
    expect(views).toContain("drafts");
  });

  it("completes a task and drops one, and offers reopen only where it applies", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    const calls: string[] = [];
    server.use(
      listOf({ planned: [{ id: "t1", title: "Reply to the landlord" }] }),
      http.post("*/v1/tasks/:id/:action", ({ params }) => {
        calls.push(`${params.action} ${params.id}`);
        return HttpResponse.json(taskFixture({ id: String(params.id), status: "done" }));
      }),
    );
    renderApp(["/tasks"]);

    const rows = within(await screen.findByRole("list", { name: "Today" })).getAllByRole(
      "listitem",
    );
    const row = rows[0];
    if (row === undefined) {
      throw new Error("Expected a task row");
    }

    await user.click(within(row).getByRole("button", { name: "Done" }));
    await waitFor(() => expect(calls).toEqual(["complete t1"]));
    expect(await screen.findByText("Task completed.")).toBeInTheDocument();

    await user.click(within(row).getByRole("button", { name: "Task actions" }));
    await user.click(await screen.findByRole("menuitem", { name: "Drop" }));
    await waitFor(() => expect(calls).toEqual(["complete t1", "drop t1"]));

    // Reopen belongs to the Done view, where a finished task is what you are looking at.
    expect(screen.queryByRole("menuitem", { name: "Reopen" })).not.toBeInTheDocument();
  });

  it("promotes a draft, which is the one place a first step is demanded", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    const calls: string[] = [];
    server.use(
      listOf({ drafts: [{ id: "d1", title: "Half an idea", status: "draft" }] }),
      http.post("*/v1/tasks/:id/:action", ({ params }) => {
        calls.push(`${params.action} ${params.id}`);
        return HttpResponse.json(
          { title: "Conflict", status: 409, detail: "The task needs a first step." },
          { status: 409 },
        );
      }),
    );
    renderApp(["/tasks?view=drafts"]);

    await user.click(await screen.findByRole("button", { name: "Promote" }));

    await waitFor(() => expect(calls).toEqual(["promote d1"]));
    expect(await screen.findByText("The task needs a first step.")).toBeInTheDocument();
  });

  it("says each empty view is empty in its own words", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(listOf({}));
    renderApp(["/tasks?view=backlog"]);

    expect(await screen.findByText("The backlog is empty")).toBeInTheDocument();
  });
});
