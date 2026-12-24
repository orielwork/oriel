import type { ReactNode } from "react";
import { useSearchParams } from "react-router";
import { type Motion, useMotion } from "@/components/motion-provider";
import { type Theme, useTheme } from "@/components/theme-provider";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/auth-provider";
import { useWorkspace } from "@/features/workspace/use-workspace";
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
    <section className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 className="font-heading text-base font-medium">{title}</h2>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      {children}
    </section>
  );
}

function Field({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b py-2 last:border-b-0">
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
      <Segmented label="Theme" value={theme} options={themes} onChange={setTheme} />
      <Segmented label="Motion" value={motion} options={motions} onChange={setMotion} />
      <p className="text-sm text-muted-foreground">
        On System, Oriel follows the reduced motion setting of your device. Reduced turns off the
        sidebar, drawer and screen animations here whatever the device says.
      </p>
    </Section>
  );
}

function days(value: number): string {
  return value === 1 ? "1 day" : `${value} days`;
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
      description="Every capture, plan, session and triage is logged here, and the daily stats are counted from it. Erasing the log keeps your tasks and clears the history behind the numbers."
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
  workspace: WorkspaceSettings,
  activity: Activity,
};

export function SettingsRoute() {
  const [searchParams] = useSearchParams();
  const view = screenView(settingsScreen, searchParams.get("view"));
  const Active = view ? sections[view.value] : undefined;

  return <div className="mx-auto w-full max-w-2xl p-6">{Active ? <Active /> : null}</div>;
}
