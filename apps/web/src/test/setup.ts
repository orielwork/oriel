import "@testing-library/jest-dom/vitest";
import { cleanup, configure } from "@testing-library/react";
import { toast } from "sonner";
import { afterAll, afterEach, beforeAll, vi } from "vitest";
import { forgetToken } from "@/lib/token";
import { server } from "./server";

const viewport = document.createElement("meta");
viewport.name = "viewport";
viewport.content = "width=device-width, initial-scale=1, interactive-widget=resizes-content";
document.head.append(viewport);

// A query that retries a failed load does not settle inside the 1s default, and waiting for that
// belongs here rather than on the one assertion that happens to need it.
configure({ asyncUtilTimeout: 5000 });

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));

// Sonner keeps its toasts in module state, so they outlive the component unless cleared.
afterEach(() => {
  cleanup();
  toast.dismiss();
  server.resetHandlers();
  forgetToken();
  localStorage.clear();
  sessionStorage.clear();
});

afterAll(() => server.close());

Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: vi.fn().mockImplementation((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
});

if (!HTMLElement.prototype.hasPointerCapture) {
  HTMLElement.prototype.hasPointerCapture = () => false;
  HTMLElement.prototype.setPointerCapture = () => {};
  HTMLElement.prototype.releasePointerCapture = () => {};
}

if (!Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = () => {};
}

if (!globalThis.ResizeObserver) {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

const emptyRect = () => new DOMRect();
const emptyRectList = () => ({
  length: 0,
  item: () => null,
  [Symbol.iterator]: function* () {},
});

if (!document.elementFromPoint) {
  document.elementFromPoint = () => null;
}

if (!document.elementsFromPoint) {
  document.elementsFromPoint = () => [];
}

if (!Range.prototype.getClientRects) {
  Range.prototype.getClientRects = emptyRectList as unknown as Range["getClientRects"];
}

if (!Range.prototype.getBoundingClientRect) {
  Range.prototype.getBoundingClientRect = emptyRect;
}

if (!Element.prototype.getClientRects) {
  Element.prototype.getClientRects = emptyRectList as unknown as Element["getClientRects"];
}

if (!Element.prototype.getBoundingClientRect) {
  Element.prototype.getBoundingClientRect = emptyRect;
}
