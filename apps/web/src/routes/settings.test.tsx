import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { describe, expect, it } from "vitest";
import { rememberToken } from "@/lib/token";
import { matchViewport, renderApp } from "@/test/render";
import { server } from "@/test/server";

function workspace(having: Record<string, unknown> = {}) {
  const sent: Record<string, unknown>[] = [];
  let current: Record<string, unknown> = {
    id: "workspace-1",
    name: "My Workspace",
    time_zone: "UTC",
    current_day: "2026-12-19",
    day_start_hour: 4,
    older_after_days: 14,
    purge_after_days: null,
    payload_retention_days: 30,
    focus_minutes: 25,
    focus_check_in_minutes: 60,
    check_in_grace_minutes: 10,
    abandon_after_minutes: 30,
    break_minutes: 5,
    longer_breaks: true,
    last_purged_at: null,
    created_at: 0,
    updated_at: 0,
    ...having,
  };
  server.use(
    http.get("*/v1/workspace", () => HttpResponse.json(current)),
    http.patch("*/v1/workspace", async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>;
      sent.push(body);
      current = { ...current, ...body };
      return HttpResponse.json(current);
    }),
  );
  return sent;
}

describe("the focus settings", () => {
  it("writes a limit on the way out of its field", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const sent: Record<string, unknown>[] = [];
    server.use(
      http.patch("*/v1/workspace", async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        sent.push(body);
        return HttpResponse.json({
          id: "workspace-1",
          name: "My Workspace",
          time_zone: "UTC",
          current_day: "2026-12-19",
          day_start_hour: 0,
          older_after_days: 30,
          purge_after_days: null,
          payload_retention_days: 30,
          focus_minutes: 25,
          focus_check_in_minutes: 60,
          check_in_grace_minutes: 10,
          abandon_after_minutes: 30,
          break_minutes: 5,
          longer_breaks: true,
          ...body,
          last_purged_at: null,
          created_at: 0,
          updated_at: 0,
        });
      }),
    );
    const user = userEvent.setup();
    renderApp(["/settings?view=focus"]);

    const ring = await screen.findByLabelText("The ring");
    expect(ring).toHaveValue(25);

    await user.clear(ring);
    await user.type(ring, "30");
    await user.tab();

    // Saved on the way out rather than on every keystroke, since a number being retyped is
    // briefly nothing and nothing is not a setting.
    await waitFor(() => expect(sent).toEqual([{ focus_minutes: 30 }]));
  });

  it("sends nothing for a value outside what a limit can be", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const sent: unknown[] = [];
    server.use(
      http.patch("*/v1/workspace", async ({ request }) => {
        sent.push(await request.json());
        return new HttpResponse(null, { status: 500 });
      }),
    );
    const user = userEvent.setup();
    renderApp(["/settings?view=focus"]);

    const forgotten = await screen.findByLabelText("End a forgotten break after");
    await user.clear(forgotten);
    await user.tab();

    // An emptied field falls back to what it was rather than asking the server to refuse it.
    await waitFor(() => expect(forgotten).toHaveValue(30));
    expect(sent).toEqual([]);
  });

  it("keeps the chime to this browser, so nothing is asked of the server for it", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const sent: unknown[] = [];
    server.use(
      http.patch("*/v1/workspace", async ({ request }) => {
        sent.push(await request.json());
        return new HttpResponse(null, { status: 500 });
      }),
    );
    const user = userEvent.setup();
    renderApp(["/settings?view=focus"]);

    const chime = await screen.findByRole("switch", { name: "Chime" });
    expect(chime).toBeChecked();

    await user.click(chime);

    await waitFor(() => expect(chime).not.toBeChecked());
    expect(sent).toEqual([]);
  });
});

