import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import { rememberToken } from "@/lib/token";
import { matchViewport, renderApp } from "@/test/render";
import { server } from "@/test/server";
import { type DailyStats, formatDayLong, formatDayRange, formatDayShort } from "./model";

afterEach(() => vi.unstubAllGlobals());

const MINUTE = 60_000;

function day(overrides: Partial<DailyStats> & { day: string }): DailyStats {
  return {
    captures_captured: 0,
    captures_processed: 0,
    tasks_created: 0,
    tasks_planned: null,
    tasks_completed: 0,
    tasks_dropped: 0,
    tasks_carried: null,
    tasks_returned: null,
    sessions: 0,
    focus_ms: 0,
    break_ms: 0,
    interrupted_ms: 0,
    interruptions: 0,
    swept: false,
    closed: false,
    computed_at: 0,
    ...overrides,
  };
}

function statsOf(rows: DailyStats[], requests?: URL[]) {
  return http.get("*/v1/stats", ({ request }) => {
    requests?.push(new URL(request.url));
    return HttpResponse.json({ stats: rows });
  });
}

const activeRows = [
  day({
    day: "2026-12-18",
    captures_captured: 1,
    captures_processed: 1,
    tasks_created: 1,
    tasks_completed: 1,
    sessions: 1,
    focus_ms: 30 * MINUTE,
  }),
  day({
    day: "2026-12-19",
    captures_captured: 2,
    captures_processed: 1,
    tasks_created: 2,
    tasks_completed: 2,
    sessions: 1,
    focus_ms: 30 * MINUTE,
  }),
];

