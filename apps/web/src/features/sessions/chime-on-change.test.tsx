import { renderHook } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { chime } from "@/lib/chime";
import type { Phase } from "./display";
import { useChimeOnChange } from "./focus-session";

vi.mock("@/lib/chime", () => ({ chime: vi.fn() }));

beforeEach(() => vi.mocked(chime).mockClear());

function play(...phases: Phase[]): void {
  const { rerender } = renderHook(({ phase }) => useChimeOnChange(phase), {
    initialProps: { phase: phases[0] as Phase },
  });
  for (const phase of phases.slice(1)) {
    rerender({ phase });
  }
}

it("chimes when the ring runs out, and not again after an interruption past it", () => {
  play("focus", "overtime", "interrupted", "overtime");
  expect(chime).toHaveBeenCalledTimes(1);
});

it("still chimes when a ring that was resumed runs out later", () => {
  play("focus", "interrupted", "focus", "overtime");
  expect(chime).toHaveBeenCalledTimes(1);
});
