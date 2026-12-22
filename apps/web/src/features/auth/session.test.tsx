import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { describe, expect, it } from "vitest";
import { api } from "@/api/client";
import { readToken, rememberToken, SESSION_STORAGE_KEY } from "@/lib/token";
import { renderApp } from "@/test/render";
import { server } from "@/test/server";

describe("session", () => {
  it("sends a visitor without a credential to login", async () => {
    renderApp(["/"]);

    expect(await screen.findByLabelText("Server API token")).toBeInTheDocument();
  });

  it("shows a not found page inside the workspace", async () => {
    rememberToken("test-token");
    renderApp(["/missing"]);

    expect(await screen.findByText("Page not found")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open sidebar" })).toBeInTheDocument();
  });

  it("shows a public not found page without a credential", async () => {
    renderApp(["/missing"]);

    expect(await screen.findByText("Page not found")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Go back" })).toBeInTheDocument();
  });

  it("clears the credential and returns to login on 401", async () => {
    rememberToken("test-token");
    renderApp(["/"]);
    expect(screen.getByRole("button", { name: "Open sidebar" })).toBeInTheDocument();

    server.use(
      http.get("*/v1/workspace", () =>
        HttpResponse.json(
          { title: "Unauthorized", status: 401, detail: "The token is not valid" },
          { status: 401 },
        ),
      ),
    );

    await act(async () => {
      await api.GET("/v1/workspace");
    });

    expect(await screen.findByLabelText("Server API token")).toBeInTheDocument();
    expect(readToken()).toBeNull();
  });

  it("forgets the credential on logout", async () => {
    const user = userEvent.setup();
    rememberToken("test-token");
    renderApp(["/"]);

    await user.click(screen.getByRole("button", { name: "Open sidebar" }));
    await user.click(await screen.findByRole("button", { name: /My Workspace/ }));
    await user.click(screen.getByRole("menuitem", { name: "Log out" }));

    expect(await screen.findByLabelText("Server API token")).toBeInTheDocument();
    expect(readToken()).toBeNull();
  });

  it("closes and reopens the sidebar", async () => {
    const user = userEvent.setup();
    rememberToken("test-token");
    renderApp(["/"]);

    await user.click(screen.getByRole("button", { name: "Open sidebar" }));
    await user.click(await screen.findByRole("button", { name: "Close sidebar" }));

    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Close sidebar" })).not.toBeInTheDocument(),
    );

    await user.click(screen.getByRole("button", { name: "Open sidebar" }));

    expect(await screen.findByRole("button", { name: "Close sidebar" })).toBeInTheDocument();
  });
});

describe("stored session", () => {
  it("stays signed in when the app mounts again", async () => {
    rememberToken("test-token");
    const first = renderApp(["/tasks"]);
    expect(await screen.findByRole("heading", { name: "Tasks" })).toBeInTheDocument();

    first.unmount();
    renderApp(["/tasks"]);

    expect(await screen.findByRole("heading", { name: "Tasks" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Server API token")).not.toBeInTheDocument();
  });

  it("ignores a session that has expired", async () => {
    localStorage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({ token: "test-token", expiresAt: Date.now() - 1 }),
    );
    renderApp(["/tasks"]);

    expect(await screen.findByLabelText("Server API token")).toBeInTheDocument();
    expect(localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
  });
});

describe("superseded sessions", () => {
  it("keeps a replacement key when an older request is refused", async () => {
    rememberToken("test-token");
    renderApp(["/tasks"]);
    expect(await screen.findByRole("heading", { name: "Tasks" })).toBeInTheDocument();

    server.use(
      http.get("*/v1/workspace", () =>
        HttpResponse.json(
          { title: "Unauthorized", status: 401, detail: "The token is not valid" },
          { status: 401 },
        ),
      ),
    );

    await act(async () => {
      await api.GET("/v1/workspace", { headers: { Authorization: "Bearer stale-token" } });
    });

    expect(readToken()).toBe("test-token");
    expect(screen.queryByLabelText("Server API token")).not.toBeInTheDocument();
  });
});
