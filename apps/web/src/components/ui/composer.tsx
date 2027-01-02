import { Maximize2, Minimize2, X } from "lucide-react";
import {
  type ComponentProps,
  createContext,
  type FormEvent,
  type ReactNode,
  useContext,
  useEffect,
  useState,
} from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { MarkdownEditor, type MarkdownEditorInstance } from "@/components/ui/markdown-editor";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

interface ComposerSurface {
  expanded: boolean;
  setExpanded: (expanded: boolean) => void;
  busy: boolean;
  portalTarget: HTMLElement | null;
}

const ComposerContext = createContext<ComposerSurface | null>(null);

function useSurface(): ComposerSurface {
  const surface = useContext(ComposerContext);
  if (surface === null) {
    throw new Error("A composer part has to sit inside a Composer.");
  }
  return surface;
}

// Unexpanded, the height follows what has been written, between a floor and a cap. Expanding takes
// the whole screen on a phone, and on a desktop widens the card and pins its height so the gap
// under it matches the 4rem above it.
//
// Every state is a floor and a cap, never a `height`, because the box has to stay content-sized
// and no browser transitions to or from `auto`. Both bounds are lengths in both states, so the
// growth animates in each direction while the content still decides where between them the box
// sits. Each state also names its own phone treatment rather than overriding a shared one, since
// two utilities under the same variant are ordered by Tailwind, not by the order written here.
const SURFACE =
  "left-0 right-0 top-auto bottom-0 mx-auto flex h-auto w-full max-w-none translate-none flex-col overflow-hidden p-4 transition-[min-height,max-height,max-width,border-radius] duration-200 ease-out sm:top-16 sm:bottom-auto sm:rounded-2xl";

const EXPANDED =
  "max-sm:max-h-dvh max-sm:min-h-dvh max-sm:rounded-none max-sm:border-0 sm:max-h-[calc(100dvh-8rem)] sm:min-h-[calc(100dvh-8rem)] sm:max-w-[min(56rem,calc(100vw-4rem))]";

const COLLAPSED =
  "max-sm:max-h-[80dvh] max-sm:min-h-[50dvh] max-sm:rounded-t-2xl max-sm:rounded-b-none max-sm:border-x-0 max-sm:border-b-0 sm:max-w-[min(42rem,calc(100vw-4rem))]";

// A composer that only holds an editor can sit lower than one that also carries a field row and a
// row of controls, which would otherwise squeeze the editor below the height it needs to read as
// somewhere to write.
const FLOORS: Record<"note" | "form", string> = {
  note: "sm:max-h-80 sm:min-h-52",
  form: "sm:max-h-[28rem] sm:min-h-60",
};

export function Composer({
  open,
  onOpenChange,
  label,
  hint,
  busy = false,
  variant = "note",
  onOpened,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  label: string;
  hint: string;
  busy?: boolean;
  variant?: "note" | "form";
  /** Takes the focus, where the first field is not the one to start in. */
  onOpened?: () => void;
  children: ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  const [portalTarget, setPortalTarget] = useState<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) {
      setExpanded(false);
    }
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn(SURFACE, expanded ? EXPANDED : cn(COLLAPSED, FLOORS[variant]))}
        onOpenAutoFocus={(event) => {
          if (onOpened !== undefined) {
            event.preventDefault();
            onOpened();
          }
        }}
      >
        <DialogTitle className="sr-only">{label}</DialogTitle>
        <DialogDescription className="sr-only">{hint}</DialogDescription>
        <ComposerContext.Provider value={{ expanded, setExpanded, busy, portalTarget }}>
          {children}
        </ComposerContext.Provider>
        <div ref={setPortalTarget} className="fixed top-0 left-0 z-50 size-0" />
      </DialogContent>
    </Dialog>
  );
}

export function ComposerForm({
  onSubmit,
  children,
}: {
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  children: ReactNode;
}) {
  return (
    <form
      className="flex min-h-0 min-w-0 flex-1 flex-col gap-2"
      onSubmit={onSubmit}
      onKeyDown={(event) => {
        if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
          event.preventDefault();
          event.currentTarget.requestSubmit();
        }
      }}
    >
      {children}
    </form>
  );
}

export function ComposerHeader({
  actions,
  children,
}: {
  actions?: ReactNode;
  children?: ReactNode;
}) {
  const { expanded, setExpanded, busy } = useSurface();

  return (
    <div className="flex shrink-0 items-center gap-2">
      {children}
      {/* Pushed to the trailing edge in its own right, so a composer with no title line still
          puts its expand and close where every other one does. */}
      <div className="ml-auto flex shrink-0 items-center gap-1">
        {actions}
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={expanded ? "Collapse" : "Expand"}
              disabled={busy}
              onClick={() => setExpanded(!expanded)}
            >
              {expanded ? (
                <Minimize2 className="text-muted-foreground" />
              ) : (
                <Maximize2 className="text-muted-foreground" />
              )}
            </Button>
          </TooltipTrigger>
          <TooltipContent>{expanded ? "Collapse" : "Expand"}</TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger asChild>
            <DialogClose asChild>
              <Button type="button" variant="ghost" size="icon-sm" aria-label="Close">
                <X className="text-muted-foreground" />
              </Button>
            </DialogClose>
          </TooltipTrigger>
          <TooltipContent>Close</TooltipContent>
        </Tooltip>
      </div>
    </div>
  );
}

export function ComposerTitle({
  id,
  label,
  ...props
}: ComponentProps<typeof Input> & { id: string; label: string }) {
  const { busy } = useSurface();

  return (
    <>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <Input
        id={id}
        disabled={busy}
        className="h-8 border-transparent bg-transparent px-0 text-base font-medium placeholder:font-normal focus-visible:border-transparent focus-visible:ring-0 focus-visible:outline-none md:text-base"
        {...props}
      />
    </>
  );
}

export function ComposerEditor({
  editor,
  onChange,
}: {
  editor: MarkdownEditorInstance;
  onChange: (markdown: string) => void;
}) {
  const { expanded, busy, portalTarget } = useSurface();

  return (
    <div className="composer-editor min-w-0" data-expanded={expanded}>
      <MarkdownEditor
        editor={editor}
        editable={!busy}
        portalTarget={portalTarget}
        onChange={onChange}
      />
    </div>
  );
}

// A field that belongs with the writing rather than with the controls: it reads as a line of the
// composer, not as a box bolted under one, which is what a bordered input beside an editor looks
// like.
export function ComposerField({
  id,
  label,
  icon,
  ...props
}: ComponentProps<typeof Input> & {
  id: string;
  label: string;
  icon: ReactNode;
}) {
  const { busy } = useSurface();

  return (
    <div className="flex shrink-0 border-t pt-2">
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <span aria-hidden className="flex size-5 shrink-0 items-center justify-center">
          {icon}
        </span>
        <label htmlFor={id} className="sr-only">
          {label}
        </label>
        <Input
          id={id}
          disabled={busy}
          className="h-7 border-transparent bg-transparent px-0 text-sm focus-visible:border-transparent focus-visible:ring-0 focus-visible:outline-none md:text-sm"
          {...props}
        />
      </div>
    </div>
  );
}

export function ComposerFooter({ children }: { children: ReactNode }) {
  return (
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 pt-2">
      {children}
    </div>
  );
}

export function ComposerControls({ children }: { children: ReactNode }) {
  return <div className="flex min-w-0 items-center gap-1">{children}</div>;
}
