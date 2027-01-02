import { type ReactNode, useState } from "react";
import { useSearchParams } from "react-router";
import { ViewTransition } from "@/components/layout/view-transition";
import { type Motion, useMotion } from "@/components/motion-provider";
import { type Theme, useTheme } from "@/components/theme-provider";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { NumberField } from "@/components/ui/number-field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useEraseActivity } from "@/features/activity/use-erase-activity";
import { useAuth } from "@/features/auth/auth-provider";
import { useUpdateWorkspace } from "@/features/workspace/use-update-workspace";
import { useWorkspace } from "@/features/workspace/use-workspace";
import { chimeIsOn, setChime } from "@/lib/chime";
import { type FontSize, setPreferences, usePreferences } from "@/lib/preferences";
import { SESSION_DURATION_MS } from "@/lib/token";
import { cn } from "@/lib/utils";
import {
  canHide,
  homePath,
  homeTargets,
  isShown,
  type NavTarget,
  navScreens,
  navViews,
  screenView,
  settingsScreen,
  targetLabel,
  targetPath,
} from "./screens";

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

const fontSizes: { value: FontSize; label: string }[] = [
  { value: "small", label: "Small" },
  { value: "default", label: "Default" },
  { value: "large", label: "Large" },
  { value: "larger", label: "Larger" },
];

const homes = homeTargets.map((target) => ({
  value: targetPath(target),
  label: targetLabel(target),
}));

const sidebarGroups: { label: string; targets: NavTarget[] }[] = [
  { label: "Screens", targets: navScreens.map((screen) => ({ screen })) },
  { label: "Views", targets: navViews },
];

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children?: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-col gap-1.5 px-4">
        <h2 className="font-heading text-xl font-medium">{title}</h2>
        {description === undefined ? null : (
          <p className="text-sm leading-relaxed text-muted-foreground">{description}</p>
        )}
      </div>
      {children}
    </section>
  );
}

function Group({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-xl border bg-muted/40 px-4 dark:bg-foreground/[0.03]">{children}</div>
  );
}

