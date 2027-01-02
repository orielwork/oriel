import { type ComponentProps, preventFocusOnTap, useBlockNoteEditor } from "@blocknote/react";
import { ChevronDown, CodeXml } from "lucide-react";
import * as React from "react";
import { editorIcon, isDestructiveLabel } from "@/components/ui/blocknote-icons";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

type ToolbarRootProps = ComponentProps["Generic"]["Toolbar"]["Root"];
// Base UI merges a trigger's attributes, handlers and ref into the element it renders, and
// every one of these controls is a tooltip, menu or popover trigger somewhere, so whatever
// is not read here has to reach the button or the surface it opens has no anchor.
type ToolbarButtonProps = ComponentProps["Generic"]["Toolbar"]["Button"] &
  React.HTMLAttributes<HTMLButtonElement>;
type ToolbarSelectProps = ComponentProps["Generic"]["Toolbar"]["Select"];
type BlockTypeItem = ToolbarSelectProps["items"][number];

const toolbarButtonClasses =
  "bn-toolbar-button text-muted-foreground hover:bg-foreground/15 hover:text-foreground dark:hover:bg-foreground/15";
const toolbarButtonSelectedClasses = "bg-foreground/20 text-foreground dark:bg-foreground/20";
const destructiveButtonClasses =
  "text-destructive hover:bg-destructive/10 hover:text-destructive dark:hover:bg-destructive/20";

export function EditorToolbar(props: ToolbarRootProps) {
  const { className, children, onMouseEnter, onMouseLeave, variant } = props;

  return (
    <div
      role="toolbar"
      aria-label={props["aria-label"]}
      className={cn(
        "flex h-fit items-center gap-0.5 rounded-xl bg-muted p-1 text-muted-foreground shadow-md ring-1 ring-foreground/10",
        variant === "action-toolbar" ? "w-fit" : "",
        className,
      )}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
    >
      {children}
    </div>
  );
}

export function EditorToolbarButton(props: ToolbarButtonProps) {
  const {
    className,
    children,
    mainTooltip,
    secondaryTooltip,
    icon,
    onClick,
    isSelected,
    isDisabled,
    label,
    variant,
    onMouseDown,
    ...rest
  } = props;
  const name = label ?? mainTooltip;

  const button = (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size={variant === "compact" ? "icon-xs" : "icon-sm"}
          className={cn(
            toolbarButtonClasses,
            isSelected ? toolbarButtonSelectedClasses : "",
            isDestructiveLabel(name) ? destructiveButtonClasses : "",
            className,
          )}
          aria-label={name}
          aria-pressed={isSelected}
          data-state={isSelected ? "on" : "off"}
          disabled={isDisabled}
          onClick={onClick}
          {...rest}
          onMouseDown={(event) => {
            preventFocusOnTap(event);
            onMouseDown?.(event);
          }}
        >
          {editorIcon(name) ?? icon ?? children}
        </Button>
      </TooltipTrigger>
      <TooltipContent className="flex items-center gap-1.5 whitespace-nowrap">
        <span className="whitespace-nowrap">{mainTooltip ?? label}</span>
        {secondaryTooltip ? (
          <kbd className="rounded-sm border border-primary-foreground/25 px-1 font-sans text-[0.625rem] text-primary-foreground/80">
            {secondaryTooltip}
          </kbd>
        ) : null}
      </TooltipContent>
    </Tooltip>
  );

  if (name !== "Code") {
    return button;
  }
  return (
    <>
      {button}
      <CodeBlockToggle />
    </>
  );
}

function CodeBlockToggle() {
  const editor = useBlockNoteEditor();
  let isCodeBlock = false;
  try {
    isCodeBlock = editor.getTextCursorPosition().block.type === "codeBlock";
  } catch {
    // the toolbar can render before a cursor position is available
  }

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className={cn(toolbarButtonClasses, isCodeBlock ? toolbarButtonSelectedClasses : "")}
          aria-label="Code block"
          aria-pressed={isCodeBlock}
          data-state={isCodeBlock ? "on" : "off"}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            try {
              const current = editor.getTextCursorPosition().block;
              editor.updateBlock(current, {
                type: current.type === "codeBlock" ? "paragraph" : "codeBlock",
                props: current.type === "codeBlock" ? {} : { language: "text" },
              } as never);
            } catch {
              // no cursor position
            }
          }}
        >
          <CodeXml className="size-4" />
        </Button>
      </TooltipTrigger>
      <TooltipContent>Code block</TooltipContent>
    </Tooltip>
  );
}

