import { type ReactNode, useState } from "react";
import { useSearchParams } from "react-router";
import { ViewTransition } from "@/components/layout/view-transition";
import { type Motion, useMotion } from "@/components/motion-provider";
import { type Theme, useTheme } from "@/components/theme-provider";
import { Button } from "@/components/ui/button";
import { NumberField } from "@/components/ui/number-field";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/features/auth/auth-provider";
import { useUpdateWorkspace } from "@/features/workspace/use-update-workspace";
import { useWorkspace } from "@/features/workspace/use-workspace";
import { chimeIsOn, setChime } from "@/lib/chime";
import { SESSION_DURATION_MS } from "@/lib/token";
import { cn } from "@/lib/utils";
import { screenView, settingsScreen } from "./screens";

const themes: { value: Theme; label: string }[] = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

const motions: { value: Motion; label: string }[] = [
  { value: "system", label: "System" },
  { value: "full", label: "Full" },
  { value: "reduced", label: "Reduced" },
];

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    // The heading and the sentence under it are one thing and sit tight; what the section is for
    // doing stands clear of them.
    <section className="flex flex-col gap-6">
      <div className="flex flex-col gap-1.5">
        <h2 className="font-heading text-base font-medium">{title}</h2>
        <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">{description}</p>
      </div>
      {children}
    </section>
  );
}

function Field({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-6 border-b py-2.5 last:border-b-0">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="min-w-0 truncate text-right text-sm">{value}</dd>
    </div>
  );
}

function General() {
  const { logout } = useAuth();
  const days = Math.round(SESSION_DURATION_MS / 86_400_000);

  return (
    <Section
      title="General"
      description={`Oriel signs in with the server's API token. This browser keeps it for ${days} days.`}
    >
      <div>
        <Button variant="destructive" onClick={logout}>
          Log out of this browser
        </Button>
      </div>
    </Section>
  );
}

