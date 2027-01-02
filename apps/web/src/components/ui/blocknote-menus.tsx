import { type ComponentProps, preventFocusOnTap } from "@blocknote/react";
import { components as shadcnComponents } from "@blocknote/shadcn";
import { ChevronDown, GripVertical, LoaderCircle, Plus, SearchX } from "lucide-react";
import * as React from "react";
import { editorIcon, isDestructiveLabel, suggestionIcon } from "@/components/ui/blocknote-icons";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type SuggestionMenuRootProps = ComponentProps["SuggestionMenu"]["Root"];
type SuggestionMenuItemProps = ComponentProps["SuggestionMenu"]["Item"];
type SuggestionMenuEmptyItemProps = ComponentProps["SuggestionMenu"]["EmptyItem"];
type SuggestionMenuLoaderProps = ComponentProps["SuggestionMenu"]["Loader"];
type MenuDropdownProps = ComponentProps["Generic"]["Menu"]["Dropdown"];
type MenuItemProps = ComponentProps["Generic"]["Menu"]["Item"];
type MenuDividerProps = ComponentProps["Generic"]["Menu"]["Divider"];
type MenuLabelProps = ComponentProps["Generic"]["Menu"]["Label"];
// Base UI merges a trigger's attributes, handlers and ref into the element it renders, so a
// handle that drops them stops opening its menu and stops anchoring it.
type MenuButtonProps = ComponentProps["Generic"]["Menu"]["Button"] &
  React.HTMLAttributes<HTMLButtonElement>;
type SideMenuRootProps = ComponentProps["SideMenu"]["Root"];
type SideMenuButtonProps = ComponentProps["SideMenu"]["Button"] &
  React.HTMLAttributes<HTMLButtonElement>;
type TableHandleRootProps = ComponentProps["TableHandle"]["Root"] &
  React.HTMLAttributes<HTMLButtonElement>;
type TableHandleExtendButtonProps = ComponentProps["TableHandle"]["ExtendButton"] &
  React.HTMLAttributes<HTMLButtonElement>;

type SuggestionMenuItemData = {
  key: string;
  group?: string;
  title: string;
  [key: string]: unknown;
};

const handleClasses =
  "text-muted-foreground hover:bg-foreground/10 hover:text-foreground aria-expanded:bg-foreground/10 aria-expanded:text-foreground dark:hover:bg-foreground/15";

function suggestionGroup(key: string) {
  switch (key) {
    case "heading":
    case "heading_2":
    case "heading_3":
    case "heading_4":
    case "heading_5":
    case "heading_6":
      return "Headings";
    case "numbered_list":
    case "bullet_list":
    case "check_list":
      return "Lists";
    case "image":
    case "video":
    case "audio":
    case "file":
      return "Media";
    default:
      return "Basic blocks";
  }
}

// A pointer that has not moved must not steal the highlight from the arrow keys, and a
// keyboard selection must not jump back to whatever the pointer is resting on.
const SuggestionNavContext = React.createContext<"idle" | "keyboard" | "mouse">("idle");

export function EditorSuggestionMenu(props: SuggestionMenuRootProps) {
  const { id, className, children } = props;
  const [nav, setNav] = React.useState<"idle" | "keyboard" | "mouse">("idle");
  const rendered: React.ReactNode[] = [];
  const otherChildren: React.ReactNode[] = [];
  let lastGroup: string | null = null;

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "ArrowUp" || event.key === "ArrowDown") {
        setNav("keyboard");
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  for (const child of React.Children.toArray(children)) {
    // Any child carrying an `item` is a command row, however BlockNote chose to wrap it. The
    // group headings it renders between them are dropped: one line per command reads faster,
    // and a rule carries the same break in less height.
    const item = React.isValidElement(child)
      ? (child.props as { item?: SuggestionMenuItemData }).item
      : undefined;
    if (item) {
      const group = item.group ?? suggestionGroup(item.key);
      if (lastGroup !== null && group !== lastGroup) {
        rendered.push(
          <div key={`separator-${rendered.length}`} className="-mx-1 my-1 h-px bg-border" />,
        );
      }
      rendered.push(child);
      lastGroup = group;
      continue;
    }
    if (React.isValidElement(child) && child.type === EditorSuggestionMenuLabel) {
      continue;
    }
    otherChildren.push(child);
  }

  return (
    <SuggestionNavContext.Provider value={nav}>
      <div
        id={id}
        role="listbox"
        className={cn(
          "bn-suggestion-menu max-h-[min(23rem,calc(100dvh-2rem))] min-w-64 max-w-[min(20rem,calc(100dvw-2rem))] scroll-py-1 overflow-x-hidden overflow-y-auto rounded-xl bg-popover p-1 text-popover-foreground shadow-md ring-1 ring-foreground/10",
          className,
        )}
        onPointerMove={() => {
          if (nav !== "mouse") {
            setNav("mouse");
          }
        }}
      >
        {rendered}
        {otherChildren}
      </div>
    </SuggestionNavContext.Provider>
  );
}