const textBlockTypes = [
  "Paragraph",
  "Heading 1",
  "Heading 2",
  "Heading 3",
  "Heading 4",
  "Heading 5",
  "Heading 6",
];
const listBlockTypes = ["Bullet List", "Numbered List", "Check List"];

export function EditorBlockTypeSelect(props: ToolbarSelectProps) {
  const textItems = props.items.filter((item) => textBlockTypes.includes(item.text));
  const listItems = props.items.filter((item) => listBlockTypes.includes(item.text));
  const quoteItem = props.items.find((item) => item.text === "Quote");

  return (
    <div className="flex items-center">
      {textItems.length > 0 ? (
        <BlockTypeMenu items={textItems} separatorAfterText="Paragraph" />
      ) : null}
      {listItems.length > 0 ? <BlockTypeMenu items={listItems} /> : null}
      {quoteItem ? <BlockTypeToggle item={quoteItem} /> : null}
    </div>
  );
}

function BlockTypeToggle({ item }: { item: BlockTypeItem }) {
  const editor = useBlockNoteEditor();

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className={cn(toolbarButtonClasses, item.isSelected ? toolbarButtonSelectedClasses : "")}
          aria-label={item.text}
          aria-pressed={item.isSelected}
          data-state={item.isSelected ? "on" : "off"}
          onMouseDown={(event) => {
            event.preventDefault();
            event.stopPropagation();
          }}
          onClick={() => {
            try {
              const current = editor.getTextCursorPosition().block;
              editor.updateBlock(current, {
                type: current.type === "quote" ? "paragraph" : "quote",
              } as never);
            } catch {
              item.onClick();
            }
          }}
        >
          {editorIcon(item.text)}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{item.text}</TooltipContent>
    </Tooltip>
  );
}

function BlockTypeMenu(props: { items: BlockTypeItem[]; separatorAfterText?: string }) {
  const [open, setOpen] = React.useState(false);
  const rootRef = React.useRef<HTMLDivElement>(null);
  const selected = props.items.find((item) => item.isSelected) ?? props.items[0];

  React.useEffect(() => {
    if (!open) {
      return;
    }
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className={cn(
          toolbarButtonClasses,
          "h-8 gap-0.5 pr-1 pl-2 aria-expanded:bg-foreground/15 dark:aria-expanded:bg-foreground/15",
        )}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={selected?.text}
        onMouseDown={(event) => {
          event.preventDefault();
          event.stopPropagation();
        }}
        onClick={() => setOpen((value) => !value)}
      >
        {editorIcon(selected?.text)}
        <ChevronDown className="size-3" />
      </Button>
      {open ? (
        <div
          role="menu"
          className="absolute top-full left-0 z-50 mt-1 min-w-40 overflow-hidden rounded-xl bg-popover p-1 text-popover-foreground shadow-2xl ring-1 ring-foreground/5 dark:ring-foreground/10"
          onMouseDown={(event) => {
            event.preventDefault();
            event.stopPropagation();
          }}
        >
          {props.items.map((item) => (
            <React.Fragment key={item.text}>
              <button
                type="button"
                role="menuitemradio"
                aria-checked={item.isSelected}
                className={cn(
                  "group relative flex w-full cursor-default items-center gap-2.5 rounded-lg px-2 py-1.5 text-[0.8125rem] outline-hidden select-none hover:bg-accent hover:text-accent-foreground focus:bg-accent focus:text-accent-foreground",
                  item.isSelected ? "bg-accent/60 text-accent-foreground" : "",
                )}
                onMouseDown={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                }}
                onClick={() => {
                  item.onClick();
                  setOpen(false);
                }}
              >
                <span
                  className={cn(
                    "text-muted-foreground group-hover:text-accent-foreground group-focus:text-accent-foreground",
                    item.isSelected && "text-accent-foreground",
                  )}
                >
                  {editorIcon(item.text)}
                </span>
                <span>{item.text}</span>
              </button>
              {props.separatorAfterText === item.text ? (
                <div className="-mx-1 my-1 h-px bg-border/50" />
              ) : null}
            </React.Fragment>
          ))}
        </div>
      ) : null}
    </div>
  );
}
