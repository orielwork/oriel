import { ChevronRight } from "lucide-react";
import { Fragment, type ReactNode } from "react";
import { Link } from "react-router";
import { PANE } from "@/components/layout/split-view";
import { VIEW_ENTER } from "@/components/layout/view-transition";
import { cn } from "@/lib/utils";

// The detail half of a split screen: its own header, and a body that scrolls under it.
export function DetailPane({
  label = "Details",
  actions,
  children,
}: {
  label?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="flex h-11 shrink-0 items-center gap-2 border-b px-2">
        <h2 className="min-w-0 shrink truncate px-1 text-[0.8125rem] font-medium text-foreground">
          {label}
        </h2>
        {actions === undefined ? null : <div className="ml-auto shrink-0">{actions}</div>}
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">{children}</div>
    </div>
  );
}

export function DetailPanePlaceholder({ children }: { children: string }) {
  return (
    <div
      className={cn(
        "flex flex-1 items-center justify-center p-6 text-center text-sm text-muted-foreground",
        VIEW_ENTER,
      )}
    >
      <p>{children}</p>
    </div>
  );
}

// Too narrow to split, so the detail is the whole screen and the list it came from is a step
// back up rather than a pane beside it.
export interface Crumb {
  to: string;
  label: string;
}

export function DetailPage({
  toggle,
  trail,
  crumb = "Details",
  actions,
  children,
}: {
  toggle: ReactNode;
  /**
   * The screens above this page, nearest last. Usually one, the list the record came from; a
   * screen that itself hangs off another names both, so the way back is the way you came rather
   * than whichever view the parent happens to open on.
   */
  trail: Crumb[];
  /** What the page is, where the pair collapses into one: the details of a record by default. */
  crumb?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-label={crumb} className={cn(PANE, "flex-1")}>
      <div className="flex h-11 shrink-0 items-center gap-2 px-2">
        {toggle}
        <nav
          aria-label="Breadcrumb"
          className="flex min-w-0 shrink items-center gap-0.5 text-[0.8125rem]"
        >
          {trail.map((step) => (
            <Fragment key={step.to}>
              <Link
                to={step.to}
                className="truncate rounded-md px-1 py-0.5 font-medium text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
              >
                {step.label}
              </Link>
              <ChevronRight className="size-3.5 shrink-0 text-muted-foreground/60" aria-hidden />
            </Fragment>
          ))}
          <span className="min-w-0 truncate px-1 font-medium text-foreground">{crumb}</span>
        </nav>
        {actions === undefined ? null : <div className="ml-auto shrink-0">{actions}</div>}
      </div>
      <main className="flex min-h-0 flex-1 flex-col overflow-y-auto">{children}</main>
    </section>
  );
}