export function EditorSuggestionMenuItem(props: SuggestionMenuItemProps) {
  const { className, id, isSelected, onClick, item } = props;
  const itemRef = React.useRef<HTMLButtonElement>(null);
  const nav = React.useContext(SuggestionNavContext);
  // BlockNote selects the first item the moment the menu opens, so the highlight has to be
  // there from the start: without it the first Down looks like it skipped a row. Only a pointer
  // that has actually moved takes the highlight away, and then hover owns it.
  const keyboardSelected = isSelected && nav !== "mouse";

  React.useEffect(() => {
    if (keyboardSelected && itemRef.current) {
      itemRef.current.scrollIntoView({ block: "nearest" });
    }
  }, [keyboardSelected]);

  return (
    <button
      type="button"
      tabIndex={-1}
      role="option"
      aria-selected={isSelected}
      id={id}
      ref={itemRef}
      className={cn(
        "group relative flex w-full cursor-default items-center gap-2 rounded-lg px-2 py-1.5 text-start text-sm outline-hidden select-none",
        nav === "mouse" && "hover:bg-accent hover:text-accent-foreground",
        keyboardSelected && "bg-accent text-accent-foreground",
        className,
      )}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
    >
      <span
        className={cn(
          "text-muted-foreground",
          nav === "mouse" && "group-hover:text-accent-foreground",
          keyboardSelected && "text-accent-foreground",
        )}
      >
        {suggestionIcon(item)}
      </span>
      <span className="flex-1">
        <span className="block whitespace-nowrap">{item.title}</span>
      </span>
      {item.badge ? (
        <kbd
          className={cn(
            "rounded-sm border border-current/20 px-1 font-sans text-[0.625rem] text-current/70",
            keyboardSelected
              ? "inline-flex"
              : nav === "mouse"
                ? "hidden group-hover:inline-flex"
                : "hidden",
          )}
        >
          {item.badge}
        </kbd>
      ) : null}
    </button>
  );
}

export function EditorSuggestionMenuEmptyItem(props: SuggestionMenuEmptyItemProps) {
  return (
    <div
      className={cn(
        "flex items-center gap-2 px-2 py-1.5 text-sm text-muted-foreground",
        props.className,
      )}
    >
      <SearchX className="size-4" />
      {props.children}
    </div>
  );
}

export function EditorSuggestionMenuLabel() {
  return null;
}

export function EditorSuggestionMenuLoader(props: SuggestionMenuLoaderProps) {
  return (
    <div className={cn("flex items-center justify-center py-3", props.className)}>
      <LoaderCircle className="size-4 animate-spin text-muted-foreground" />
    </div>
  );
}

export function EditorMenuDropdown(props: MenuDropdownProps) {
  const Dropdown = shadcnComponents.Generic.Menu.Dropdown;
  return (
    <Dropdown
      {...props}
      className={cn(
        "min-w-48 rounded-xl p-1 shadow-2xl ring-1 ring-foreground/5 dark:ring-foreground/10",
        props.className,
      )}
    />
  );
}

// The skin's menu item forwards its ref to the row element; the shared `Components` type it is
// published under does not say so, which is the only reason for the cast.
const MenuItem = shadcnComponents.Generic.Menu.Item as React.ForwardRefExoticComponent<
  MenuItemProps & React.RefAttributes<HTMLDivElement>
>;

