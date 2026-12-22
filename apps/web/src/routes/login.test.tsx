import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { readToken, SESSION_STORAGE_KEY } from "@/lib/token";
import { renderApp } from "@/test/render";

describe("login", () => {
  it("rejects a token the API does not accept and keeps nothing", async () => {
    const user = userEvent.setup();
    renderApp(["/login"]);

    await user.type(screen.getByLabelText("Server API token"), "wrong-token");
    await user.click(screen.getByRole("button", { name: "Continue with API key" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("The token is not valid");
    expect(readToken()).toBeNull();
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  it("keeps an accepted token in the browser session until it expires", async () => {
    const user = userEvent.setup();
    renderApp(["/login"]);

    await user.type(screen.getByLabelText("Server API token"), "test-token");
    await user.click(screen.getByRole("button", { name: "Continue with API key" }));

    expect(await screen.findByRole("button", { name: "Open sidebar" })).toBeInTheDocument();
    expect(readToken()).toBe("test-token");
    expect(localStorage.getItem(SESSION_STORAGE_KEY)).toContain("test-token");
    expect(sessionStorage.length).toBe(0);
  });
});
