import { Minus, Plus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * A number with a step either side of it, as one control rather than a bare box: the common edit
 * to a setting like this is one step up or down, and a spin button a browser draws at 11px is not
 * a control anyone aims at.
 *
 * Typing is saved on the way out of the field and never emptied, the rule the task title follows:
 * a number being retyped is briefly nothing, and nothing is not a setting.
 */
export function NumberField({
  id,
  label,
  value,
  min,
  max,
  step = 1,
  unit,
  disabled = false,
  onCommit,
}: {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  disabled?: boolean;
  onCommit: (value: number) => void;
}) {
  const [draft, setDraft] = useState(String(value));
  const [editing, setEditing] = useState(false);

  if (!editing && draft !== String(value)) {
    setDraft(String(value));
  }

  function save(next: number) {
    const held = Math.min(max, Math.max(min, next));
    setDraft(String(held));
    if (held !== value) {
      onCommit(held);
    }
  }

  function commit() {
    setEditing(false);
    const next = Number(draft);
    if (!Number.isInteger(next) || next < min || next > max) {
      setDraft(String(value));
      return;
    }
    if (next !== value) {
      onCommit(next);
    }
  }

  return (
    <div
      className={cn(
        "flex h-9 items-center rounded-lg border border-input bg-input/30 transition-colors focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50",
        disabled && "pointer-events-none opacity-50",
      )}
    >
      <Step
        label={`Decrease ${label}`}
        disabled={disabled || value <= min}
        onClick={() => save(value - step)}
      >
        <Minus />
      </Step>
      {/* The box inside the group draws nothing of its own: the group is already the control, and
          a second border inside it reads as a field bolted into a frame. */}
      {/* A number input for the keyboard it brings up and the role it already carries, with the
          spinner a browser draws at eleven pixels turned off: the steps either side are the
          control, and nobody aims at the native one. */}
      <input
        id={id}
        type="number"
        min={min}
        max={max}
        step={step}
        inputMode="numeric"
        aria-label={label}
        disabled={disabled}
        value={draft}
        className="h-full w-10 min-w-0 border-0 bg-transparent text-center text-sm tabular-nums outline-none disabled:cursor-not-allowed [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        onFocus={() => setEditing(true)}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.currentTarget.blur();
          }
        }}
      />
      {unit === undefined ? null : (
        <span aria-hidden className="pr-1 text-[0.8125rem] text-muted-foreground">
          {unit}
        </span>
      )}
      <Step
        label={`Increase ${label}`}
        disabled={disabled || value >= max}
        onClick={() => save(value + step)}
      >
        <Plus />
      </Step>
    </div>
  );
}

function Step({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      aria-label={label}
      disabled={disabled}
      className="size-8 shrink-0 rounded-md [&_svg:not([class*='size-'])]:size-3.5"
      onClick={onClick}
    >
      {children}
    </Button>
  );
}
