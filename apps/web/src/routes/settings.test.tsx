import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { describe, expect, it } from "vitest";
import { rememberToken } from "@/lib/token";
import { matchViewport, renderApp } from "@/test/render";
import { server } from "@/test/server";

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
  function workspace() {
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
      last_purged_at: null,
      created_at: 0,
      updated_at: 0,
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
    await user.selectOptions(screen.getByLabelText("Time zone"), "Africa/Accra");
    await waitFor(() => expect(sent[1]).toEqual({ time_zone: "Africa/Accra" }));
    await waitFor(() => expect(screen.getByLabelText("Day starts at")).toBeEnabled());
    await user.selectOptions(screen.getByLabelText("Day starts at"), "06:00");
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

    await user.click(await screen.findByRole("button", { name: "Erase the activity log" }));
    expect(erased).toBe(0);
    await user.click(await screen.findByRole("button", { name: "Erase" }));

    expect(await screen.findByText("Activity log erased.")).toBeInTheDocument();
    expect(erased).toBe(1);
  });
});