describe("the Activity screen", () => {
  it("reads twice the range so each tile can compare two equal windows", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const requests: URL[] = [];
    server.use(statsOf(activeRows, requests));
    renderApp(["/activity"]);

    expect(await screen.findByText("Focus time")).toBeInTheDocument();
    expect(screen.getByText(formatDayRange("2026-11-20", "2026-12-19"))).toBeInTheDocument();

    expect(requests).toHaveLength(1);
    // Sixty days are read so the thirty on screen have thirty behind them to compare against.
    expect(requests[0]?.searchParams.get("from")).toBe("2026-10-21");
    expect(requests[0]?.searchParams.get("to")).toBe("2026-12-19");

    const summary = screen.getByRole("region", { name: "Summary" });
    expect(within(summary).getByText("1h")).toBeInTheDocument();
    expect(within(summary).getByText("Tasks finished")).toBeInTheDocument();
    expect(within(summary).getByText("of 3 created")).toBeInTheDocument();
    expect(within(summary).getByText("Captures processed")).toBeInTheDocument();
    expect(within(summary).getByText("of 3 captured")).toBeInTheDocument();
    expect(within(summary).getByText("Active days")).toBeInTheDocument();
    expect(within(summary).getByText("7% of the range")).toBeInTheDocument();
  });

  it("states each tile's change against the window before it", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(
      statsOf([
        // The fourteen days read for a seven-day view split at 2026-12-13.
        day({ day: "2026-12-08", tasks_completed: 2, focus_ms: 60 * MINUTE, sessions: 1 }),
        day({ day: "2026-12-18", tasks_completed: 3, focus_ms: 30 * MINUTE, sessions: 1 }),
      ]),
    );
    renderApp(["/activity?range=7d"]);

    await screen.findByText("Focus time");
    expect(screen.getByText(formatDayRange("2026-12-13", "2026-12-19"))).toBeInTheDocument();

    expect(screen.getByText("+50%")).toBeInTheDocument();
    expect(screen.getByText("-50%")).toBeInTheDocument();
    expect(screen.getAllByText("vs previous 7 days").length).toBeGreaterThan(0);
  });

  it("switches the preset in the URL and asks for twice the shorter range", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    const requests: URL[] = [];
    server.use(statsOf(activeRows, requests));
    const { router } = renderApp(["/activity"]);

    await screen.findByText(formatDayRange("2026-11-20", "2026-12-19"));
    await user.click(screen.getByRole("button", { name: "7 days" }));

    await waitFor(() => expect(router.state.location.search).toBe("?range=7d"));
    await waitFor(() => expect(requests.length).toBeGreaterThanOrEqual(2));
    const latest = requests[requests.length - 1];
    expect(latest?.searchParams.get("from")).toBe("2026-12-06");
    expect(latest?.searchParams.get("to")).toBe("2026-12-19");
    expect(await screen.findByText(formatDayRange("2026-12-13", "2026-12-19"))).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "7 days" })).toHaveAttribute("aria-pressed", "true");
  });

  it("stacks session time by day, selects a day by click and keyboard, and switches metric", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    server.use(
      statsOf([
        day({
          day: "2026-12-18",
          tasks_completed: 1,
          tasks_created: 2,
          sessions: 2,
          focus_ms: 120 * MINUTE,
          break_ms: 10 * MINUTE,
        }),
        day({
          day: "2026-12-19",
          captures_captured: 4,
          captures_processed: 2,
          tasks_completed: 3,
          sessions: 1,
          focus_ms: 15 * MINUTE,
        }),
      ]),
    );
    renderApp(["/activity?range=7d"]);

    const chart = await screen.findByRole("group", { name: "Session time by day" });
    const bar18 = within(chart).getByRole("button", { name: /Focus 2h, Break 10m/ });
    const bar19 = within(chart).getByRole("button", { name: /Focus 15m/ });

    // The latest active day starts selected.
    expect(bar19).toHaveAttribute("aria-pressed", "true");
    expect(bar18).toHaveAttribute("aria-pressed", "false");
    expect(
      screen.getByRole("heading", { level: 3, name: formatDayLong("2026-12-19") }),
    ).toBeInTheDocument();

    await user.click(bar18);
    expect(bar18).toHaveAttribute("aria-pressed", "true");
    expect(
      screen.getByRole("heading", { level: 3, name: formatDayLong("2026-12-18") }),
    ).toBeInTheDocument();

    await user.keyboard("{ArrowRight}");
    await waitFor(() => expect(bar19).toHaveAttribute("aria-pressed", "true"));

    const metricGroup = screen.getByRole("group", { name: "Chart metric" });
    await user.click(within(metricGroup).getByRole("button", { name: "Captures" }));

    const captures = await screen.findByRole("group", { name: "Captures by day" });
    expect(
      within(captures).getByRole("button", { name: /Processed 2, Captured 4/ }),
    ).toBeInTheDocument();
  });

  it("shows the calendar and weekday rhythm only once the range is wide enough", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    server.use(statsOf(activeRows));
    renderApp(["/activity"]);

    const calendar = await screen.findByRole("region", { name: "Focus calendar" });
    expect(screen.getByRole("region", { name: "Weekday rhythm" })).toBeInTheDocument();
    expect(within(calendar).getByText("Up to 30m in a day")).toBeInTheDocument();

    const cell = within(calendar).getByRole("button", {
      name: `${formatDayLong("2026-12-18")}: 30m focus`,
    });
    await user.click(cell);
    expect(cell).toHaveAttribute("aria-pressed", "true");
    expect(
      screen.getByRole("heading", { level: 3, name: formatDayLong("2026-12-18") }),
    ).toBeInTheDocument();

    // A week holds one of each weekday, so there is no weekly pattern to read from it.
    await user.click(screen.getByRole("button", { name: "7 days" }));
    await waitFor(() =>
      expect(screen.queryByRole("region", { name: "Focus calendar" })).not.toBeInTheDocument(),
    );
    expect(screen.queryByRole("region", { name: "Weekday rhythm" })).not.toBeInTheDocument();
  });

  it("breaks sessions, day habits and the capture flow into their own panels", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(
      statsOf([
        day({
          day: "2026-12-19",
          captures_captured: 5,
          captures_processed: 3,
          tasks_created: 4,
          tasks_planned: 6,
          tasks_completed: 3,
          tasks_dropped: 1,
          tasks_carried: 2,
          tasks_returned: 1,
          sessions: 2,
          focus_ms: 60 * MINUTE,
          break_ms: 20 * MINUTE,
          interrupted_ms: 5 * MINUTE,
          interruptions: 2,
          swept: true,
          closed: true,
        }),
      ]),
    );
    renderApp(["/activity?range=7d"]);

    const sessions = await screen.findByRole("region", { name: "Sessions" });
    expect(
      within(sessions).getByRole("img", {
        name: "Session time: Focus 1h, Break 20m, Interrupted 5m",
      }),
    ).toBeInTheDocument();
    expect(within(sessions).getByText("71%")).toBeInTheDocument();
    expect(within(sessions).getByText("Average session")).toBeInTheDocument();
    expect(within(sessions).getByText("2 · 1.0 a session")).toBeInTheDocument();

    const habits = screen.getByRole("region", { name: "Days that included" });
    expect(within(habits).getByText("A capture")).toBeInTheDocument();
    expect(within(habits).getByText("A close")).toBeInTheDocument();
    expect(within(habits).getAllByText("1 of 7").length).toBe(4);

    const flow = screen.getByRole("region", { name: "Captures and tasks" });
    expect(within(flow).getByText("2 more in than out")).toBeInTheDocument();
    expect(within(flow).getByText("3 finished of 4 created")).toBeInTheDocument();
    expect(within(flow).getByText("Moved between days")).toBeInTheDocument();
  });

  it("lists every active day newest first, with the full set of counts", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(statsOf(activeRows));
    renderApp(["/activity?range=7d"]);

    const table = await screen.findByRole("table");
    const rows = within(table).getAllByRole("row");
    expect(rows).toHaveLength(3);
    expect(
      within(rows[1] as HTMLElement).getByRole("button", {
        name: formatDayLong("2026-12-19"),
      }),
    ).toBeInTheDocument();
    expect(
      within(rows[2] as HTMLElement).getByRole("button", {
        name: formatDayLong("2026-12-18"),
      }),
    ).toBeInTheDocument();
    for (const column of ["Interrupts", "Created", "Finished", "Cancelled", "Captured"]) {
      expect(within(table).getByRole("columnheader", { name: column })).toBeInTheDocument();
    }
    expect(within(rows[1] as HTMLElement).getByText(formatDayShort("2026-12-19"))).toBeVisible();
  });

  it("keeps the range control in a positive empty state", async () => {
    matchViewport(true);
    rememberToken("test-token");
    renderApp(["/activity"]);

    expect(await screen.findByText("Nothing in this range yet")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "30 days" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "90 days" })).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("offers a retry after a failed read", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    let fail = true;
    server.use(
      http.get("*/v1/stats", () => {
        if (fail) {
          return HttpResponse.json(
            { title: "Server error", status: 500, detail: "The database is busy." },
            { status: 500 },
          );
        }
        return HttpResponse.json({ stats: activeRows });
      }),
    );
    renderApp(["/activity"]);

    await waitFor(() => expect(screen.getByText("Could not load activity")).toBeInTheDocument(), {
      timeout: 5_000,
    });
    expect(screen.getByText("The database is busy.")).toBeInTheDocument();

    fail = false;
    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(
      await screen.findByRole("region", { name: "Focus calendar" }, { timeout: 5_000 }),
    ).toBeInTheDocument();
  });
});