describe("the workspace settings", () => {
  it("saves the name, the time zone and when the day starts", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const sent = workspace();
    const user = userEvent.setup();
    renderApp(["/settings?view=workspace"]);

    const name = await screen.findByLabelText("Name");
    await user.clear(name);
    await user.type(name, "Home{Enter}");
    await waitFor(() => expect(sent).toEqual([{ name: "Home" }]));
    await waitFor(() => expect(screen.getByLabelText("Time zone")).toBeEnabled());
    await user.click(screen.getByLabelText("Time zone"));
    await user.click(await screen.findByRole("option", { name: "Africa/Accra" }));
    await waitFor(() => expect(sent[1]).toEqual({ time_zone: "Africa/Accra" }));
    await waitFor(() => expect(screen.getByLabelText("Day starts at")).toBeEnabled());
    await user.click(screen.getByLabelText("Day starts at"));
    await user.click(await screen.findByRole("option", { name: "06:00" }));
    await waitFor(() => expect(sent[2]).toEqual({ day_start_hour: 6 }));
  });

  it("keeps the name when the field is left empty", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const sent = workspace();
    const user = userEvent.setup();
    renderApp(["/settings?view=workspace"]);

    const name = await screen.findByLabelText("Name");
    await user.clear(name);
    await user.tab();

    await waitFor(() => expect(name).toHaveValue("My Workspace"));
    expect(sent).toEqual([]);
  });

  it("steps a longer time set through the API down by one day", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const sent = workspace({ purge_after_days: 5000 });
    const user = userEvent.setup();
    renderApp(["/settings?view=workspace"]);

    await user.click(
      await screen.findByRole("button", { name: "Decrease Delete permanently after" }),
    );

    await waitFor(() => expect(sent).toEqual([{ purge_after_days: 4999 }]));
  });

  it("asks before the trash starts emptying itself, and not before it stops", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const sent = workspace();
    const user = userEvent.setup();
    renderApp(["/settings?view=workspace"]);

    await user.click(await screen.findByRole("switch", { name: "Empty the trash by itself" }));
    expect(sent).toEqual([]);
    await user.click(await screen.findByRole("button", { name: "Turn on" }));
    await waitFor(() => expect(sent).toEqual([{ purge_after_days: 30 }]));

    expect(await screen.findByLabelText("Delete permanently after")).toHaveValue(30);
    const on = screen.getByRole("switch", { name: "Empty the trash by itself" });
    await waitFor(() => expect(on).toBeEnabled());
    await user.click(on);
    await waitFor(() => expect(sent[1]).toEqual({ purge_after_days: null }));
  });

  it("erases the activity log only once it is confirmed", async () => {
    matchViewport(true);
    rememberToken("test-token");
    let erased = 0;
    server.use(
      http.delete("*/v1/activity", () => {
        erased += 1;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = userEvent.setup();
    renderApp(["/settings?view=activity"]);

    await user.click(await screen.findByRole("button", { name: "Erase log" }));
    expect(erased).toBe(0);
    await user.click(await screen.findByRole("button", { name: "Erase" }));

    expect(await screen.findByText("Activity log erased.")).toBeInTheDocument();
    expect(erased).toBe(1);
  });
});

describe("the break settings", () => {
  it("saves the length of a break, and whether longer focus earns a longer one", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const sent = workspace();
    const user = userEvent.setup();
    renderApp(["/settings?view=focus"]);

    await user.click(await screen.findByRole("button", { name: "Increase Break length" }));
    await waitFor(() => expect(sent).toEqual([{ break_minutes: 10 }]));
    const longer = screen.getByRole("switch", { name: "Longer breaks after longer focus" });
    expect(longer).toBeChecked();
    await waitFor(() => expect(longer).toBeEnabled());
    await user.click(longer);
    await waitFor(() => expect(sent[1]).toEqual({ longer_breaks: false }));
  });
});

describe("what this browser prefers", () => {
  it("opens on the chosen home view", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const user = userEvent.setup();
    const first = renderApp(["/settings?view=general"]);

    await user.click(await screen.findByLabelText("Default home view"));
    await user.click(await screen.findByRole("option", { name: "Backlog" }));
    first.unmount();

    const { router } = renderApp(["/"]);
    await waitFor(() => expect(router.state.location.pathname).toBe("/tasks"));
    expect(router.state.location.search).toBe("?view=backlog");
  });

  it("opens on Planned when the stored home is not a place it knows", async () => {
    matchViewport(true);
    rememberToken("test-token");
    localStorage.setItem("oriel.preferences", JSON.stringify({ home: "/nowhere" }));

    const { router } = renderApp(["/"]);

    await waitFor(() => expect(router.state.location.pathname).toBe("/tasks"));
  });

  it("hides a sidebar row and brings it back, and never hides the inbox", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const user = userEvent.setup();
    renderApp(["/settings?view=appearance"]);
    const sidebar = () => within(screen.getByRole("navigation", { name: "Screens", hidden: true }));
    expect(await screen.findByRole("button", { name: "Customise sidebar" })).toBeInTheDocument();
    expect(sidebar().getByRole("link", { name: "Drafts", hidden: true })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Customise sidebar" }));
    const drafts = await screen.findByRole("menuitemcheckbox", { name: "Drafts" });
    expect(screen.getByRole("menuitemcheckbox", { name: "Inbox" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await user.click(drafts);
    expect(sidebar().queryByRole("link", { name: "Drafts", hidden: true })).toBeNull();

    await user.click(drafts);
    expect(sidebar().getByRole("link", { name: "Drafts", hidden: true })).toBeInTheDocument();
  });

  it("puts the font size, the cursor and the links on the page, and remembers them", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const user = userEvent.setup();
    renderApp(["/settings?view=appearance"]);

    await user.click(await screen.findByLabelText("Font size"));
    await user.click(await screen.findByRole("option", { name: "Large" }));
    await user.click(screen.getByRole("switch", { name: "Use pointer cursors" }));
    await user.click(screen.getByRole("switch", { name: "Underline links" }));

    expect(document.documentElement.dataset).toMatchObject({
      fontSize: "large",
      pointerCursor: "true",
      underlineLinks: "false",
    });
    expect(JSON.parse(localStorage.getItem("oriel.preferences") ?? "")).toMatchObject({
      fontSize: "large",
      pointerCursor: true,
      underlineLinks: false,
    });
  });

  it("catches up with a change another tab made while nothing here was listening", async () => {
    matchViewport(true);
    rememberToken("test-token");
    document.documentElement.dataset.fontSize = "default";
    localStorage.setItem("oriel.preferences", JSON.stringify({ fontSize: "large" }));

    renderApp(["/inbox"]);

    await waitFor(() => expect(document.documentElement.dataset.fontSize).toBe("large"));
  });
});

describe("the about menu", () => {
  it("leads to the documentation and the code", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const user = userEvent.setup();
    renderApp(["/inbox"]);

    await user.click(await screen.findByRole("button", { name: "About Oriel" }));

    expect(await screen.findByRole("menuitem", { name: "Documentation" })).toHaveAttribute(
      "href",
      "https://orielwork.mintlify.site",
    );
    expect(screen.getByRole("menuitem", { name: "GitHub" })).toHaveAttribute(
      "href",
      "https://github.com/orielwork/oriel",
    );
  });
});
