import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import { rememberToken } from "@/lib/token";
import { matchViewport, renderApp } from "@/test/render";
import { server, taskList } from "@/test/server";

afterEach(() => vi.unstubAllGlobals());

const DAY = "2026-12-19";

function preview(counts: { planned: number; done?: number; dropped?: number; open: number }) {
  return http.get("*/v1/close", () =>
    HttpResponse.json({
      day: DAY,
      tasks_planned: counts.planned,
      tasks_done: counts.done ?? 0,
      tasks_dropped: counts.dropped ?? 0,
      tasks_open: counts.open,
    }),
  );
}

function theDay() {
  return HttpResponse.json(
    taskList([
      { id: "t1", title: "Ring the dentist", rank: "a0", planned_for: DAY },
      { id: "t2", title: "File the invoice", rank: "a1", planned_for: DAY },
    ]),
  );
}

function closed(carried: number, returned: number) {
  return HttpResponse.json({
    day: DAY,
    tasks_planned: carried + returned,
    tasks_carried: carried,
    tasks_returned: returned,
  });
}

function open(at = "/tasks") {
  rememberToken("test-token");
  matchViewport(true);
  return renderApp([at]);
}

describe("closing the day from the Planned view", () => {
  it("is offered on the workspace's own day", async () => {
    server.use(
      preview({ planned: 2, open: 2 }),
      http.get("*/v1/tasks", () => theDay()),
    );
    open();

    expect(await screen.findByRole("button", { name: "Day actions" })).toBeInTheDocument();
  });

  it("is offered on no other day", async () => {
    server.use(
      preview({ planned: 2, open: 2 }),
      http.get("*/v1/tasks", () => theDay()),
    );
    // The close takes no date and acts on the workspace's own day, so a day being browsed has
    // nothing to offer: its leftovers are moved or taken off the day from their own rows.
    open("/tasks?date=2026-12-22");

    await screen.findByRole("list", { name: "Planned" });
    expect(screen.queryByRole("button", { name: "Day actions" })).not.toBeInTheDocument();
  });

  it("says what the day holds before it closes anything", async () => {
    server.use(
      preview({ planned: 5, done: 2, dropped: 1, open: 2 }),
      http.get("*/v1/tasks", () => theDay()),
    );
    const user = userEvent.setup();
    open();

    // The ids the move names come from the rows on screen, so the menu is opened once they are
    // there, which is the only state a person can open it from anyway.
    await screen.findByRole("list", { name: "Planned" });
    await user.click(await screen.findByRole("button", { name: "Day actions" }));
    await user.click(await screen.findByRole("menuitem", { name: "Close the day" }));

    expect(
      await screen.findByText("Today holds 5 tasks: 2 done, 1 cancelled, 2 still open."),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/2 tasks go back to the backlog, keeping no day\./),
    ).toBeInTheDocument();
  });

  it("counts a single task as one", async () => {
    server.use(
      preview({ planned: 1, open: 1 }),
      http.get("*/v1/tasks", () => theDay()),
    );
    const user = userEvent.setup();
    open();

    await screen.findByRole("list", { name: "Planned" });
    await user.click(await screen.findByRole("button", { name: "Day actions" }));
    await user.click(await screen.findByRole("menuitem", { name: "Close the day" }));

    expect(await screen.findByText(/1 task goes back to the backlog/)).toBeInTheDocument();
  });

  it("returns what is left by naming nothing", async () => {
    const sent: unknown[] = [];
    server.use(
      preview({ planned: 2, open: 2 }),
      http.get("*/v1/tasks", () => theDay()),
      http.post("*/v1/close", async ({ request }) => {
        sent.push(await request.json());
        return closed(0, 2);
      }),
    );
    const user = userEvent.setup();
    open();

    // The ids the move names come from the rows on screen, so the menu is opened once they are
    // there, which is the only state a person can open it from anyway.
    await screen.findByRole("list", { name: "Planned" });
    await user.click(await screen.findByRole("button", { name: "Day actions" }));
    await user.click(await screen.findByRole("menuitem", { name: "Close the day" }));
    await user.click(await screen.findByRole("button", { name: "Close the day" }));

    // The endpoint returns to the backlog exactly what the body leaves out, so returning is the
    // absence of a list rather than a second instruction.
    await waitFor(() => expect(sent).toEqual([{ tasks: [] }]));
    expect(await screen.findByText("Day closed. 2 back in the backlog.")).toBeInTheDocument();
  });

  it("moves what is left to the day it is given", async () => {
    const sent: unknown[] = [];
    server.use(
      preview({ planned: 2, open: 2 }),
      http.get("*/v1/tasks", () => theDay()),
      http.post("*/v1/close", async ({ request }) => {
        sent.push(await request.json());
        return closed(2, 0);
      }),
    );
    const user = userEvent.setup();
    open();

    // The ids the move names come from the rows on screen, so the menu is opened once they are
    // there, which is the only state a person can open it from anyway.
    await screen.findByRole("list", { name: "Planned" });
    await user.click(await screen.findByRole("button", { name: "Day actions" }));
    await user.click(await screen.findByRole("menuitem", { name: "Close and move..." }));
    // A carry has to land after the day being closed, so the grid and the quick row refuse the
    // close day itself.
    expect(await screen.findByRole("button", { name: "Today" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Tomorrow" }));

    await waitFor(() =>
      expect(sent).toEqual([
        {
          tasks: [
            { id: "t1", planned_for: "2026-12-20" },
            { id: "t2", planned_for: "2026-12-20" },
          ],
        },
      ]),
    );
  });

  it("offers no move when the day holds nothing open", async () => {
    server.use(
      preview({ planned: 3, done: 3, open: 0 }),
      http.get("*/v1/tasks", () => HttpResponse.json(taskList([]))),
    );
    const user = userEvent.setup();
    open();

    await screen.findByText("Nothing planned for today");
    await user.click(await screen.findByRole("button", { name: "Day actions" }));
    expect(await screen.findByRole("menuitem", { name: "Close the day" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Close and move..." })).not.toBeInTheDocument();
  });
});
