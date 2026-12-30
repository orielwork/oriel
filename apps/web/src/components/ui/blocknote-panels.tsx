import {
  type ComponentProps,
  ScreenReaderOnlySubmit,
  useAutoFocus,
  useMergeRefs,
} from "@blocknote/react";
import { components as shadcnComponents } from "@blocknote/shadcn";
import { Check, Link, LoaderCircle, Type, Upload } from "lucide-react";
import { isValidElement } from "react";
import { editorIcon } from "@/components/ui/blocknote-icons";
import { Button } from "@/components/ui/button";
import { bareFieldClasses, Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type FilePanelRootProps = ComponentProps["FilePanel"]["Root"];
type FilePanelButtonProps = ComponentProps["FilePanel"]["Button"];
type FilePanelFileInputProps = ComponentProps["FilePanel"]["FileInput"];
type FilePanelTabPanelProps = ComponentProps["FilePanel"]["TabPanel"];
type FilePanelTextInputProps = ComponentProps["FilePanel"]["TextInput"];
type PopoverContentProps = ComponentProps["Generic"]["Popover"]["Content"];
type FormRootProps = ComponentProps["Generic"]["Form"]["Root"];
type FormTextInputProps = ComponentProps["Generic"]["Form"]["TextInput"];

const fieldActionClasses = "shrink-0 rounded-lg";

export function EditorFilePanel(props: FilePanelRootProps) {
  const { className, tabs, openTab, setOpenTab, loading } = props;
  const active = tabs.find((tab) => tab.name === openTab) ?? tabs[0];

  return (
    <div
      className={cn(
        "flex w-fit max-w-[min(26rem,calc(100vw-2rem))] flex-col gap-2 rounded-2xl bg-popover p-2 text-popover-foreground shadow-2xl ring-1 ring-foreground/5 dark:ring-foreground/10",
        className,
      )}
    >
      {tabs.length > 1 ? (
        <div role="tablist" className="flex items-center gap-1">
          {tabs.map((tab) => (
            <Button
              key={tab.name}
              type="button"
              role="tab"
              aria-selected={tab.name === active?.name}
              variant="ghost"
              size="xs"
              className={cn(
                "text-muted-foreground hover:bg-accent hover:text-accent-foreground",
                tab.name === active?.name ? "bg-accent text-accent-foreground" : "",
              )}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => setOpenTab(tab.name)}
            >
              {editorIcon(tab.name, "size-3")}
              {tab.name}
            </Button>
          ))}
        </div>
      ) : null}
      {loading ? (
        <div className="flex items-center justify-center py-3">
          <LoaderCircle className="size-4 animate-spin text-muted-foreground" />
        </div>
      ) : (
        active?.tabPanel
      )}
    </div>
  );
}

export function EditorFilePanelTabPanel(props: FilePanelTabPanelProps) {
  return <div className={cn("flex items-center gap-2", props.className)}>{props.children}</div>;
}

export function EditorFilePanelButton(props: FilePanelButtonProps) {
  const { className, children, type, onClick, label } = props;
  const name = label ?? (typeof children === "string" ? children : undefined);

  // The embed button is the right-hand end of the field it submits, so it reads as a control
  // rather than a word: the tooltipless icon is the whole affordance.
  if (type === "submit") {
    return (
      <Button
        type="submit"
        size="icon-sm"
        className={cn(fieldActionClasses, className)}
        aria-label={name}
        onClick={onClick}
      >
        <Check className="size-4" />
      </Button>
    );
  }

  return (
    <Button
      type={type}
      size="sm"
      className={cn("shrink-0", className)}
      aria-label={label}
      onClick={onClick}
    >
      {children}
    </Button>
  );
}