function Segmented<Value extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: Value;
  options: { value: Value; label: string }[];
  onChange: (value: Value) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="text-sm font-medium">{label}</legend>
      <div className="flex w-fit items-center gap-0.5 rounded-lg bg-muted/60 p-0.5">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={value === option.value}
            onClick={() => onChange(option.value)}
            className={cn(
              "rounded-md px-3 py-1 text-xs font-medium transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
              value === option.value
                ? "bg-background text-foreground shadow-sm dark:bg-foreground/10"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {option.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function Appearance() {
  const { theme, setTheme } = useTheme();
  const { motion, setMotion } = useMotion();

  return (
    <Section title="Appearance" description="Applies to this browser only.">
      <div className="flex flex-col gap-6">
        <Segmented label="Theme" value={theme} options={themes} onChange={setTheme} />
        <div className="flex flex-col gap-2">
          <Segmented label="Motion" value={motion} options={motions} onChange={setMotion} />
          <p className="max-w-prose text-[13px] leading-snug text-muted-foreground">
            On System, Oriel follows the reduced motion setting of your device. Reduced turns off
            the sidebar, drawer and screen animations here whatever the device says.
          </p>
        </div>
      </div>
    </Section>
  );
}

function days(value: number): string {
  return value === 1 ? "1 day" : `${value} days`;
}

// One row shape for everything a setting can be: a label and its sentence on the left, the control
// on the right, centred against each other whatever height either of them turns out to be.
function Row({
  label,
  description,
  htmlFor,
  children,
}: {
  label: string;
  description: string;
  htmlFor?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-6 border-b py-3 last:border-b-0">
      <div className="flex min-w-0 flex-col gap-1">
        {htmlFor === undefined ? (
          <span className="text-sm font-medium">{label}</span>
        ) : (
          <label htmlFor={htmlFor} className="text-sm font-medium">
            {label}
          </label>
        )}
        <p className="text-[13px] leading-snug text-muted-foreground">{description}</p>
      </div>
      <div className="flex shrink-0 items-center">{children}</div>
    </div>
  );
}

function MinutesSetting({
  id,
  label,
  description,
  value,
  busy,
  onCommit,
}: {
  id: string;
  label: string;
  description: string;
  value: number;
  busy: boolean;
  onCommit: (minutes: number) => void;
}) {
  return (
    <Row label={label} description={description} htmlFor={id}>
      <NumberField
        id={id}
        label={label}
        value={value}
        min={1}
        max={1440}
        step={5}
        unit="min"
        disabled={busy}
        onCommit={onCommit}
      />
    </Row>
  );
}

function FocusSettings() {
  const workspace = useWorkspace();
  const update = useUpdateWorkspace();
  const [chimeOn, setChimeOn] = useState(chimeIsOn);

  if (!workspace.data) {
    return (
      <Section title="Focus" description="Loading the focus settings.">
        <div aria-hidden className="h-24 animate-pulse rounded-lg bg-muted" />
      </Section>
    );
  }

  const data = workspace.data;

  return (
    <Section
      title="Focus"
      description="The ring suggests a break and never takes one, and a session that stops being answered stops counting. None of these lengths came from research, so all of them move."
    >
      <div className="rounded-lg border px-3">
        <MinutesSetting
          id="focus-minutes"
          label="The ring"
          description="How long a new session's ring takes to drain. Past it, the ring counts up."
          value={data.focus_minutes}
          busy={update.isPending}
          onCommit={(focus_minutes) => update.mutate({ focus_minutes })}
        />
        <MinutesSetting
          id="focus-check-in-minutes"
          label="Check in after"
          description="How long focus counts for without an answer, before the session asks."
          value={data.focus_check_in_minutes}
          busy={update.isPending}
          onCommit={(focus_check_in_minutes) => update.mutate({ focus_check_in_minutes })}
        />
        <MinutesSetting
          id="check-in-grace-minutes"
          label="Answer counts for"
          description="How long after that question an answer still credits the gap as work."
          value={data.check_in_grace_minutes}
          busy={update.isPending}
          onCommit={(check_in_grace_minutes) => update.mutate({ check_in_grace_minutes })}
        />
        <MinutesSetting
          id="abandon-after-minutes"
          label="End a forgotten break after"
          description="A break or interruption this long ends the session, back at the moment it began."
          value={data.abandon_after_minutes}
          busy={update.isPending}
          onCommit={(abandon_after_minutes) => update.mutate({ abandon_after_minutes })}
        />
        <Row
          label="Chime"
          description="A soft sound when the ring runs out and when a break is up. This browser only."
        >
          <Switch
            aria-label="Chime"
            checked={chimeOn}
            onCheckedChange={(next) => {
              setChime(next);
              setChimeOn(next);
            }}
          />
        </Row>
      </div>
    </Section>
  );
}

function WorkspaceSettings() {
  const workspace = useWorkspace();

  if (!workspace.data) {
    return (
      <Section title="Workspace" description="Loading the workspace.">
        <div aria-hidden className="h-24 animate-pulse rounded-lg bg-muted" />
      </Section>
    );
  }

  const data = workspace.data;

  return (
    <Section
      title="Workspace"
      description="Editing these arrives with the rest of the Settings screen."
    >
      <dl className="rounded-lg border px-3">
        <Field label="Name" value={data.name} />
        <Field label="Time zone" value={data.time_zone} />
        <Field label="Day starts at" value={`${String(data.day_start_hour).padStart(2, "0")}:00`} />
        <Field label="Inbox ages out after" value={days(data.older_after_days)} />
        <Field
          label="Trash empties after"
          value={data.purge_after_days === null ? "Never" : days(data.purge_after_days)}
        />
        <Field label="Captured payloads kept for" value={days(data.payload_retention_days)} />
        <Field
          label="Last purge"
          value={
            data.last_purged_at === null
              ? "Never"
              : new Date(data.last_purged_at).toLocaleString(undefined, {
                  timeStyle: "short",
                  dateStyle: "medium",
                })
          }
        />
      </dl>
    </Section>
  );
}

function Activity() {
  return (
    <Section
      title="Activity"
      description="Every capture, plan, session and close is logged here, and the daily stats are counted from it. Erasing the log keeps your tasks and clears the history behind the numbers."
    >
      <p className="text-sm text-muted-foreground">
        The erase action arrives with the rest of the Settings screen, behind a confirmation.
      </p>
    </Section>
  );
}

const sections: Record<string, () => ReactNode> = {
  general: General,
  appearance: Appearance,
  focus: FocusSettings,
  workspace: WorkspaceSettings,
  activity: Activity,
};

export function SettingsRoute() {
  const [searchParams] = useSearchParams();
  const view = screenView(settingsScreen, searchParams.get("view"));
  const Active = view ? sections[view.value] : undefined;

  // Left, not centred: a settings section is read as a column of rows, and a column floating in
  // the middle of a wide window reads as a card that has lost its edges.
  return (
    <ViewTransition id={view?.value ?? "none"} className="w-full max-w-2xl p-4 sm:p-6">
      {Active ? <Active /> : null}
    </ViewTransition>
  );
}
