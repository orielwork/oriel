import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LoadingScreen } from "./loading-screen";

describe("LoadingScreen", () => {
  it("announces that the app is loading", () => {
    render(<LoadingScreen />);
    expect(screen.getByRole("status", { name: "Loading" })).toBeInTheDocument();
  });
});