export function EditorMenuItem(props: MenuItemProps) {
  const label = typeof props.children === "string" ? props.children : undefined;
  const destructive = isDestructiveLabel(label);
  // The skin already styles `data-variant="destructive"` rows, text, hover and icon together,
  // but it throws on any prop it does not name, so the attribute is set on the node instead of
  // passed. Reproducing those rules in `className` loses to its own `:focus **` selector.
  const markDestructive = React.useCallback(
    (node: HTMLDivElement | null) => {
      if (node && destructive) {
        node.setAttribute("data-variant", "destructive");
      }
    },
    [destructive],
  );

  return (
    <MenuItem
      {...props}
      ref={destructive ? markDestructive : null}
      icon={props.icon ?? editorIcon(label, "size-4 text-muted-foreground")}
      className={cn("gap-2.5 rounded-lg px-2 py-1.5 text-[0.8125rem]", props.className)}
    />
  );
}

export function EditorMenuDivider(props: MenuDividerProps) {
  const Divider = shadcnComponents.Generic.Menu.Divider;
  return <Divider {...props} className={cn("bg-border/50", props.className)} />;
}

export function EditorMenuLabel(props: MenuLabelProps) {
  const Label = shadcnComponents.Generic.Menu.Label;
  return (
    <Label
      {...props}
      className={cn("px-2 py-1.5 text-xs font-normal text-muted-foreground", props.className)}
    />
  );
}

export function EditorMenuButton(props: MenuButtonProps) {
  const { className, children, icon, label, onClick, onMouseDown, ...rest } = props;
  const isCellHandle = className?.includes("bn-table-cell-handle");

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-xs"
      className={cn(handleClasses, "rounded-md", className)}
      aria-label={label}
      onClick={onClick}
      {...rest}
      onMouseDown={(event) => {
        preventFocusOnTap(event);
        onMouseDown?.(event);
      }}
    >
      {isCellHandle ? <ChevronDown className="size-3" /> : (editorIcon(label) ?? icon ?? children)}
    </Button>
  );
}

// The cluster hangs over the margin beside the text rather than in a gutter of its own, so it
// carries a surface of its own to sit on.
export function EditorSideMenu(props: SideMenuRootProps) {
  return (
    <div
      className={cn(
        "flex items-center justify-center gap-0.5 rounded-xl bg-popover p-0.5 shadow-md ring-1 ring-foreground/10",
        props.className,
      )}
    >
      {props.children}
    </div>
  );
}

export function EditorSideMenuButton(props: SideMenuButtonProps) {
  const { className, children, icon, label, onClick, onMouseDown, ...rest } = props;
  const Icon = label === "Add block" ? Plus : GripVertical;

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      className={cn(handleClasses, "size-6 rounded-lg", className)}
      aria-label={label}
      onClick={onClick}
      {...rest}
      onMouseDown={(event) => {
        preventFocusOnTap(event);
        onMouseDown?.(event);
      }}
    >
      <Icon className="size-4" />
    </Button>
  );
}

export function EditorTableHandle(props: TableHandleRootProps) {
  const { className, children, draggable, onDragStart, style, label, onMouseDown, ...rest } = props;

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-xs"
      className={cn(
        handleClasses,
        "size-5 rounded-md bg-muted ring-1 ring-border dark:bg-muted",
        className,
      )}
      aria-label={label}
      draggable={draggable}
      onDragStart={onDragStart}
      style={style}
      {...rest}
      onMouseDown={(event) => {
        preventFocusOnTap(event);
        onMouseDown?.(event);
      }}
    >
      <GripVertical className="size-4" />
    </Button>
  );
}

export function EditorTableExtendButton(props: TableHandleExtendButtonProps) {
  const { className, children, onClick, onMouseDown, ...rest } = props;
  const isColumns = className?.includes("extend-button-add-remove-columns");
  const isEditing = className?.includes("extend-button-editing");

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-xs"
      className={cn(
        "size-full rounded-md p-0 text-muted-foreground hover:bg-accent hover:text-accent-foreground",
        isColumns ? "ms-1" : "mt-1",
        isEditing ? "bg-accent text-accent-foreground" : "",
        className,
      )}
      onClick={onClick}
      onMouseDown={onMouseDown}
      {...rest}
    >
      <Plus className="size-3.5" />
    </Button>
  );
}
