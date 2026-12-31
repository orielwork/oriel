import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Calendar } from "@/components/ui/calendar";

describe("the calendar", () => {
  it("anchors the month arrows to the container they are rendered in", () => {
    render(<Calendar mode="single" defaultMonth={new Date(2026, 11, 19)} />);

    // react-day-picker renders the nav as a child of `months`, not of `month`. The arrows are
    // overlaid on the caption's row, so the `relative` has to sit on the element they are
    // actually inside: one level too deep and they anchor to whatever positioned ancestor is
    // next up, which put them outside the calendar and on top of the control above it.
    const nav = screen.getByRole("navigation");
    expect(nav).toHaveClass("absolute");
    expect(nav.parentElement).toHaveClass("relative");
  });

  it("marks today without taking the fill a chosen day needs", () => {
    render(
      <Calendar mode="single" today={new Date(2026, 11, 19)} selected={new Date(2026, 11, 19)} />,
    );

    const day = screen.getByRole("button", { name: /December 19th, 2026/ }).parentElement;
    expect(day).toHaveClass("[&>button]:ring-1");
    expect(day).toHaveClass("[&>button]:bg-primary");
  });
});
