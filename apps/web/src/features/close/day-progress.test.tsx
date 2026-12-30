import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import { rememberToken } from "@/lib/token";
import { matchViewport, renderApp } from "@/test/render";
import { server, taskFixture, taskList } from "@/test/server";

afterEach(() => vi.unstubAllGlobals());

function day(counts: { planned: number; done: number; dropped?: number; open?: number }) {
  return http.get("*/v1/close", () =>
    HttpResponse.json({
      day: "2026-12-19",
      tasks_planned: counts.planned,
      tasks_done: counts.done,
      tasks_dropped: counts.dropped ?? 0,
      tasks_open: counts.open ?? counts.planned - counts.done - (counts.dropped ?? 0),
    }),
  );
}

describe("the day-progress readout", () => {
  it("reports the day as a count of what is done", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(day({ planned: 7, done: 3, dropped: 1 }));
    renderApp(["/tasks"]);

    expect(await screen.findByRole("img", { name: "3 of 7 done" })).toBeInTheDocument();
  });

  it("shows nothing when nothing was planned", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(day({ planned: 0, done: 0 }));
    const { queryClient } = renderApp(["/tasks"]);

    await waitFor(() => expect(queryClient.getQueryState(["close"])?.status).toBe("success"));

    expect(screen.queryByRole("img", { name: /done/ })).not.toBeInTheDocument();
    expect(screen.queryByText("Nothing planned for today.")).not.toBeInTheDocument();
    expect(screen.queryByText(/0 of 0/)).not.toBeInTheDocument();
  });

  it("stays visible when the sidebar is collapsed", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    server.use(day({ planned: 4, done: 2 }));
    renderApp(["/tasks"]);

    expect(await screen.findByRole("img", { name: "2 of 4 done" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Close sidebar" }));

    await screen.findByRole("button", { name: "Open sidebar" });
    expect(screen.getByRole("img", { name: "2 of 4 done" })).toBeInTheDocument();
  });

  it("stays visible on a phone, where the sidebar is a drawer that starts closed", async () => {
    matchViewport(false);
    rememberToken("test-token");
    server.use(day({ planned: 4, done: 2 }));
    renderApp(["/tasks"]);

    expect(await screen.findByRole("img", { name: "2 of 4 done" })).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Screens" })).not.toBeInTheDocument();
  });

  it("follows the day when a task is completed", async () => {
    matchViewport(true);
    rememberToken("test-token");
    let done = 2;
    server.use(
      http.get("*/v1/close", () =>
        HttpResponse.json({
          day: "2026-12-19",
          tasks_planned: 4,
          tasks_done: done,
          tasks_dropped: 0,
          tasks_open: 4 - done,
        }),
      ),
      http.get("*/v1/tasks", () =>
        HttpResponse.json(taskList([{ id: "t1", title: "Ring the dentist" }])),
      ),
      http.post("*/v1/tasks/:id/complete", () => {
        done += 1;
        return HttpResponse.json(taskFixture({ id: "t1", status: "done" }));
      }),
    );
    const user = userEvent.setup();
    renderApp(["/tasks"]);

    expect(await screen.findByRole("img", { name: "2 of 4 done" })).toBeInTheDocument();

    const row = within(await screen.findByRole("list", { name: "Planned" })).getAllByRole(
      "listitem",
    )[0];
    await user.click(
      within(row as HTMLElement).getByRole("button", { name: "Complete Ring the dentist" }),
    );

    // A readout that does not move when the thing it counts moves is worse than none at all.
    await waitFor(() =>
      expect(screen.getByRole("img", { name: "3 of 4 done" })).toBeInTheDocument(),
    );
  });

  it("shows nothing at all until the day has answered", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(
      http.get("*/v1/close", () =>
        HttpResponse.json(
          { title: "Server error", status: 500, detail: "The database is busy." },
          { status: 500 },
        ),
      ),
    );
    const { queryClient } = renderApp(["/tasks"]);

    // The navigation renders whatever the day answers, so waiting for it would assert nothing but
    // the loading state. Wait for the read to have actually given up.
    await waitFor(() => expect(queryClient.getQueryState(["close"])?.status).toBe("error"), {
      timeout: 5_000,
    });
    expect(screen.queryByRole("img", { name: /done/ })).not.toBeInTheDocument();
    expect(screen.queryByText("Nothing planned for today.")).not.toBeInTheDocument();
  });
});
