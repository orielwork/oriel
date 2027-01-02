import { useRef } from "react";
import type { Location } from "react-router";
import { ErrorBoundary } from "@/components/error-boundary";
import { GroupLabel, NavRow } from "@/components/sidebar";
import { Dialog, DialogCloseButton, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { screenView, settingsScreen, viewPath } from "@/routes/screens";
import { SettingsRoute } from "@/routes/settings";
import { AtLocation } from "./screen-location";

// The workspace menu takes its own items and their focus away as it closes, and an address opened
// directly had no focus to begin with. Either way the way back is the button Settings is under.
function focusOrigin(): HTMLElement | null {
  const focused = document.activeElement;
  return focused instanceof HTMLElement &&
    focused !== document.body &&
    focused.closest("[role=menu]") === null
    ? focused
    : null;
}

/** Settings over the screen it was opened from, where the window is wide enough to show both. */
export function SettingsDialog({
  open,
  location,
  onClose,
}: {
  open: boolean;
  /** The last settings address, so the section on show stays put while the card closes. */
  location: Location;
  onClose: () => void;
}) {
  const nav = useRef<HTMLElement>(null);
  const openedFrom = useRef<HTMLElement | null>(null);
  const wasOpen = useRef(false);
  if (open && !wasOpen.current) {
    openedFrom.current = focusOrigin();
  }
  wasOpen.current = open;
  const active = screenView(settingsScreen, new URLSearchParams(location.search).get("view"));

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <DialogContent
        aria-describedby={undefined}
        className="h-[min(41rem,calc(100dvh-4rem))] max-w-[67.5rem] flex-row gap-0 overflow-hidden p-0"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          nav.current?.querySelector<HTMLElement>("[aria-current]")?.focus();
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          // A collapsed sidebar is inert, and nothing inside it can take focus.
          [
            openedFrom.current,
            document.querySelector<HTMLElement>("[data-workspace-menu]"),
            document.querySelector<HTMLElement>("[data-open-sidebar]"),
          ]
            .find((origin) => origin?.isConnected && origin.closest("[inert]") === null)
            ?.focus();
        }}
        // The screen behind listens for Escape on the window, to close the record it has open.
        onEscapeKeyDown={(event) => event.stopPropagation()}
      >
        <AtLocation location={location}>
          <nav
            ref={nav}
            aria-label="Settings"
            className="flex w-60 shrink-0 flex-col gap-0.5 overflow-y-auto border-r p-2"
          >
            <DialogTitle className="sr-only">{settingsScreen.label}</DialogTitle>
            <GroupLabel className="pt-1.5">Preferences</GroupLabel>
            {(settingsScreen.views ?? []).map((view) => (
              <NavRow
                key={view.value}
                to={viewPath(settingsScreen, view)}
                label={view.label}
                icon={view.icon ?? settingsScreen.icon}
                active={view.value === active?.value}
                replace
              />
            ))}
          </nav>
          <div className="relative flex min-w-0 flex-1 flex-col">
            <div className="absolute top-3 right-3 z-10">
              <DialogCloseButton />
            </div>
            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
              <ErrorBoundary variant="workspace">
                <SettingsRoute />
              </ErrorBoundary>
            </div>
          </div>
        </AtLocation>
      </DialogContent>
    </Dialog>
  );
}