function General() {
  const { logout } = useAuth();
  const preferences = usePreferences();
  const days = Math.round(SESSION_DURATION_MS / 86_400_000);

  return (
    <Section title="General">
      <Group>
        <Row
          label="Default home view"
          description="What opens first in this browser."
          htmlFor="home-view"
        >
          <Choice
            id="home-view"
            value={homePath(preferences.home)}
            options={homes}
            onCommit={(home) => setPreferences({ home })}
          />
        </Row>
        <Row
          label="This browser"
          description={`Signed in with the server's API token, which is kept here for ${days} days.`}
        >
          <Button variant="destructive" size="sm" onClick={logout}>
            Log out
          </Button>
        </Row>
      </Group>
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
    <fieldset>
      <legend className="sr-only">{label}</legend>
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

function SidebarRows({ hiddenRows }: { hiddenRows: string[] }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm">
          Customise sidebar
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {sidebarGroups.map((group) => (
          <DropdownMenuGroup key={group.label}>
            <DropdownMenuLabel className="px-2 py-1.5">{group.label}</DropdownMenuLabel>
            {group.targets.map((target) => {
              const path = targetPath(target);
              return (
                <DropdownMenuCheckboxItem
                  key={path}
                  className="rounded-lg py-1.5 pl-2 text-[0.8125rem]"
                  checked={isShown(target, hiddenRows)}
                  disabled={!canHide(target)}
                  onSelect={(event) => event.preventDefault()}
                  onCheckedChange={(shown) =>
                    setPreferences({
                      hiddenRows: shown
                        ? hiddenRows.filter((hidden) => hidden !== path)
                        : [...hiddenRows, path],
                    })
                  }
                >
                  {targetLabel(target)}
                </DropdownMenuCheckboxItem>
              );
            })}
          </DropdownMenuGroup>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Appearance() {
  const { theme, setTheme } = useTheme();
  const { motion, setMotion } = useMotion();
  const preferences = usePreferences();

  return (
    <Section title="Appearance" description="Applies to this browser only.">
      <Group>
        <Row label="Theme" description="On System, Oriel matches your device.">
          <Segmented label="Theme" value={theme} options={themes} onChange={setTheme} />
        </Row>
        <Row
          label="Motion"
          description="On System, Oriel follows your device. Reduced turns animations off."
        >
          <Segmented label="Motion" value={motion} options={motions} onChange={setMotion} />
        </Row>
        <Row
          label="Font size"
          description="Scales the text and the space around it."
          htmlFor="font-size"
        >
          <Choice
            id="font-size"
            value={preferences.fontSize}
            options={fontSizes}
            onCommit={(fontSize) => setPreferences({ fontSize })}
          />
        </Row>
        <Row
          label="Sidebar"
          description="Choose which rows it shows. Their shortcuts keep working."
        >
          <SidebarRows hiddenRows={preferences.hiddenRows} />
        </Row>
        <Row label="Use pointer cursors" description="Show a hand over anything you can press.">
          <Switch
            aria-label="Use pointer cursors"
            checked={preferences.pointerCursor}
            onCheckedChange={(pointerCursor) => setPreferences({ pointerCursor })}
          />
        </Row>
        <Row
          label="Underline links"
          description="Links in captures and descriptions. Off, they are coloured instead."
        >
          <Switch
            aria-label="Underline links"
            checked={preferences.underlineLinks}
            onCheckedChange={(underlineLinks) => setPreferences({ underlineLinks })}
          />
        </Row>
      </Group>
    </Section>
  );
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
    <div className="flex items-center justify-between gap-6 border-b py-3.5 last:border-b-0">
      <div className="flex min-w-0 flex-col gap-1">
        {htmlFor === undefined ? (
          <span className="text-sm font-medium">{label}</span>
        ) : (
          <label htmlFor={htmlFor} className="text-sm font-medium">
            {label}
          </label>
        )}
        <p className="text-[0.8125rem] leading-snug text-muted-foreground">{description}</p>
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
      description="The ring suggests a break and never takes one. None of these lengths came from research, so change any that do not suit you."
    >
      <Group>
        <MinutesSetting
          id="focus-minutes"
          label="The ring"
          description="How long a new session's ring takes to drain. Past it, the ring counts up."
          value={data.focus_minutes}
          busy={update.isPending}
          onCommit={(focus_minutes) => update.mutate({ focus_minutes })}
        />
        <MinutesSetting
          id="break-minutes"
          label="Break length"
          description="How long a break is before it says it is up. Nothing ends by itself."
          value={data.break_minutes}
          busy={update.isPending}
          onCommit={(break_minutes) => update.mutate({ break_minutes })}
        />
        <Row
          label="Longer breaks after longer focus"
          description="Adds 3 minutes past 25 minutes of focus, and 5 past 50."
        >
          <Switch
            aria-label="Longer breaks after longer focus"
            checked={data.longer_breaks}
            disabled={update.isPending}
            onCheckedChange={(longer_breaks) => update.mutate({ longer_breaks })}
          />
        </Row>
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
          description="A break or interruption this long ends the session, back at the moment it began. A break always gets twice its length."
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
      </Group>
    </Section>
  );
}

function NameSetting({
  value,
  busy,
  onCommit,
}: {
  value: string;
  busy: boolean;
  onCommit: (name: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  const [editing, setEditing] = useState(false);

  if (!editing && draft !== value) {
    setDraft(value);
  }

  return (
    <Row label="Name" description="Shown at the foot of the sidebar." htmlFor="workspace-name">
      <Input
        id="workspace-name"
        className="w-40 sm:w-56"
        maxLength={100}
        disabled={busy}
        value={draft}
        onFocus={() => setEditing(true)}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => {
          setEditing(false);
          const name = draft.trim();
          if (name !== "" && name !== value) {
            onCommit(name);
          }
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.currentTarget.blur();
          }
        }}
      />
    </Row>
  );
}

function Choice<Value extends string>({
  id,
  value,
  busy = false,
  options,
  onCommit,
}: {
  id: string;
  value: Value;
  busy?: boolean;
  options: { value: Value; label: string }[];
  onCommit: (value: Value) => void;
}) {
  return (
    <Select value={value} disabled={busy} onValueChange={(next) => onCommit(next as Value)}>
      <SelectTrigger id={id} className="max-w-40 sm:max-w-56">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function DaysSetting({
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
  onCommit: (days: number) => void;
}) {
  return (
    <Row label={label} description={description} htmlFor={id}>
      <NumberField
        id={id}
        label={label}
        value={value}
        min={1}
        // The API has no ceiling, so a longer time set through it must still step down by one.
        max={Math.max(3650, value)}
        unit="days"
        disabled={busy}
        onCommit={onCommit}
      />
    </Row>
  );
}

const dayStarts = Array.from({ length: 24 }, (_, hour) => ({
  value: String(hour),
  label: `${String(hour).padStart(2, "0")}:00`,
}));

// The browser's list leaves out names it treats as older spellings, UTC among them, and the one in
// use has to be there or the control would show a zone the workspace is not in.
function zoneOptions(current: string, device: string) {
  return [...new Set([device, current, "UTC", ...Intl.supportedValuesOf("timeZone")])]
    .sort()
    .map((zone) => ({ value: zone, label: zone.replaceAll("_", " ") }));
}

const TRASH_DAYS = 30;

function WorkspaceSettings() {
  const workspace = useWorkspace();
  const update = useUpdateWorkspace();
  const [askingTrash, setAskingTrash] = useState(false);

  if (!workspace.data) {
    return (
      <Section title="Workspace" description="Loading the workspace.">
        <div aria-hidden className="h-24 animate-pulse rounded-lg bg-muted" />
      </Section>
    );
  }

  const data = workspace.data;
  const device = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const busy = update.isPending;
  const lastPurged =
    data.last_purged_at === null
      ? ""
      : ` Last removed something on ${new Date(data.last_purged_at).toLocaleDateString(undefined, { dateStyle: "medium" })}.`;

  return (
    <Section
      title="Workspace"
      description="These belong to the workspace, so they apply on every device."
    >
      <Group>
        <NameSetting value={data.name} busy={busy} onCommit={(name) => update.mutate({ name })} />
        <Row
          label="Time zone"
          description={
            device === data.time_zone
              ? "Decides when your day begins and ends. It matches this device."
              : `Decides when your day begins and ends. This device is in ${device.replaceAll("_", " ")}.`
          }
          htmlFor="time-zone"
        >
          <Choice
            id="time-zone"
            value={data.time_zone}
            busy={busy}
            options={zoneOptions(data.time_zone, device)}
            onCommit={(time_zone) => update.mutate({ time_zone })}
          />
        </Row>
        <Row
          label="Day starts at"
          description="Work past midnight still counts for the day before, until this hour."
          htmlFor="day-start"
        >
          <Choice
            id="day-start"
            value={String(data.day_start_hour)}
            busy={busy}
            options={dayStarts}
            onCommit={(hour) => update.mutate({ day_start_hour: Number(hour) })}
          />
        </Row>
        <DaysSetting
          id="older-after"
          label="Inbox ages out after"
          description="Captures you have not dealt with by then move to Older, where they stay."
          value={data.older_after_days}
          busy={busy}
          onCommit={(older_after_days) => update.mutate({ older_after_days })}
        />
        <DaysSetting
          id="payload-retention"
          label="Keep original payloads for"
          description="The raw data a capture arrived with, counted from when you deal with it or it moves to Older. The capture itself stays. A longer time applies only to new captures."
          value={data.payload_retention_days}
          busy={busy}
          onCommit={(payload_retention_days) => update.mutate({ payload_retention_days })}
        />
        <Row
          label="Empty the trash by itself"
          description={
            data.purge_after_days === null
              ? `Off. What you delete stays in the trash until you empty it.${lastPurged}`
              : `On. What has been in the trash too long is deleted permanently.${lastPurged}`
          }
        >
          <Switch
            aria-label="Empty the trash by itself"
            checked={data.purge_after_days !== null}
            disabled={busy}
            onCheckedChange={(on) =>
              on ? setAskingTrash(true) : update.mutate({ purge_after_days: null })
            }
          />
        </Row>
        {data.purge_after_days === null ? null : (
          <DaysSetting
            id="purge-after"
            label="Delete permanently after"
            description="Counted from when it was deleted. This cannot be undone."
            value={data.purge_after_days}
            busy={busy}
            onCommit={(purge_after_days) => update.mutate({ purge_after_days })}
          />
        )}
      </Group>
      <ConfirmDialog
        open={askingTrash}
        onOpenChange={setAskingTrash}
        title="Empty the trash by itself?"
        confirmLabel="Turn on"
        onConfirm={() => update.mutate({ purge_after_days: TRASH_DAYS })}
      >
        Anything that has been in the trash for more than {TRASH_DAYS} days is deleted permanently,
        including what is there now. You can change the number of days afterwards.
      </ConfirmDialog>
    </Section>
  );
}

function Activity() {
  const erase = useEraseActivity();
  const [asking, setAsking] = useState(false);

  return (
    <Section title="Activity">
      <Group>
        <Row
          label="Activity log"
          description="Every capture, plan, session and close is logged, and the daily stats are counted from it. Erasing it keeps your tasks and clears the history behind the numbers."
        >
          <Button
            variant="destructive"
            size="sm"
            disabled={erase.isPending}
            onClick={() => setAsking(true)}
          >
            Erase log
          </Button>
        </Row>
      </Group>
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title="Erase the activity log?"
        confirmLabel="Erase"
        onConfirm={() => erase.mutate()}
      >
        The log and every daily stat are deleted permanently. Your captures, tasks and sessions
        stay.
      </ConfirmDialog>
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

  return (
    <ViewTransition
      id={view?.value ?? "none"}
      className="mx-auto w-full max-w-2xl px-4 py-6 sm:px-10 sm:py-8"
    >
      {Active ? <Active /> : null}
    </ViewTransition>
  );
}