export function EditorFilePanelTextInput(props: FilePanelTextInputProps) {
  const { autoFocus, className, value, placeholder, onChange, onKeyDown } = props;
  const inputRef = useAutoFocus<HTMLInputElement>(autoFocus);

  return (
    <div className="flex min-w-0 items-center gap-2">
      <Link className="size-4 shrink-0 text-muted-foreground" />
      <Input
        ref={inputRef}
        className={cn(bareFieldClasses, "w-56", className)}
        value={value}
        placeholder={placeholder}
        onChange={onChange}
        onKeyDown={onKeyDown}
      />
    </div>
  );
}

export function EditorFilePanelFileInput(props: FilePanelFileInputProps) {
  const { autoFocus, className, accept, placeholder, onChange } = props;
  const inputRef = useAutoFocus<HTMLInputElement>(autoFocus);

  return (
    <Button asChild variant="outline" size="sm" className={cn("cursor-pointer", className)}>
      <label>
        <Upload className="size-4 text-muted-foreground" />
        {placeholder}
        <input
          ref={inputRef}
          type="file"
          className="sr-only"
          accept={accept}
          onChange={(event) => onChange(event.target.files?.[0] ?? null)}
        />
      </label>
    </Button>
  );
}

export function EditorPopoverContent(props: PopoverContentProps) {
  const Content = shadcnComponents.Generic.Popover.Content;
  return (
    <Content
      {...props}
      className={cn(
        props.variant === "form-popover"
          ? "w-fit rounded-2xl bg-popover p-2 text-popover-foreground shadow-2xl ring-1 ring-foreground/5 dark:ring-foreground/10"
          : // A panel popover only hosts the file panel, which brings its own surface: the
            // skin drops the padding and shadow but keeps a fill and a tighter radius, which
            // then shows as a lip behind the panel's corners.
            "rounded-2xl bg-transparent ring-0",
        props.className,
      )}
    />
  );
}

export function EditorForm(props: FormRootProps) {
  const { children, onSubmit, submitButton } = props;
  // BlockNote's default submit is clipped out of sight, which leaves the link, caption and
  // rename forms with Enter as their only commit and nothing on screen saying so.
  const isHidden = isValidElement(submitButton) && submitButton.type === ScreenReaderOnlySubmit;

  return (
    <form
      className="bn-form"
      onSubmit={(event) => {
        event.preventDefault();
        // These popovers are portaled into the editor, which an app is free to put inside a form
        // of its own. React's submit bubbles, so without this the capture dialog's own form
        // handler fires too and the dialog submits instead of the link being applied.
        event.stopPropagation();
        onSubmit?.();
      }}
    >
      {/* Aligned to the last field rather than centred, so a two-field form does not leave the
          control floating between them. */}
      <div className="flex items-end gap-2 ps-1">
        <div className="flex min-w-0 flex-1 flex-col gap-1">{children}</div>
        {isHidden ? (
          <Button type="submit" size="icon-sm" className={fieldActionClasses} aria-label="Apply">
            <Check className="size-4" />
          </Button>
        ) : submitButton === "none" ? null : (
          submitButton
        )}
      </div>
    </form>
  );
}

export function EditorFormTextInput(props: FormTextInputProps) {
  const {
    className,
    name,
    dir,
    label,
    icon,
    rightSection,
    value,
    autoFocus,
    placeholder,
    disabled,
    onKeyDown,
    onChange,
    autoComplete,
    ref,
  } = props;
  const autoFocusRef = useAutoFocus<HTMLInputElement>(autoFocus);
  const setRefs = useMergeRefs<HTMLInputElement>([autoFocusRef, ref]);
  const leading = name === "url" ? <Link /> : name === "title" ? <Type /> : icon;

  return (
    <div className="flex min-w-0 items-center gap-2">
      <span className="shrink-0 text-muted-foreground [&_svg]:size-4">{leading}</span>
      <Input
        ref={setRefs}
        id={label}
        name={name}
        dir={dir}
        aria-label={label ?? placeholder}
        className={cn(bareFieldClasses, "w-52", className)}
        placeholder={placeholder}
        disabled={disabled}
        value={value}
        autoComplete={autoComplete}
        onKeyDown={onKeyDown}
        onChange={onChange}
      />
      {rightSection}
    </div>
  );
}
